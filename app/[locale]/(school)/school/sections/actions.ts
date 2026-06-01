"use server";

import puppeteer from "puppeteer";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import { prisma } from "@/lib/prisma";
import { emptyToUndefined, formDataToObject } from "@/lib/form-utils";
import { paginateQuery } from "@/lib/pagination";
import { sectionMultiStaffSchema } from "@/lib/validators";
import { requireSchoolAdmin } from "@/lib/permissions";
import { requireTenantId } from "@/lib/tenant";
import { containsInsensitive } from "@/lib/table-filters";
import { APP_TIME_ZONE } from "@/lib/app-time";
import { getPdfFontDataUri } from "@/lib/export/pdf-font";
import { getPuppeteerLaunchOptions } from "@/lib/export/puppeteer-launch";
import {
  convertTimetableSlotToTimeZone,
  formatTimetableTime,
} from "@/lib/formatter";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import {
  notifyTeacherSectionAssigned,
  notifyTeacherSectionUnassigned,
} from "@/lib/notifications/school-notifications";

export type SectionActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

type ExportState = {
  status: "idle" | "success" | "error";
  message?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  base64?: string;
};
type ExportLanguage = "en" | "my";

export type SectionTableFilters = {
  q?: string;
  createdFrom?: Date;
  createdTo?: Date;
};

function parseSectionInput(formData: FormData) {
  const raw = formDataToObject(formData);
  const staffIds = formData
    .getAll("staffIds")
    .map((value) => String(value))
    .filter(Boolean);

  return sectionMultiStaffSchema.safeParse({
    id: raw.id,
    classId: raw.classId,
    name: raw.name,
    staffIds: Array.from(new Set(staffIds)),
    room: emptyToUndefined(raw.room as string | undefined),
    meetingLink: emptyToUndefined(raw.meetingLink as string | undefined),
    capacity: raw.capacity,
  });
}

function exportStamp(prefix: string) {
  return `${prefix}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const DAY_ORDER = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
const DAY_LABELS: Record<
  (typeof DAY_ORDER)[number],
  { en: string; my: string }
> = {
  MON: { en: "Monday", my: "တနင်္လာ" },
  TUE: { en: "Tuesday", my: "အင်္ဂါ" },
  WED: { en: "Wednesday", my: "ဗုဒ္ဓဟူး" },
  THU: { en: "Thursday", my: "ကြာသပတေး" },
  FRI: { en: "Friday", my: "သောကြာ" },
  SAT: { en: "Saturday", my: "စနေ" },
  SUN: { en: "Sunday", my: "တနင်္ဂနွေ" },
};

const SECTION_EXPORT_LABELS = {
  en: {
    teacherTitle: "Teacher",
    timetableTitle: "Timetable",
    studentsTitle: "Students",
    classTitle: "Class Information",
    className: "Class Name",
    subjects: "Subjects",
    date: "Date",
    time: "Time",
    teacherPrefixMale: "Sir.",
    teacherPrefixFemale: "Tr.",
    teacherPrefixFallback: "Tr.",
  },
  my: {
    teacherTitle: "သင်ကြားမည့် ဆရာ/ဆရာမ",
    timetableTitle: "အချိန်ဇယား",
    studentsTitle: "ကျောင်းသားများ",
    classTitle: "အတန်း အချက်အလက်",
    className: "အတန်းအမည်",
    subjects: "ဘာသာရပ်များ",
    date: "နေ့",
    time: "အချိန်",
    teacherPrefixMale: "ဆရာ",
    teacherPrefixFemale: "ဆရာမ",
    teacherPrefixFallback: "ဆရာ/ဆရာမ",
  },
} satisfies Record<ExportLanguage, Record<string, string>>;

function genderTeacherPrefix(
  gender: string | undefined,
  language: ExportLanguage,
) {
  const labels = SECTION_EXPORT_LABELS[language];
  if (gender === "MALE") return labels.teacherPrefixMale;
  if (gender === "FEMALE") return labels.teacherPrefixFemale;
  return labels.teacherPrefixFallback;
}

function staffDisplayNameForLanguage(
  staff: { name: string; otherName?: string | null },
  language: ExportLanguage,
) {
  return language === "my" && staff.otherName ? staff.otherName : staff.name;
}

function dayLabel(day: (typeof DAY_ORDER)[number], language: ExportLanguage) {
  return DAY_LABELS[day][language];
}

function timeLabel(
  startTime: string,
  endTime: string,
  language: ExportLanguage,
) {
  const start = formatTimetableTime(startTime, language);
  const end = formatTimetableTime(endTime, language);
  return startTime === endTime ? start : `${start} - ${end}`;
}

async function buildSectionDetailPdfBuffer({
  title,
  teachers,
  timetableRows,
  students,
  language,
  classInfo,
}: {
  title: string;
  teachers: string[];
  timetableRows: Array<{ day: string; time: string }>;
  students: string[];
  language: ExportLanguage;
  classInfo: { className: string; subjects: string };
}) {
  const labels = SECTION_EXPORT_LABELS[language];
  const fontDataUri = getPdfFontDataUri(language);
  const fontFaceCss = fontDataUri
    ? `@font-face {
        font-family: "SectionPdfFont";
        src: url("${fontDataUri}") format("truetype");
        font-weight: 100 900;
        font-style: normal;
      }`
    : "";
  const teacherRows =
    teachers.length > 0
      ? teachers
          .map(
            (teacher, index) =>
              `<li><span>${index + 1}.</span><span>${escapeHtml(teacher)}</span></li>`,
          )
          .join("")
      : `<li><span>1.</span><span>-</span></li>`;
  const timetableHtml =
    timetableRows.length > 0
      ? timetableRows
          .map(
            (row) =>
              `<tr><td>${escapeHtml(row.day)}</td><td>${escapeHtml(row.time)}</td></tr>`,
          )
          .join("")
      : `<tr><td colspan="2">-</td></tr>`;
  const studentRows =
    students.length > 0
      ? students
          .map(
            (student, index) =>
              `<li><span>${index + 1}.</span><span>${escapeHtml(student)}</span></li>`,
          )
          .join("")
      : `<li><span>1.</span><span>-</span></li>`;

  const html = `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="utf-8" />
    <style>
      ${fontFaceCss}
      * { box-sizing: border-box; }
      body {
        margin: 0;
        color: #000;
        font-family: "SectionPdfFont", Arial, sans-serif;
        font-size: 16px;
      }
      .page {
        width: 210mm;
        min-height: 297mm;
        padding: 22mm 18mm;
      }
      h1 {
        margin: 0 0 22px;
        font-size: 27px;
        line-height: 1.2;
        font-weight: 800;
      }
      h2 {
        margin: 28px 0 12px;
        font-size: 22px;
        line-height: 1.25;
        font-weight: 800;
      }
      ol {
        margin: 0 0 20px 26px;
        padding: 0;
        list-style: none;
      }
      li {
        display: grid;
        grid-template-columns: 28px 1fr;
        gap: 6px;
        margin: 8px 0;
        line-height: 1.65;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin: 8px 0 26px;
      }
      th, td {
        border: 1px solid #000;
        padding: 7px 8px;
        text-align: left;
        vertical-align: top;
        line-height: 1.55;
      }
      th {
        font-weight: 800;
      }
    </style>
  </head>
  <body>
    <main class="page">
      <h1>${escapeHtml(title)}</h1>
      <h2>${escapeHtml(labels.classTitle)}</h2>
      <p><strong>${escapeHtml(labels.className)}:</strong> ${escapeHtml(classInfo.className)}</p>
      <p><strong>${escapeHtml(labels.subjects)}:</strong> ${escapeHtml(classInfo.subjects)}</p>
      <h2>${escapeHtml(labels.teacherTitle)}</h2>
      <ol>${teacherRows}</ol>
      <h2>${escapeHtml(labels.timetableTitle)}</h2>
      <table>
        <thead>
          <tr><th>${escapeHtml(labels.date)}</th><th>${escapeHtml(labels.time)}</th></tr>
        </thead>
        <tbody>${timetableHtml}</tbody>
      </table>
      <h2>${escapeHtml(labels.studentsTitle)}</h2>
      <ol>${studentRows}</ol>
    </main>
  </body>
</html>`;

  const browser = await puppeteer.launch(await getPuppeteerLaunchOptions());

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

async function validateTenantReferences(
  schoolId: string,
  classId: string,
  staffIds: string[],
) {
  const [klass, staff] = await Promise.all([
    prisma.class.findFirst({
      where: { id: classId, schoolId },
      select: { id: true },
    }),
    staffIds.length
      ? prisma.staff.findMany({
          where: { id: { in: staffIds }, schoolId },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  if (!klass) {
    return { ok: false as const, message: "Selected class is invalid." };
  }
  if (staff.length !== staffIds.length) {
    return {
      ok: false as const,
      message: "One or more selected staff are invalid.",
    };
  }
  return { ok: true as const };
}

export async function createSection(
  _prevState: SectionActionState,
  formData: FormData,
): Promise<SectionActionState> {
  const session = await requireSchoolAdmin();
  const schoolId = await requireTenantId();

  const parsed = parseSectionInput(formData);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.errors[0]?.message };
  }

  const tenantCheck = await validateTenantReferences(
    schoolId,
    parsed.data.classId,
    parsed.data.staffIds,
  );
  if (!tenantCheck.ok) return { status: "error", message: tenantCheck.message };

  try {
    await prisma.$transaction(async (tx) => {
      const section = await tx.section.create({
        data: {
          schoolId,
          classId: parsed.data.classId,
          name: parsed.data.name,
          room: parsed.data.room,
          meetingLink: parsed.data.meetingLink,
          capacity: parsed.data.capacity,
        },
      });

      if (parsed.data.staffIds.length > 0) {
        await tx.sectionStaff.createMany({
          data: parsed.data.staffIds.map((staffId) => ({
            sectionId: section.id,
            staffId,
          })),
          skipDuplicates: true,
        });
      }
    });
  } catch {
    return {
      status: "error",
      message: "Unable to create section.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/sections");
  revalidateLocalizedPath("/school/classes");

  // Fire-and-forget: notify assigned teachers.
  if (parsed.data.staffIds.length > 0) {
    const sectionInfo = await prisma.section.findFirst({
      where: { schoolId, name: parsed.data.name },
      select: { id: true, name: true, class: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    if (sectionInfo) {
      void notifyTeacherSectionAssigned(prisma, {
        schoolId,
        actorId: session.user.id,
        sectionId: sectionInfo.id,
        sectionName: sectionInfo.name,
        className: sectionInfo.class.name,
        staffIds: parsed.data.staffIds,
      });
    }
  }

  return {
    status: "success",
    message: "Section created successfully.",
    msgID: Date.now(),
  };
}

export async function getSections() {
  await requireSchoolAdmin();
  const schoolId = await requireTenantId();

  return prisma.section.findMany({
    where: { schoolId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      room: true,
      meetingLink: true,
      capacity: true,
      createdAt: true,
      enrollments: {
        select: {
          status: true,
        },
      },
      class: { select: { id: true, name: true } },
      staffMappings: {
        select: {
          staff: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  });
}

export async function getPaginatedSections({
  page,
  filters,
}: {
  page: number;
  filters?: SectionTableFilters;
}) {
  await requireSchoolAdmin();
  const schoolId = await requireTenantId();
  const where: Record<string, unknown> = { schoolId };

  if (filters?.createdFrom || filters?.createdTo) {
    where.createdAt = {
      ...(filters.createdFrom ? { gte: filters.createdFrom } : {}),
      ...(filters.createdTo ? { lte: filters.createdTo } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [
      { name: containsInsensitive(filters.q) },
      { class: { name: containsInsensitive(filters.q) } },
      {
        staffMappings: {
          some: {
            staff: {
              name: containsInsensitive(filters.q),
            },
          },
        },
      },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.section.count({ where }),
    query: ({ skip, take }) =>
      prisma.section.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
        select: {
          id: true,
          name: true,
          room: true,
          meetingLink: true,
          capacity: true,
          createdAt: true,
          enrollments: {
            select: {
              status: true,
            },
          },
          class: { select: { id: true, name: true } },
          staffMappings: {
            select: {
              staff: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
        },
      }),
  });
}

export async function getSectionById(id: string) {
  await requireSchoolAdmin();
  const schoolId = await requireTenantId();
  if (!id) return null;

  return prisma.section.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      name: true,
      classId: true,
      room: true,
      meetingLink: true,
      capacity: true,
      staffMappings: {
        select: {
          staff: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  });
}

export async function getSectionDetailById(id: string) {
  await requireSchoolAdmin();
  const schoolId = await requireTenantId();
  if (!id) return null;

  const section = await prisma.section.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      name: true,
      room: true,
      meetingLink: true,
      capacity: true,
      class: {
        select: {
          id: true,
          name: true,
          course: { select: { subjects: true } },
        },
      },
      staffMappings: {
        select: {
          staff: {
            select: {
              id: true,
              name: true,
              otherName: true,
              gender: true,
            },
          },
        },
      },
      timetables: {
        where: {
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date() } }],
        },
        orderBy: [
          { dayOfWeek: "asc" },
          { startTime: "asc" },
          { createdAt: "desc" },
        ],
        select: {
          id: true,
          dayOfWeek: true,
          startTime: true,
          endTime: true,
          room: true,
          staff: { select: { id: true, name: true } },
        },
      },
      enrollments: {
        orderBy: [{ status: "asc" }, { student: { name: "asc" } }],
        select: {
          id: true,
          status: true,
          student: {
            select: {
              id: true,
              name: true,
              phone: true,
            },
          },
        },
      },
    },
  });

  if (!section) return null;

  const activeStudents = section.enrollments.filter(
    (row) => row.status === "ACTIVE",
  ).length;

  return {
    ...section,
    activeStudents,
  };
}

export async function exportSectionDetailToPdf(
  sectionId: string,
  timeZone?: string,
  language: ExportLanguage = "en",
): Promise<ExportState> {
  await requireSchoolAdmin();
  const schoolId = await requireTenantId();
  if (!sectionId) {
    return { status: "error", message: "Section id is required." };
  }

  const section = await prisma.section.findFirst({
    where: { id: sectionId, schoolId },
    select: {
      id: true,
      name: true,
      class: {
        select: {
          name: true,
          course: { select: { subjects: { select: { subject: true } } } },
        },
      },
      staffMappings: {
        orderBy: { staff: { name: "asc" } },
        select: {
          staff: {
            select: {
              id: true,
              name: true,
              otherName: true,
              gender: true,
            },
          },
        },
      },
      timetables: {
        where: {
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date() } }],
        },
        orderBy: [
          { dayOfWeek: "asc" },
          { startTime: "asc" },
          { createdAt: "desc" },
        ],
        select: {
          id: true,
          dayOfWeek: true,
          startTime: true,
          endTime: true,
        },
      },
      enrollments: {
        where: { status: "ACTIVE" },
        orderBy: [{ student: { name: "asc" } }],
        select: {
          student: {
            select: {
              name: true,
              otherName: true,
            },
          },
        },
      },
    },
  });

  if (!section) {
    return { status: "error", message: "Section not found." };
  }

  const exportTimeZone = resolveEffectiveTimeZone(timeZone);
  const exportLanguage: ExportLanguage = language === "my" ? "my" : "en";
  const timetableRows = section.timetables
    .map((slot) => {
      const displaySlot =
        exportTimeZone !== APP_TIME_ZONE
          ? convertTimetableSlotToTimeZone(slot, APP_TIME_ZONE, exportTimeZone)
          : slot;

      return {
        dayOfWeek: displaySlot.dayOfWeek,
        startTime: displaySlot.startTime,
        endTime: displaySlot.endTime,
        day: dayLabel(displaySlot.dayOfWeek, exportLanguage),
        time: timeLabel(
          displaySlot.startTime,
          displaySlot.endTime,
          exportLanguage,
        ),
      };
    })
    .sort((a, b) => {
      const dayDelta =
        DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek);
      if (dayDelta !== 0) return dayDelta;
      return a.startTime.localeCompare(b.startTime);
    });

  const teachers = section.staffMappings.map(
    ({ staff }) =>
      `${genderTeacherPrefix(staff.gender, exportLanguage)} ${staffDisplayNameForLanguage(staff, exportLanguage)}`,
  );
  const students = section.enrollments.map(({ student }) =>
    exportLanguage === "my" && student.otherName
      ? `${student.name} ( ${student.otherName} )`
      : student.name,
  );

  const buffer = await buildSectionDetailPdfBuffer({
    title: section.name,
    teachers,
    timetableRows,
    students,
    language: exportLanguage,
    classInfo: {
      className: section.class.name,
      subjects: section.class.course.subjects
        .map((s) => s.subject.name)
        .join(", "),
    },
  });

  return {
    status: "success",
    fileName: `${exportStamp(`section-${section.id}`)}.pdf`,
    mimeType: "application/pdf",
    base64: buffer.toString("base64"),
  };
}

export async function updateSection(
  _prevState: SectionActionState,
  formData: FormData,
): Promise<SectionActionState> {
  const session = await requireSchoolAdmin();
  const schoolId = await requireTenantId();

  const parsed = parseSectionInput(formData);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.errors[0]?.message };
  }
  if (!parsed.data.id) {
    return { status: "error", message: "Section id is required." };
  }

  const [oldSection, tenantCheck] = await Promise.all([
    prisma.section.findFirst({
      where: { id: parsed.data.id, schoolId },
      select: {
        id: true,
        staffMappings: { select: { staffId: true } },
      },
    }),
    validateTenantReferences(
      schoolId,
      parsed.data.classId,
      parsed.data.staffIds,
    ),
  ]);

  if (!oldSection) return { status: "error", message: "Section not found." };
  if (!tenantCheck.ok) return { status: "error", message: tenantCheck.message };

  const oldStaffIds = oldSection.staffMappings.map((m) => m.staffId);
  const newStaffIds = parsed.data.staffIds;
  const removedStaffIds = oldStaffIds.filter((id) => !newStaffIds.includes(id));
  const addedStaffIds = newStaffIds.filter((id) => !oldStaffIds.includes(id));

  try {
    await prisma.$transaction(async (tx) => {
      await tx.section.update({
        where: { id: parsed.data.id as string },
        data: {
          classId: parsed.data.classId,
          name: parsed.data.name,
          room: parsed.data.room,
          meetingLink: parsed.data.meetingLink ?? null,
          capacity: parsed.data.capacity,
        },
      });

      await tx.sectionStaff.deleteMany({
        where: { sectionId: parsed.data.id as string },
      });

      if (newStaffIds.length > 0) {
        await tx.sectionStaff.createMany({
          data: newStaffIds.map((staffId) => ({
            sectionId: parsed.data.id as string,
            staffId,
          })),
          skipDuplicates: true,
        });
      }
    });
  } catch {
    return {
      status: "error",
      message: "Unable to update section.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/sections");
  revalidateLocalizedPath("/school/classes");

  const sectionInfo = await prisma.section.findFirst({
    where: { id: parsed.data.id as string, schoolId },
    select: { id: true, name: true, class: { select: { name: true } } },
  });

  if (sectionInfo) {
    // Fire-and-forget: notify unassigned teachers.
    for (const staffId of removedStaffIds) {
      void notifyTeacherSectionUnassigned(prisma, {
        schoolId,
        actorId: session.user.id,
        sectionId: sectionInfo.id,
        sectionName: sectionInfo.name,
        className: sectionInfo.class.name,
        staffId,
      });
    }

    // Fire-and-forget: notify newly assigned teachers.
    if (addedStaffIds.length > 0) {
      void notifyTeacherSectionAssigned(prisma, {
        schoolId,
        actorId: session.user.id,
        sectionId: sectionInfo.id,
        sectionName: sectionInfo.name,
        className: sectionInfo.class.name,
        staffIds: addedStaffIds,
      });
    }
  }

  return {
    status: "success",
    message: "Section updated successfully.",
    msgID: Date.now(),
  };
}

export async function assignStaffToSection(
  sectionId: string,
  staffIds: string[],
): Promise<SectionActionState> {
  const session = await requireSchoolAdmin();
  const schoolId = await requireTenantId();
  const uniqueStaffIds = Array.from(new Set(staffIds)).filter(Boolean);

  const [section, staff] = await Promise.all([
    prisma.section.findFirst({
      where: { id: sectionId, schoolId },
      select: { id: true },
    }),
    uniqueStaffIds.length
      ? prisma.staff.findMany({
          where: { id: { in: uniqueStaffIds }, schoolId },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  if (!section) return { status: "error", message: "Section not found." };
  if (staff.length !== uniqueStaffIds.length) {
    return {
      status: "error",
      message: "One or more selected staff are invalid.",
    };
  }

  await prisma.sectionStaff.createMany({
    data: uniqueStaffIds.map((staffId) => ({ sectionId, staffId })),
    skipDuplicates: true,
  });

  revalidateLocalizedPath("/school/sections");

  // Fire-and-forget: notify assigned teachers.
  const sectionInfo = await prisma.section.findFirst({
    where: { id: sectionId, schoolId },
    select: { id: true, name: true, class: { select: { name: true } } },
  });
  if (sectionInfo) {
    void notifyTeacherSectionAssigned(prisma, {
      schoolId,
      actorId: session.user.id,
      sectionId: sectionInfo.id,
      sectionName: sectionInfo.name,
      className: sectionInfo.class.name,
      staffIds: uniqueStaffIds,
    });
  }

  return { status: "success", message: "Staff assigned successfully." };
}

export async function removeStaffFromSection(
  sectionId: string,
  staffId: string,
): Promise<SectionActionState> {
  const session = await requireSchoolAdmin();
  const schoolId = await requireTenantId();

  const relation = await prisma.sectionStaff.findFirst({
    where: {
      sectionId,
      staffId,
      section: { schoolId },
      staff: { schoolId },
    },
    select: { id: true },
  });

  if (!relation) {
    return { status: "error", message: "Assignment not found." };
  }

  await prisma.sectionStaff.deleteMany({
    where: { sectionId, staffId },
  });

  revalidateLocalizedPath("/school/sections");

  // Fire-and-forget: notify the unassigned teacher.
  const sectionInfo = await prisma.section.findFirst({
    where: { id: sectionId, schoolId },
    select: { id: true, name: true, class: { select: { name: true } } },
  });
  if (sectionInfo) {
    void notifyTeacherSectionUnassigned(prisma, {
      schoolId,
      actorId: session.user.id,
      sectionId: sectionInfo.id,
      sectionName: sectionInfo.name,
      className: sectionInfo.class.name,
      staffId,
    });
  }

  return { status: "success", message: "Staff removed from section." };
}

export async function deleteSection(formData: FormData) {
  await requireSchoolAdmin();
  const schoolId = await requireTenantId();

  const id = String(formData.get("id") ?? "");
  if (!id) throw new Error("Section id is required.");

  const section = await prisma.section.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      _count: {
        select: {
          enrollments: true,
        },
      },
    },
  });

  if (!section) throw new Error("Section not found.");
  if (section._count.enrollments > 0) {
    throw new Error("Section has related records and cannot be deleted.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.sectionStaff.deleteMany({ where: { sectionId: id } });
    await tx.section.delete({ where: { id } });
  });

  revalidateLocalizedPath("/school/sections");
  revalidateLocalizedPath("/school/classes");
}

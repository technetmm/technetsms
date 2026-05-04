"use server";

import bcrypt from "bcryptjs";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import { prisma } from "@/lib/prisma/client";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { formDataToObject, emptyToUndefined } from "@/lib/form-utils";
import { paginateQuery } from "@/lib/pagination";
import { studentCreateSchema, studentUpdateSchema } from "@/lib/validators";
import { StudentStatus, UserRole } from "@/app/generated/prisma/enums";
import { containsInsensitive } from "@/lib/table-filters";

export type StudentActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

export async function createStudent(
  _prevState: StudentActionState,
  formData: FormData,
): Promise<StudentActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = studentCreateSchema.safeParse({
    ...raw,
    otherName: emptyToUndefined(raw.otherName),
    fatherName: emptyToUndefined(raw.fatherName),
    motherName: emptyToUndefined(raw.motherName),
    phone: emptyToUndefined(raw.phone),
    address: emptyToUndefined(raw.address),
    email: emptyToUndefined(raw.email),
    password: emptyToUndefined(raw.password),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const normalizedEmail = parsed.data.email?.toLowerCase();
  const shouldCreateAccount = Boolean(parsed.data.createAccount);
  const hasEmail = Boolean(normalizedEmail);
  const hasPassword = Boolean(parsed.data.password);

  if (shouldCreateAccount && (!hasEmail || !hasPassword)) {
    return {
      status: "error",
      message: "Email and password are required.",
      msgID: Date.now(),
    };
  }

  const existing = shouldCreateAccount
    ? await prisma.user.findUnique({
        where: { email: normalizedEmail! },
        select: { id: true },
      })
    : null;

  if (existing) {
    return {
      status: "error",
      message: "Email already exists.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const user = shouldCreateAccount
        ? await tx.user.create({
            data: {
              email: normalizedEmail!,
              name: parsed.data.name,
              role: UserRole.STUDENT,
              passwordHash: await bcrypt.hash(parsed.data.password!, 10),
              schoolId,
            },
          })
        : null;

      await tx.student.create({
        data: {
          schoolId,
          userId: user?.id,
          name: parsed.data.name,
          otherName: parsed.data.otherName,
          gender: parsed.data.gender,
          dob: parsed.data.dob,
          admissionDate: parsed.data.admissionDate,
          fatherName: parsed.data.fatherName,
          motherName: parsed.data.motherName,
          phone: parsed.data.phone,
          address: parsed.data.address,
          status: parsed.data.status,
        },
      });
    });
  } catch (error) {
    console.error("createStudent failed", error);
    return {
      status: "error",
      message: "Unable to create student.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/students");
  return {
    status: "success",
    message: "Student created successfully.",
    msgID: Date.now(),
  };
}

export async function getStudents({
  query,
  status,
  gender,
  admissionFrom,
  admissionTo,
}: {
  query?: string;
  status?: StudentStatus | "ALL";
  gender?: "MALE" | "FEMALE" | "OTHER";
  admissionFrom?: Date;
  admissionTo?: Date;
} = {}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const where: Record<string, unknown> = { schoolId };

  if (status && status !== "ALL") {
    where.status = status;
  }

  if (gender) {
    where.gender = gender;
  }

  if (admissionFrom || admissionTo) {
    where.admissionDate = {
      ...(admissionFrom ? { gte: admissionFrom } : {}),
      ...(admissionTo ? { lte: admissionTo } : {}),
    };
  }

  if (query) {
    where.OR = [
      { name: containsInsensitive(query) },
      { phone: containsInsensitive(query) },
      { user: { email: containsInsensitive(query) } },
    ];
  }

  return prisma.student.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      gender: true,
      phone: true,
      status: true,
      admissionDate: true,
    },
  });
}

export async function getPaginatedStudents({
  page,
  query,
  status,
  gender,
  admissionFrom,
  admissionTo,
}: {
  page: number;
  query?: string;
  status?: StudentStatus | "ALL";
  gender?: "MALE" | "FEMALE" | "OTHER";
  admissionFrom?: Date;
  admissionTo?: Date;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const where: Record<string, unknown> = { schoolId };

  if (status && status !== "ALL") {
    where.status = status;
  }

  if (gender) {
    where.gender = gender;
  }

  if (admissionFrom || admissionTo) {
    where.admissionDate = {
      ...(admissionFrom ? { gte: admissionFrom } : {}),
      ...(admissionTo ? { lte: admissionTo } : {}),
    };
  }

  if (query) {
    where.OR = [
      { name: containsInsensitive(query) },
      { phone: containsInsensitive(query) },
      { user: { email: containsInsensitive(query) } },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.student.count({ where }),
    query: ({ skip, take }) =>
      prisma.student.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
        select: {
          id: true,
          name: true,
          gender: true,
          phone: true,
          status: true,
          admissionDate: true,
          userId: true,
        },
      }),
  });
}

export async function getStudentById(id: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  return prisma.student.findFirst({
    where: { id, schoolId },
    include: {
      user: {
        select: {
          id: true,
          email: true,
        },
      },
    },
  });
}

export async function updateStudent(
  _prevState: StudentActionState,
  formData: FormData,
): Promise<StudentActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = studentUpdateSchema.safeParse({
    ...raw,
    otherName: emptyToUndefined(raw.otherName),
    fatherName: emptyToUndefined(raw.fatherName),
    motherName: emptyToUndefined(raw.motherName),
    phone: emptyToUndefined(raw.phone),
    address: emptyToUndefined(raw.address),
    email: emptyToUndefined(raw.email),
    password: emptyToUndefined(raw.password),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  try {
    const existing = await prisma.student.findFirst({
      where: { id: parsed.data.id, schoolId },
      select: { id: true, userId: true },
    });
    if (!existing) {
      return {
        status: "error",
        message: "Student not found.",
        msgID: Date.now(),
      };
    }

    const normalizedEmail = parsed.data.email?.toLowerCase();
    const hasEmail = Boolean(normalizedEmail);
    const hasPassword = Boolean(parsed.data.password);

    await prisma.$transaction(async (tx) => {
      if (existing.userId) {
        if (hasPassword) {
          throw new Error("PASSWORD_UPDATE_NOT_ALLOWED");
        }
        if (hasEmail) {
          const userByEmail = await tx.user.findUnique({
            where: { email: normalizedEmail! },
            select: { id: true },
          });

          if (userByEmail && userByEmail.id !== existing.userId) {
            throw new Error("EMAIL_ALREADY_EXISTS");
          }
        }

        await tx.user.update({
          where: { id: existing.userId },
          data: {
            name: parsed.data.name,
            ...(hasEmail
              ? {
                  email: normalizedEmail!,
                  role: UserRole.STUDENT,
                  schoolId,
                }
              : {}),
          },
        });
      } else if (hasEmail || hasPassword) {
        if (!hasEmail || !hasPassword) {
          throw new Error("EMAIL_PASSWORD_REQUIRED");
        }

        const userByEmail = await tx.user.findUnique({
          where: { email: normalizedEmail! },
          select: { id: true },
        });
        if (userByEmail) {
          throw new Error("EMAIL_ALREADY_EXISTS");
        }

        const createdUser = await tx.user.create({
          data: {
            email: normalizedEmail!,
            name: parsed.data.name,
            role: UserRole.STUDENT,
            passwordHash: await bcrypt.hash(parsed.data.password!, 10),
            schoolId,
          },
          select: { id: true },
        });

        await tx.student.update({
          where: { id: parsed.data.id },
          data: { userId: createdUser.id },
        });
      }

      await tx.student.update({
        where: { id: parsed.data.id },
        data: {
          name: parsed.data.name,
          otherName: parsed.data.otherName,
          gender: parsed.data.gender,
          dob: parsed.data.dob,
          admissionDate: parsed.data.admissionDate,
          fatherName: parsed.data.fatherName,
          motherName: parsed.data.motherName,
          phone: parsed.data.phone,
          address: parsed.data.address,
          status: parsed.data.status,
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "EMAIL_ALREADY_EXISTS") {
      return {
        status: "error",
        message: "Email already exists.",
        msgID: Date.now(),
      };
    }
    if (error instanceof Error && error.message === "EMAIL_PASSWORD_REQUIRED") {
      return {
        status: "error",
        message: "Email and password are required.",
        msgID: Date.now(),
      };
    }
    if (
      error instanceof Error &&
      error.message === "PASSWORD_UPDATE_NOT_ALLOWED"
    ) {
      return {
        status: "error",
        message:
          "Password cannot be changed here for linked accounts. Use reset password.",
        msgID: Date.now(),
      };
    }
    console.error("updateStudent failed", error);
    return {
      status: "error",
      message: "Unable to update student.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/students");
  return {
    status: "success",
    message: "Student updated successfully.",
    msgID: Date.now(),
  };
}

export async function unlinkStudent(
  _prevState: StudentActionState,
  formData: FormData,
): Promise<StudentActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const id = formData.get("id");
  if (typeof id !== "string" || !id) {
    return {
      status: "error",
      message: "Student id is required",
      msgID: Date.now(),
    };
  }

  const student = await prisma.student.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      userId: true,
      name: true,
    },
  });

  if (!student) {
    return { status: "error", message: "Student not found", msgID: Date.now() };
  }

  if (!student.userId) {
    return {
      status: "error",
      message: "Student is not linked to any user account",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id },
        data: { userId: undefined },
      });
      await tx.user.delete({ where: { id: student.userId as string } });
    });
  } catch (error) {
    console.error("unlinkStudent failed", error);
    return {
      status: "error",
      message: "Unable to unlink student account.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/students");
  return {
    status: "success",
    message: "Student account unlinked successfully.",
    msgID: Date.now(),
  };
}

export async function deleteStudent(
  _prevState: StudentActionState,
  formData: FormData,
): Promise<StudentActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const id = formData.get("id");
  if (typeof id !== "string" || !id) {
    return {
      status: "error",
      message: "Student id is required",
      msgID: Date.now(),
    };
  }

  const student = await prisma.student.findFirst({
    where: { id, schoolId },
    select: {
      userId: true,
      _count: {
        select: { enrollments: true, invoices: true },
      },
    },
  });

  if (!student) {
    return { status: "error", message: "Student not found", msgID: Date.now() };
  }

  if (student._count.enrollments > 0 || student._count.invoices > 0) {
    return {
      status: "error",
      message: "Student has related records. Remove them first.",
      msgID: Date.now(),
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.student.delete({ where: { id } });
    if (student.userId) {
      await tx.user.delete({ where: { id: student.userId } });
    }
  });
  revalidateLocalizedPath("/school/students");
  return {
    status: "success",
    message: "Student deleted successfully.",
    msgID: Date.now(),
  };
}

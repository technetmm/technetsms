import { z } from "zod";
import {
  ClassType,
  DayOfWeek,
  AttendanceStatus,
  EnrollmentStatus,
  Gender,
  MaritalStatus,
  PaymentStatus,
  ProgramType,
  StudentStatus,
  StaffStatus,
  UserRole,
  BillingType,
  Currency,
} from "@/app/generated/prisma/enums";

export const studentCreateSchema = z.object({
  name: z.string().min(2, "Name is required"),
  otherName: z.string().optional(),
  gender: z.nativeEnum(Gender),
  dob: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? null : value,
    z.coerce.date().nullable(),
  ),
  admissionDate: z.coerce.date(),
  fatherName: z.string().optional(),
  motherName: z.string().optional(),
  phone: z
    .string()
    .optional()
    .refine(
      (value) => !value || /^[0-9+()\-\s]{6,}$/.test(value),
      "Invalid phone number",
    ),
  address: z.string().optional(),
  status: z.nativeEnum(StudentStatus),
  createAccount: z.preprocess(
    (value) => value === "on",
    z.boolean().optional(),
  ),
  email: z.string().email("Valid email is required").optional(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional(),
});

export const studentUpdateSchema = studentCreateSchema.extend({
  id: z.string().min(1),
});

export const classCreateSchema = z.object({
  name: z.string().min(2, "Class name is required"),
  courseId: z.string().min(1),
  classType: z.nativeEnum(ClassType),
  programType: z.nativeEnum(ProgramType),
  billingType: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined
        ? BillingType.ONE_TIME
        : value,
    z.nativeEnum(BillingType),
  ),
  fee: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? 0 : value,
    z.coerce.number().nonnegative("Fee cannot be negative"),
  ),
});

export const sectionCreateSchema = z.object({
  classId: z.string().min(1),
  name: z.string().min(1, "Section name is required"),
  staffId: z.string().optional(),
  room: z.string().optional(),
  capacity: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().positive().optional(),
  ),
});

export const sectionMultiStaffSchema = z.object({
  id: z.string().optional(),
  classId: z.string().min(1, "Class is required"),
  name: z.string().min(1, "Section name is required"),
  staffIds: z.array(z.string().min(1)).optional().default([]),
  room: z.string().optional(),
  meetingLink: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? undefined : value,
    z
      .string()
      .url("Meeting link must be a valid URL.")
      .refine(
        (value) => value.startsWith("http://") || value.startsWith("https://"),
        {
          message: "Meeting link must start with http:// or https://.",
        },
      )
      .optional(),
  ),
  capacity: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? 30 : value,
    z.coerce.number().int().positive("Capacity must be at least 1"),
  ),
});

export const subjectCreateSchema = z.object({
  name: z.string().trim().min(2, "Subject name is required"),
});

export const subjectUpdateSchema = subjectCreateSchema.extend({
  id: z.string().min(1, "Subject id is required"),
});

export const courseCreateSchema = z.object({
  name: z.string().trim().min(2, "Course name is required"),
  subjectIds: z.array(z.string().min(1)).min(1, "Select at least one subject"),
});

export const courseUpdateSchema = courseCreateSchema.extend({
  id: z.string().min(1, "Course id is required"),
});

const staffSalaryRateRule = (
  data: {
    salaryRateType:
      | "PER_SECTION"
      | "PER_HOUR"
      | "PER_DAY"
      | "PER_WEEK"
      | "PER_MONTH"
      | "PER_YEAR";
    salaryRate?: number;
  },
  ctx: z.RefinementCtx,
) => {
  if (data.salaryRate == null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["salaryRate"],
      message: "Salary rate is required.",
    });
  }
};

const staffBaseSchema = z.object({
  name: z.string().min(2, "Name is required"),
  otherName: z.string().optional(),
  jobTitle: z.string().min(2, "Job title is required"),
  nrcNumber: z.string().min(3, "NRC number is required"),
  dob: z.coerce.date(),
  email: z.string().email("Valid email is required"),
  gender: z.nativeEnum(Gender),
  maritalStatus: z.nativeEnum(MaritalStatus),
  parmentAddress: z.string().optional(),
  currentAddress: z.string().optional(),
  phone: z.string().min(6).optional(),
  hireDate: z.coerce.date(),
  exitDate: z.coerce.date().optional(),
  status: z.nativeEnum(StaffStatus),
  salaryCurrency: z.nativeEnum(Currency),
  salaryRateType: z.enum([
    "PER_SECTION",
    "PER_HOUR",
    "PER_DAY",
    "PER_WEEK",
    "PER_MONTH",
    "PER_YEAR",
  ]),
  salaryRate: z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.coerce.number().nonnegative("Salary rate cannot be negative").optional(),
  ),
  remark: z.string().optional(),
});

export const staffCreateSchema = staffBaseSchema
  .extend({
  password: z.string().min(8, "Password must be at least 8 characters"),
  })
  .superRefine(staffSalaryRateRule);

export const staffUpdateSchema = staffBaseSchema
  .extend({
    id: z.string().min(1, "Staff id is required"),
    exitDate: z.preprocess(
      (value) => (value === "" ? null : value),
      z.coerce.date().nullable().optional(),
    ),
  })
  .superRefine(staffSalaryRateRule);

const timeString = z
  .string()
  .regex(/^\d{2}:\d{2}$/, "Time must be in HH:mm format");

export const timetableSlotSchema = z
  .object({
    id: z.string().optional(),
    sectionId: z.string().min(1, "Section is required"),
    staffId: z.string().min(1, "Staff is required"),
    dayOfWeek: z.nativeEnum(DayOfWeek),
    startTime: timeString,
    endTime: timeString,
    room: z.string().optional(),
    remark: z.string().max(500).nullable().optional(),
  })
  .refine(
    (value) => {
      const [sH, sM] = value.startTime.split(":").map(Number);
      const [eH, eM] = value.endTime.split(":").map(Number);
      return eH * 60 + eM > sH * 60 + sM;
    },
    { message: "End time must be after start time", path: ["endTime"] },
  );

export const staffAttendanceSchema = z.object({
  staffId: z.string().min(1, "Staff is required"),
  sectionId: z.string().min(1, "Section is required"),
  date: z.coerce.date(),
  status: z.nativeEnum(AttendanceStatus),
  remark: z.string().max(500).nullable().optional(),
});

const optionalDateInput = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? null : value,
  z.coerce.date().nullable(),
);

const enrollmentFocDateRule = (
  data: { focStartDate?: Date | null; focEndDate?: Date | null },
  ctx: z.RefinementCtx,
) => {
  if (!data.focStartDate && !data.focEndDate) return;

  if (!data.focStartDate && data.focEndDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["focStartDate"],
      message: "FOC start date is required.",
    });
  }

  if (
    data.focStartDate &&
    data.focEndDate &&
    data.focEndDate < data.focStartDate
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["focEndDate"],
      message: "FOC end date must be after the start date.",
    });
  }
};

export const enrollmentCreateSchema = z.object({
  studentId: z.string().min(1, "Student is required"),
  sectionId: z.string().min(1, "Section is required"),
  enrolledAt: z.coerce.date(),
  discountType: z.enum(["NONE", "FIXED", "PERCENT"]).optional().default("NONE"),
  discountValue: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? 0 : value,
    z.coerce.number().min(0, "Discount must be >= 0"),
  ),
  focStartDate: optionalDateInput,
  focEndDate: optionalDateInput,
}).superRefine(enrollmentFocDateRule);

export const enrollmentUpdateSchema = z.object({
  id: z.string().min(1, "Enrollment id is required"),
  status: z.nativeEnum(EnrollmentStatus),
});

export const enrollmentDetailsUpdateSchema = z.object({
  id: z.string().min(1, "Enrollment id is required"),
  studentId: z.string().min(1, "Student is required"),
  sectionId: z.string().min(1, "Section is required"),
  enrolledAt: z.coerce.date(),
  status: z.nativeEnum(EnrollmentStatus),
  discountType: z.enum(["NONE", "FIXED", "PERCENT"]).optional().default("NONE"),
  discountValue: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? 0 : value,
    z.coerce.number().min(0, "Discount must be >= 0"),
  ),
  focStartDate: optionalDateInput,
  focEndDate: optionalDateInput,
}).superRefine(enrollmentFocDateRule);

export const enrollmentAttendanceSchema = z.object({
  studentId: z.string().min(1, "Student is required"),
  sectionId: z.string().min(1, "Section is required"),
  date: z.coerce.date(),
  status: z.nativeEnum(AttendanceStatus),
  remark: z.string().max(500).nullable().optional(),
});

export const teacherAttendanceSchema = z.object({
  studentId: z.string().min(1, "Student is required"),
  sectionId: z.string().min(1, "Section is required"),
  date: z.coerce.date(),
  status: z.nativeEnum(AttendanceStatus),
  remark: z.string().max(500).nullable().optional(),
});

export const attendanceUpdateSchema = z.object({
  id: z.string().min(1, "Attendance id is required"),
  status: z.nativeEnum(AttendanceStatus),
  remark: z.string().max(500).nullable().optional(),
});

export const enrollmentProgressSchema = z.object({
  enrollmentId: z.string().min(1, "Enrollment is required"),
  progress: z.coerce
    .number()
    .min(0, "Progress must be at least 0")
    .max(100, "Progress cannot exceed 100"),
  remark: z.string().nullable().optional(),
});

export const invoiceUpdateSchema = z.object({
  id: z.string().min(1, "Invoice id is required"),
  status: z.nativeEnum(PaymentStatus),
});

export const invoiceDeleteSchema = z.object({
  id: z.string().min(1, "Invoice id is required"),
});

export const invoiceOneTimeDiscountSchema = z.object({
  invoiceId: z.string().min(1, "Invoice is required"),
  oneTimeDiscount: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? 0 : value,
    z.coerce.number().min(0, "Discount must be >= 0"),
  ),
});

export const invoiceGenerateByStudentSchema = z.object({
  studentId: z.string().min(1, "Student is required"),
});

export const enrollmentActorRoleSchema = z
  .nativeEnum(UserRole)
  .refine(
    (role) =>
      role === UserRole.SCHOOL_SUPER_ADMIN ||
      role === UserRole.SCHOOL_ADMIN ||
      role === UserRole.SUPER_ADMIN,
    { message: "Only staff/admin can enroll students." },
  );

export const paymentCreateSchema = z.object({
  invoiceId: z.string().min(1, "Invoice is required"),
  amount: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? undefined : value,
    z.coerce.number().positive("Payment amount must be greater than 0"),
  ),
  method: z.string().min(2, "Payment method is required"),
});

export const refundCreateSchema = z.object({
  paymentId: z.string().min(1, "Payment is required"),
  amount: z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? undefined : value,
    z.coerce.number().positive("Refund amount must be greater than 0"),
  ),
  reason: z.string().optional(),
});

export const payrollGenerateSchema = z.object({
  month: z.coerce.date(),
});

const replacementDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const replacementClassCreateSchema = z
  .object({
    timetableId: z.string().min(1, "Timetable slot is required"),
    originalDate: replacementDateString,
    replacementDate: replacementDateString,
    startTime: timeString,
    endTime: timeString,
    room: z.string().max(120).optional(),
    remark: z.string().max(500).optional(),
  })
  .refine(
    (value) => {
      const [sH, sM] = value.startTime.split(":").map(Number);
      const [eH, eM] = value.endTime.split(":").map(Number);
      return eH * 60 + eM > sH * 60 + sM;
    },
    { message: "End time must be after start time", path: ["endTime"] },
  );

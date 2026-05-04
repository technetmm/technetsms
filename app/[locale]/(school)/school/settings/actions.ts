"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import { prisma } from "@/lib/prisma";
import { getServerAuth } from "@/auth";
import { logAction } from "@/lib/audit-log";
import { Currency } from "@/app/generated/prisma/enums";
import {
  changeEmailSchema,
  changePasswordSchema,
  schoolProfileSchema,
} from "@/lib/validators/settings";
import { requireSchoolOwnerAdminAccess } from "@/lib/rbac";
import { saveProfileImage, removeProfileImage } from "@/lib/upload";
import {
  buildOtpAuthUrl,
  generateQrCodeDataUrl,
  generateTwoFactorSecret,
  verifyTwoFactorToken,
} from "@/lib/auth/2fa";
import {
  buildEmailVerificationIdentifier,
  buildVerificationEmailBody,
  buildVerificationEmailSubject,
  generateEmailVerificationCode,
  hashEmailVerificationCode,
  normalizeEmail,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_MS,
  EMAIL_VERIFICATION_TTL_MS,
  verifyEmailVerificationCode,
} from "@/lib/auth/email-verification";
import { processEmailJob } from "@/lib/jobs/email.job";
import { forbidden, redirect, unauthorized } from "next/navigation";

export type ActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  qrCode?: string;
  msgID?: number;
};

const CheckEmailType = {
  SIGNUP: "sign_up",
  CHANGE_EMAIL: "change_email",
} as const;

export type CheckEmailType =
  (typeof CheckEmailType)[keyof typeof CheckEmailType];

export type CheckEmailVerified = {
  email?: string;
  type: CheckEmailType;
};

async function getSettingsActionTranslations() {
  return getTranslations("SettingsActions");
}

function translateValidationMessage(
  t: Awaited<ReturnType<typeof getSettingsActionTranslations>>,
  message: string | undefined,
) {
  if (!message) {
    return t("errors.unknown");
  }

  if (message.startsWith("validation.")) {
    return t(message as Parameters<typeof t>[0]);
  }

  return message;
}

function revalidateSettingsPages() {
  revalidateLocalizedPath("/school/settings");
  revalidateLocalizedPath("/teacher/settings");
  revalidateLocalizedPath("/student/settings");
  revalidateLocalizedPath("/platform/settings");
}

const tokenSchema = z
  .string()
  .trim()
  .min(6, "validation.otp.required")
  .max(6, "validation.otp.length");

function getFormValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function toSlug(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export async function uploadProfilePhoto(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const file = formData.get("photo");
  if (!(file instanceof File)) {
    return {
      status: "error",
      message: t("errors.selectImage"),
      msgID: Date.now(),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { image: true },
  });

  if (!user) {
    return {
      status: "error",
      message: t("errors.userNotFound"),
      msgID: Date.now(),
    };
  }

  const result = await saveProfileImage({ file, existingUrl: user.image });

  await prisma.user.update({
    where: { id: session.user.id },
    data: { image: result.url },
  });
  await logAction({
    action: "UPDATE",
    entity: "UserProfile",
    entityId: session.user.id,
    metadata: { field: "image" },
  });

  revalidateSettingsPages();
  return {
    status: "success",
    message: t("success.profilePhotoUpdated"),
    msgID: Date.now(),
  };
}

export async function removeProfilePhotoAction(): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { image: true },
  });

  if (!user) {
    return {
      status: "error",
      message: t("errors.userNotFound"),
      msgID: Date.now(),
    };
  }

  await removeProfileImage(user.image);
  await prisma.user.update({
    where: { id: session.user.id },
    data: { image: null },
  });
  await logAction({
    action: "UPDATE",
    entity: "UserProfile",
    entityId: session.user.id,
    metadata: { field: "image", removed: true },
  });

  revalidateSettingsPages();
  return {
    status: "success",
    message: t("success.profilePhotoRemoved"),
    msgID: Date.now(),
  };
}

export async function startTwoFactorSetup(): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id || !session.user.email) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const secret = generateTwoFactorSecret();
  const otpauth = buildOtpAuthUrl({
    email: session.user.email,
    secret,
  });

  const qrCode = await generateQrCodeDataUrl(otpauth);

  await prisma.user.update({
    where: { id: session.user.id },
    data: { twoFactorSecret: secret, twoFactorEnabled: false },
  });

  return {
    status: "success",
    message: t("success.scanQr"),
    msgID: Date.now(),
    qrCode,
  };
}

export async function verifyTwoFactorSetup(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const tokenValue = formData.get("token");
  const parsed = tokenSchema.safeParse(tokenValue);
  if (!parsed.success) {
    return {
      status: "error",
      message: translateValidationMessage(t, parsed.error.errors[0]?.message),
      msgID: Date.now(),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { twoFactorSecret: true },
  });

  if (!user?.twoFactorSecret) {
    return {
      status: "error",
      message: t("errors.twoFactorNotStarted"),
      msgID: Date.now(),
    };
  }

  const isValid = verifyTwoFactorToken({
    token: parsed.data,
    secret: user.twoFactorSecret,
  });

  if (!isValid) {
    return {
      status: "error",
      message: t("errors.invalidCode"),
      msgID: Date.now(),
    };
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: { twoFactorEnabled: true },
  });
  await logAction({
    action: "UPDATE",
    entity: "TwoFactor",
    entityId: session.user.id,
    metadata: { enabled: true },
  });

  revalidateSettingsPages();
  return {
    status: "success",
    message: t("success.twoFactorEnabled"),
    msgID: Date.now(),
  };
}

export async function disableTwoFactor(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const password = formData.get("password");
  if (typeof password !== "string" || password.length < 8) {
    return {
      status: "error",
      message: t("validation.shared.passwordRequired"),
      msgID: Date.now(),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { passwordHash: true },
  });

  if (!user?.passwordHash) {
    return {
      status: "error",
      message: t("errors.passwordLoginNotConfigured"),
      msgID: Date.now(),
    };
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return {
      status: "error",
      message: t("errors.invalidPassword"),
      msgID: Date.now(),
    };
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: { twoFactorEnabled: false, twoFactorSecret: null },
  });
  await logAction({
    action: "UPDATE",
    entity: "TwoFactor",
    entityId: session.user.id,
    metadata: { enabled: false },
  });

  revalidateSettingsPages();
  return {
    status: "success",
    message: t("success.twoFactorDisabled"),
    msgID: Date.now(),
  };
}

export async function changeEmailAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const parsed = changeEmailSchema.safeParse({
    newEmail: getFormValue(formData, "newEmail"),
    password: getFormValue(formData, "password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: translateValidationMessage(t, parsed.error.errors[0]?.message),
      msgID: Date.now(),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, passwordHash: true },
  });

  if (!user?.passwordHash) {
    return {
      status: "error",
      message: t("errors.passwordLoginNotConfigured"),
      msgID: Date.now(),
    };
  }

  const passwordValid = await bcrypt.compare(
    parsed.data.password,
    user.passwordHash,
  );

  if (!passwordValid) {
    return {
      status: "error",
      message: t("errors.invalidPassword"),
      msgID: Date.now(),
    };
  }

  if (parsed.data.newEmail === user.email) {
    return {
      status: "error",
      message: t("errors.emailUnchanged"),
      msgID: Date.now(),
    };
  }

  const existing = await prisma.user.findUnique({
    where: { email: parsed.data.newEmail },
    select: { id: true },
  });

  if (existing && existing.id !== session.user.id) {
    return {
      status: "error",
      message: t("errors.emailInUse"),
      msgID: Date.now(),
    };
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: { email: parsed.data.newEmail },
  });
  await logAction({
    action: "UPDATE",
    entity: "User",
    entityId: session.user.id,
    metadata: { field: "email" },
  });

  revalidateSettingsPages();
  return {
    status: "success",
    message: t("success.emailUpdated"),
    msgID: Date.now(),
  };
}

export async function changePasswordAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const parsed = changePasswordSchema.safeParse({
    currentPassword: getFormValue(formData, "currentPassword"),
    newPassword: getFormValue(formData, "newPassword"),
    confirmPassword: getFormValue(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: translateValidationMessage(t, parsed.error.errors[0]?.message),
      msgID: Date.now(),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { passwordHash: true },
  });

  if (!user?.passwordHash) {
    return {
      status: "error",
      message: t("errors.passwordLoginNotConfigured"),
      msgID: Date.now(),
    };
  }

  const passwordValid = await bcrypt.compare(
    parsed.data.currentPassword,
    user.passwordHash,
  );

  if (!passwordValid) {
    return {
      status: "error",
      message: t("errors.currentPasswordIncorrect"),
      msgID: Date.now(),
    };
  }

  const newHash = await bcrypt.hash(parsed.data.newPassword, 10);

  await prisma.user.update({
    where: { id: session.user.id },
    data: { passwordHash: newHash },
  });
  await logAction({
    action: "UPDATE",
    entity: "User",
    entityId: session.user.id,
    metadata: { field: "password" },
  });

  revalidateSettingsPages();
  return {
    status: "success",
    message: t("success.passwordUpdated"),
    msgID: Date.now(),
  };
}

export async function updateSchoolProfileAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  let ownerUser: Awaited<ReturnType<typeof requireSchoolOwnerAdminAccess>>;
  try {
    ownerUser = await requireSchoolOwnerAdminAccess();
  } catch {
    return {
      status: "error",
      message: t("errors.schoolOwnerOnly"),
      msgID: Date.now(),
    };
  }

  if (!ownerUser.schoolId) {
    return {
      status: "error",
      message: t("errors.schoolContextNotFound"),
      msgID: Date.now(),
    };
  }

  const parsed = schoolProfileSchema.safeParse({
    name: getFormValue(formData, "name"),
    slug: getFormValue(formData, "slug"),
    currency: getFormValue(formData, "currency") as Currency,
    billingDayOfMonth: getFormValue(formData, "billingDayOfMonth"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: translateValidationMessage(t, parsed.error.errors[0]?.message),
      msgID: Date.now(),
    };
  }

  const slug = toSlug(parsed.data.slug);
  if (!slug) {
    return {
      status: "error",
      message: t("errors.invalidSchoolSlug"),
      msgID: Date.now(),
    };
  }

  const existing = await prisma.tenant.findFirst({
    where: { slug, id: { not: ownerUser.schoolId } },
    select: { id: true },
  });
  if (existing) {
    return {
      status: "error",
      message: t("errors.slugTaken"),
      msgID: Date.now(),
    };
  }

  await prisma.tenant.update({
    where: { id: ownerUser.schoolId },
    data: {
      name: parsed.data.name.trim(),
      slug,
      currency: parsed.data.currency,
      billingDayOfMonth: parsed.data.billingDayOfMonth,
    },
  });

  await logAction({
    action: "UPDATE",
    entity: "Tenant",
    entityId: ownerUser.schoolId,
    schoolId: ownerUser.schoolId,
    userId: ownerUser.id,
    metadata: {
      operation: "update_school_profile",
      slug,
      name: parsed.data.name.trim(),
      currency: parsed.data.currency,
      billingDayOfMonth: parsed.data.billingDayOfMonth,
    },
  });

  revalidateLocalizedPath("/school/settings/school-profile");
  revalidateLocalizedPath("/school/settings");
  revalidateLocalizedPath("/school/dashboard");
  return {
    status: "success",
    message: t("success.schoolProfileUpdated"),
    msgID: Date.now(),
  };
}

export async function initiateEmailChangeAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const parsed = changeEmailSchema.safeParse({
    newEmail: getFormValue(formData, "newEmail"),
    password: getFormValue(formData, "password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: translateValidationMessage(t, parsed.error.errors[0]?.message),
      msgID: Date.now(),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, passwordHash: true, name: true },
  });

  if (!user?.passwordHash) {
    return {
      status: "error",
      message: t("errors.passwordLoginNotConfigured"),
      msgID: Date.now(),
    };
  }

  const passwordValid = await bcrypt.compare(
    parsed.data.password,
    user.passwordHash,
  );

  if (!passwordValid) {
    return {
      status: "error",
      message: t("errors.invalidPassword"),
      msgID: Date.now(),
    };
  }

  if (parsed.data.newEmail === user.email) {
    return {
      status: "error",
      message: t("errors.emailUnchanged"),
      msgID: Date.now(),
    };
  }

  const existing = await prisma.user.findUnique({
    where: { email: parsed.data.newEmail },
    select: { id: true },
  });

  if (existing && existing.id !== session.user.id) {
    return {
      status: "error",
      message: t("errors.emailInUse"),
      msgID: Date.now(),
    };
  }

  const normalizedNewEmail = normalizeEmail(parsed.data.newEmail);
  const verificationCode = generateEmailVerificationCode();
  const verificationTokenHash =
    await hashEmailVerificationCode(verificationCode);
  const verificationExpiresAt = new Date(
    Date.now() + EMAIL_VERIFICATION_TTL_MS,
  );

  const identifier = buildEmailVerificationIdentifier(
    session.user.id,
    "email_change",
  );

  await prisma.$transaction(async (tx) => {
    await tx.verificationToken.deleteMany({
      where: { identifier },
    });
    await tx.verificationToken.create({
      data: {
        identifier,
        token: verificationTokenHash,
        expires: verificationExpiresAt,
      },
    });
  });

  let emailSent = false;
  try {
    await processEmailJob({
      to: normalizedNewEmail,
      subject: buildVerificationEmailSubject(),
      body: buildVerificationEmailBody({
        userName: user.name ?? "User",
        schoolName: "your account",
        code: verificationCode,
      }),
    });
    emailSent = true;
  } catch (error) {
    console.error("initiateEmailChangeAction processEmailJob failed", {
      email: normalizedNewEmail,
      error,
    });
    emailSent = false;
  }

  if (!emailSent) {
    await prisma.verificationToken.deleteMany({
      where: { identifier, token: verificationTokenHash },
    });
    return {
      status: "error",
      message: t("errors.emailSendFailed"),
      msgID: Date.now(),
    };
  }

  return {
    status: "success",
    message: t("success.emailChangeVerificationSent"),
    msgID: Date.now(),
  };
}

export async function verifyEmailChangeAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  console.log("session", session);
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const verifyEmailSchema = z.object({
    newEmail: z.string().trim().email(t("errors.invalidEmail")),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, t("errors.codeLength")),
  });

  const parsed = verifyEmailSchema.safeParse({
    newEmail: formData.get("newEmail"),
    code: formData.get("code"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: translateValidationMessage(t, parsed.error.errors[0]?.message),
      msgID: Date.now(),
    };
  }

  const normalizedNewEmail = normalizeEmail(parsed.data.newEmail);
  const identifier = buildEmailVerificationIdentifier(
    session.user.id,
    "email_change",
  );

  const tokenRecord = await prisma.verificationToken.findFirst({
    where: { identifier },
    orderBy: { createdAt: "desc" },
    select: {
      token: true,
      expires: true,
    },
  });

  if (!tokenRecord) {
    return {
      status: "error",
      message: t("errors.codeMissing"),
      msgID: Date.now(),
    };
  }

  if (tokenRecord.expires.getTime() <= Date.now()) {
    return {
      status: "error",
      message: t("errors.codeExpired"),
      msgID: Date.now(),
    };
  }

  const isValidCode = await verifyEmailVerificationCode(
    parsed.data.code,
    tokenRecord.token,
  );

  if (!isValidCode) {
    return {
      status: "error",
      message: t("errors.codeInvalid"),
      msgID: Date.now(),
    };
  }

  const existing = await prisma.user.findUnique({
    where: { email: normalizedNewEmail },
    select: { id: true },
  });

  if (existing && existing.id !== session.user.id) {
    return {
      status: "error",
      message: t("errors.emailInUse"),
      msgID: Date.now(),
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: session.user.id },
      data: { email: normalizedNewEmail },
    });
    await tx.verificationToken.deleteMany({
      where: { identifier },
    });
  });

  await logAction({
    action: "UPDATE",
    entity: "User",
    entityId: session.user.id,
    metadata: { field: "email", newEmail: normalizedNewEmail },
  });

  revalidateSettingsPages();
  return {
    status: "success",
    message: t("success.emailUpdated"),
    msgID: Date.now(),
  };
}

export async function resendEmailChangeCodeAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const t = await getSettingsActionTranslations();
  const session = await getServerAuth();
  if (!session?.user?.id) {
    return {
      status: "error",
      message: t("errors.unauthorized"),
      msgID: Date.now(),
    };
  }

  const resendEmailSchema = z.object({
    newEmail: z.string().trim().email(t("errors.invalidEmail")),
  });

  const parsed = resendEmailSchema.safeParse({
    newEmail: formData.get("newEmail"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: translateValidationMessage(t, parsed.error.errors[0]?.message),
      msgID: Date.now(),
    };
  }

  const normalizedNewEmail = normalizeEmail(parsed.data.newEmail);
  const identifier = buildEmailVerificationIdentifier(
    session.user.id,
    "email_change",
  );

  const latestToken = await prisma.verificationToken.findFirst({
    where: { identifier },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (latestToken) {
    const ageMs = Date.now() - latestToken.createdAt.getTime();
    if (ageMs < EMAIL_VERIFICATION_RESEND_COOLDOWN_MS) {
      return {
        status: "error",
        message: t("errors.cooldown"),
        msgID: Date.now(),
      };
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true },
  });

  if (!user) {
    return {
      status: "error",
      message: t("errors.userNotFound"),
      msgID: Date.now(),
    };
  }

  const verificationCode = generateEmailVerificationCode();
  const verificationTokenHash =
    await hashEmailVerificationCode(verificationCode);
  const verificationExpiresAt = new Date(
    Date.now() + EMAIL_VERIFICATION_TTL_MS,
  );

  await prisma.verificationToken.create({
    data: {
      identifier,
      token: verificationTokenHash,
      expires: verificationExpiresAt,
    },
  });

  let emailSent = false;
  try {
    await processEmailJob({
      to: normalizedNewEmail,
      subject: buildVerificationEmailSubject(),
      body: buildVerificationEmailBody({
        userName: user.name ?? "User",
        schoolName: "your account",
        code: verificationCode,
      }),
    });
    emailSent = true;
  } catch (error) {
    console.error("resendEmailChangeCodeAction processEmailJob failed", {
      email: normalizedNewEmail,
      error,
    });
    emailSent = false;
  }

  if (!emailSent) {
    await prisma.verificationToken.deleteMany({
      where: {
        identifier,
        token: verificationTokenHash,
      },
    });
    return {
      status: "error",
      message: t("errors.emailSendFailed"),
      msgID: Date.now(),
    };
  }

  await prisma.verificationToken.deleteMany({
    where: {
      identifier,
      token: { not: verificationTokenHash },
    },
  });

  return {
    status: "success",
    message: t("success.verificationCodeResent"),
    msgID: Date.now(),
  };
}

export async function checkEmailVerified({ email, type }: CheckEmailVerified) {
  if (!email || !type || (type !== "change_email" && type !== "sign_up")) {
    return forbidden();
  }

  if (type === "change_email") {
    const session = await getServerAuth();
    if (!session?.user.id) {
      return unauthorized();
    }

    const user = await prisma.user.findUnique({
      where: { id: session?.user.id },
      select: { email: true },
    });

    const normalizedEmail = normalizeEmail(email);
    if (user?.email === normalizedEmail) {
      return redirect("..");
    }

    const newEmailAccount = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { emailVerifiedAt: true },
    });

    if (Boolean(newEmailAccount?.emailVerifiedAt)) {
      return redirect("..");
    }
  } else if (type === "sign_up") {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { emailVerifiedAt: true },
    });

    if (Boolean(user?.emailVerifiedAt)) {
      return redirect("..");
    }
  }

  return null;
}

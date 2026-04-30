import "next-auth";
import "next-auth/jwt";
import { UserRole } from "@/app/generated/prisma/enums";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      schoolId?: string | null;
      isSchoolOwner?: boolean;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      timeZone?: string;
    };
  }

  interface User {
    role: UserRole;
    schoolId?: string | null;
    isSchoolOwner?: boolean;
    sessionId?: string;
    timeZone?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    timeZone?: string;
    schoolId?: string | null;
    isSchoolOwner?: boolean;
    sessionId?: string;
  }
}

import type { PrismaClient } from "@/app/generated/prisma/client";
import { AttendanceStatus, ClassSessionStatus } from "@/app/generated/prisma/enums";

export interface StudentAttendanceSummary {
  enrollmentId: string;
  studentName: string;
  totalSessions: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  leaveCount: number;
  attendanceRate: number;
}

export interface TeacherWorkloadSummary {
  staffId: string;
  teacherName: string;
  scheduledHours: number;
  completedHours: number;
  cancelledHours: number;
  sessionCount: number;
}

export interface FinancialPerformanceSummary {
  totalInvoiced: number;
  totalPaid: number;
  totalOutstanding: number;
  paidRatio: number;
}

export class ReportingService {
  /**
   * Aggregate student attendance statistics for a section within a given timeframe.
   */
  static async getStudentAttendanceSummary(
    db: PrismaClient,
    input: { schoolId: string; sectionId: string; startDate: Date; endDate: Date },
  ): Promise<StudentAttendanceSummary[]> {
    const enrollments = await db.enrollment.findMany({
      where: {
        schoolId: input.schoolId,
        sectionId: input.sectionId,
      },
      include: {
        student: { select: { name: true } },
        attendance: {
          where: {
            date: {
              gte: input.startDate,
              lte: input.endDate,
            },
          },
        },
      },
    });

    return enrollments.map((enr) => {
      const total = enr.attendance.length;
      const present = enr.attendance.filter((a) => a.status === AttendanceStatus.PRESENT).length;
      const absent = enr.attendance.filter((a) => a.status === AttendanceStatus.ABSENT).length;
      const late = enr.attendance.filter((a) => a.status === AttendanceStatus.LATE).length;
      const leave = enr.attendance.filter((a) => a.status === AttendanceStatus.LEAVE).length;

      const attendanceRate = total > 0 ? (present + late + leave) / total : 1.0;

      return {
        enrollmentId: enr.id,
        studentName: enr.student.name,
        totalSessions: total,
        presentCount: present,
        absentCount: absent,
        lateCount: late,
        leaveCount: leave,
        attendanceRate,
      };
    });
  }

  /**
   * Aggregate workload statistics for staff members.
   */
  static async getTeacherWorkload(
    db: PrismaClient,
    input: { schoolId: string; startDate: Date; endDate: Date; staffId?: string },
  ): Promise<TeacherWorkloadSummary[]> {
    const staff = await db.staff.findMany({
      where: {
        schoolId: input.schoolId,
        ...(input.staffId ? { id: input.staffId } : {}),
      },
      include: {
        actualClassSessions: {
          where: {
            sessionDate: {
              gte: input.startDate,
              lte: input.endDate,
            },
          },
          select: {
            status: true,
            startAt: true,
            endAt: true,
          },
        },
        scheduledClassSessions: {
          where: {
            sessionDate: {
              gte: input.startDate,
              lte: input.endDate,
            },
          },
          select: {
            status: true,
            startAt: true,
            endAt: true,
          },
        },
      },
    });

    const durationHours = (start: Date, end: Date) => {
      return Math.max(0, (end.getTime() - start.getTime()) / 3_600_000);
    };

    return staff.map((st) => {
      // Completed sessions are tied to the actualStaffId
      const completedSessions = st.actualClassSessions.filter(
        (s) => s.status === ClassSessionStatus.COMPLETED,
      );
      const completedHours = completedSessions.reduce(
        (sum, s) => sum + durationHours(s.startAt, s.endAt),
        0,
      );

      // Scheduled sessions are tied to the scheduledStaffId
      const scheduledSessions = st.scheduledClassSessions;
      const scheduledHours = scheduledSessions.reduce(
        (sum, s) => sum + durationHours(s.startAt, s.endAt),
        0,
      );

      // Cancelled sessions are tied to scheduledStaffId
      const cancelledSessions = scheduledSessions.filter(
        (s) => s.status === ClassSessionStatus.CANCELLED,
      );
      const cancelledHours = cancelledSessions.reduce(
        (sum, s) => sum + durationHours(s.startAt, s.endAt),
        0,
      );

      return {
        staffId: st.id,
        teacherName: st.name,
        scheduledHours,
        completedHours,
        cancelledHours,
        sessionCount: completedSessions.length,
      };
    });
  }

  /**
   * Get overall school financial indicators across invoices.
   */
  static async getFinancialPerformance(
    db: PrismaClient,
    input: { schoolId: string; startDate: Date; endDate: Date },
  ): Promise<FinancialPerformanceSummary> {
    const invoices = await db.invoice.findMany({
      where: {
        schoolId: input.schoolId,
        createdAt: {
          gte: input.startDate,
          lte: input.endDate,
        },
      },
      select: {
        finalAmount: true,
        paidAmount: true,
        status: true,
      },
    });

    let totalInvoiced = 0;
    let totalPaid = 0;

    for (const inv of invoices) {
      totalInvoiced += Number(inv.finalAmount);
      totalPaid += Number(inv.paidAmount);
    }

    const totalOutstanding = Math.max(0, totalInvoiced - totalPaid);
    const paidRatio = totalInvoiced > 0 ? totalPaid / totalInvoiced : 1.0;

    return {
      totalInvoiced,
      totalPaid,
      totalOutstanding,
      paidRatio,
    };
  }
}

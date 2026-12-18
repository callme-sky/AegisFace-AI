"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  attendanceCorrections,
  attendanceRecords,
  notifications,
  userProfiles,
  users,
} from "@/db/schema";
import { USER_ROLES } from "@/config/roles";
import { assertRole, AuthorizationError } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit/logger";
import type { ActionResult } from "@/types";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required.").max(120),
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  role: z.enum(["admin", "teacher", "student"]),
  phone: z.string().trim().max(32).optional().or(z.literal("")),
});

const updateUserSchema = z.object({
  userId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(["admin", "teacher", "student"]),
  status: z.enum(["active", "inactive", "suspended", "pending_approval"]),
  phone: z.string().trim().max(32).optional().or(z.literal("")),
});

const resetPasswordSchema = z.object({
  userId: z.string().uuid(),
  newPassword: z.string().min(8, "Password must be at least 8 characters.").max(128),
});

const adminEditAttendanceSchema = z.object({
  recordId: z.string().uuid(),
  status: z.enum(["present", "late", "absent", "excused"]),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format."),
  checkInTime: z.string().optional().or(z.literal("")),
  checkOutTime: z.string().optional().or(z.literal("")),
  reason: z.string().trim().min(3, "Correction reason is required.").max(500),
});

function formatAuthProvisionError(rawMsg?: string): string {
  const msg = rawMsg ?? "";
  if (/invalid api key/i.test(msg)) {
    return "Supabase rejected SUPABASE_SERVICE_ROLE_KEY (Invalid API key). Verify SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL in your server environment.";
  }
  return msg || "Authentication provider request failed.";
}

export async function createUserAccountAction(
  formData: FormData
): Promise<ActionResult<{ userId: string }>> {
  try {
    const session = await assertRole([USER_ROLES.ADMIN]);

    const parsed = createUserSchema.safeParse({
      fullName: formData.get("fullName")?.toString() ?? "",
      email: formData.get("email")?.toString() ?? "",
      password: formData.get("password")?.toString() ?? "",
      role: formData.get("role")?.toString() ?? "",
      phone: formData.get("phone")?.toString() ?? "",
    });

    if (!parsed.success) {
      const msg = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
      return { success: false, error: msg ?? "Invalid account details." };
    }

    const adminSupabase = createAdminClient();
    if (!adminSupabase) {
      return {
        success: false,
        error: "Server account provisioning requires SUPABASE_SERVICE_ROLE_KEY to be configured.",
      };
    }

    const d = parsed.data;
    const normalizedEmail = d.email.toLowerCase();

    const existing = await db.query.users.findFirst({
      where: eq(users.email, normalizedEmail),
      columns: { id: true },
    });
    if (existing) {
      return { success: false, error: "An account with this email already exists." };
    }

    const { data: createdAuth, error: authError } =
      await adminSupabase.auth.admin.createUser({
        email: normalizedEmail,
        password: d.password,
        email_confirm: true,
        user_metadata: {
          full_name: d.fullName,
          role: d.role,
        },
      });

    if (authError || !createdAuth.user) {
      return { success: false, error: formatAuthProvisionError(authError?.message) };
    }

    try {
      const userId = await db.transaction(async (tx) => {
        const [appUser] = await tx
          .insert(users)
          .values({
            supabaseAuthId: createdAuth.user.id,
            email: normalizedEmail,
            fullName: d.fullName,
            role: d.role,
            status: "active",
          })
          .returning({ id: users.id });

        if (!appUser) throw new Error("Failed to insert user.");

        await tx.insert(userProfiles).values({
          userId: appUser.id,
          phone: d.phone || null,
        });

        await tx.insert(notifications).values({
          recipientUserId: appUser.id,
          type: "account_created",
          title: "Account Provisioned",
          message: `Your AegisFace AI ${d.role} account has been created and is ready for sign-in.`,
          linkUrl: `/dashboard/${d.role}`,
          createdByUserId: session.appUser.id,
        });

        await logAudit(tx, {
          actorUserId: session.appUser.id,
          actorRole: session.appUser.role,
          action: "USER_ACCOUNT_CREATED",
          entityType: "user",
          entityId: appUser.id,
          details: { email: normalizedEmail, role: d.role },
        });

        return appUser.id;
      });

      revalidatePath("/accounts");
      return { success: true, data: { userId } };
    } catch (dbErr) {
      await adminSupabase.auth.admin.deleteUser(createdAuth.user.id).catch(() => {});
      console.error("Account creation DB transaction failed:", dbErr);
      return { success: false, error: "Could not save user account." };
    }
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Unexpected error creating user account." };
  }
}

export async function updateUserAccountAction(
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await assertRole([USER_ROLES.ADMIN]);

    const parsed = updateUserSchema.safeParse({
      userId: formData.get("userId")?.toString() ?? "",
      fullName: formData.get("fullName")?.toString() ?? "",
      role: formData.get("role")?.toString() ?? "",
      status: formData.get("status")?.toString() ?? "",
      phone: formData.get("phone")?.toString() ?? "",
    });

    if (!parsed.success) {
      const msg = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
      return { success: false, error: msg ?? "Invalid account update details." };
    }

    const d = parsed.data;
    if (d.userId === session.appUser.id && d.status !== "active") {
      return { success: false, error: "You cannot deactivate your own active admin account." };
    }

    const target = await db.query.users.findFirst({
      where: eq(users.id, d.userId),
    });
    if (!target) {
      return { success: false, error: "User account not found." };
    }

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          fullName: d.fullName,
          role: d.role,
          status: d.status,
          updatedAt: new Date(),
        })
        .where(eq(users.id, d.userId));

      await tx
        .insert(userProfiles)
        .values({
          userId: d.userId,
          phone: d.phone || null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userProfiles.userId,
          set: { phone: d.phone || null, updatedAt: new Date() },
        });

      await logAudit(tx, {
        actorUserId: session.appUser.id,
        actorRole: session.appUser.role,
        action: "USER_ACCOUNT_UPDATED",
        entityType: "user",
        entityId: d.userId,
        details: {
          previousRole: target.role,
          newRole: d.role,
          previousStatus: target.status,
          newStatus: d.status,
        },
      });
    });

    revalidatePath("/accounts");
    revalidatePath("/teachers");
    revalidatePath("/students");
    return { success: true };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Could not update user account." };
  }
}

export async function resetUserPasswordAction(
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await assertRole([USER_ROLES.ADMIN]);

    const parsed = resetPasswordSchema.safeParse({
      userId: formData.get("userId")?.toString() ?? "",
      newPassword: formData.get("newPassword")?.toString() ?? "",
    });

    if (!parsed.success) {
      const msg = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
      return { success: false, error: msg ?? "Invalid password reset input." };
    }

    const adminSupabase = createAdminClient();
    if (!adminSupabase) {
      return {
        success: false,
        error: "Password reset requires SUPABASE_SERVICE_ROLE_KEY to be configured.",
      };
    }

    const target = await db.query.users.findFirst({
      where: eq(users.id, parsed.data.userId),
      columns: { id: true, supabaseAuthId: true, email: true },
    });

    if (!target || !target.supabaseAuthId) {
      return { success: false, error: "Linked authentication account not found." };
    }

    const { error: resetErr } = await adminSupabase.auth.admin.updateUserById(
      target.supabaseAuthId,
      { password: parsed.data.newPassword }
    );

    if (resetErr) {
      return { success: false, error: formatAuthProvisionError(resetErr.message) };
    }

    await logAudit(db, {
      actorUserId: session.appUser.id,
      actorRole: session.appUser.role,
      action: "USER_PASSWORD_RESET_BY_ADMIN",
      entityType: "user",
      entityId: target.id,
      details: { email: target.email },
    });

    return { success: true };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Could not reset user password." };
  }
}

export async function deleteUserAccountAction(
  userId: string
): Promise<ActionResult> {
  try {
    const session = await assertRole([USER_ROLES.ADMIN]);
    if (!z.string().uuid().safeParse(userId).success) {
      return { success: false, error: "Invalid user ID." };
    }
    if (userId === session.appUser.id) {
      return { success: false, error: "You cannot delete your own active admin account." };
    }

    const target = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { id: true, supabaseAuthId: true, email: true, role: true },
    });
    if (!target) {
      return { success: false, error: "User account not found." };
    }

    await db.transaction(async (tx) => {
      await tx.delete(users).where(eq(users.id, userId));
      await logAudit(tx, {
        actorUserId: session.appUser.id,
        actorRole: session.appUser.role,
        action: "USER_ACCOUNT_DELETED",
        entityType: "user",
        entityId: userId,
        details: { email: target.email, role: target.role },
      });
    });

    if (target.supabaseAuthId) {
      const adminSupabase = createAdminClient();
      if (adminSupabase) {
        await adminSupabase.auth.admin.deleteUser(target.supabaseAuthId).catch((err) => {
          console.error("Failed to remove deleted user from Supabase Auth:", err);
        });
      }
    }

    revalidatePath("/accounts");
    revalidatePath("/teachers");
    revalidatePath("/students");
    return { success: true };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Could not delete account (it may have protected historical references; deactivate it instead).",
    };
  }
}

export async function adminUpdateAttendanceRecordAction(
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await assertRole([USER_ROLES.ADMIN]);

    const parsed = adminEditAttendanceSchema.safeParse({
      recordId: formData.get("recordId")?.toString() ?? "",
      status: formData.get("status")?.toString() ?? "",
      attendanceDate: formData.get("attendanceDate")?.toString() ?? "",
      checkInTime: formData.get("checkInTime")?.toString() ?? "",
      checkOutTime: formData.get("checkOutTime")?.toString() ?? "",
      reason: formData.get("reason")?.toString() ?? "",
    });

    if (!parsed.success) {
      const msg = Object.values(parsed.error.flatten().fieldErrors)[0]?.[0];
      return { success: false, error: msg ?? "Invalid attendance edit input." };
    }

    const d = parsed.data;
    const existing = await db.query.attendanceRecords.findFirst({
      where: eq(attendanceRecords.id, d.recordId),
    });
    if (!existing) {
      return { success: false, error: "Attendance record not found." };
    }

    const parseNptTimestamp = (hhmm?: string): Date | null | undefined => {
      if (!hhmm) return undefined;
      if (!/^\d{2}:\d{2}$/.test(hhmm)) return undefined;
      const parsedDate = new Date(`${d.attendanceDate}T${hhmm}:00+05:45`);
      return Number.isNaN(parsedDate.getTime()) ? undefined : parsedDate;
    };

    const nextCheckIn = parseNptTimestamp(d.checkInTime) ?? existing.checkInTime;
    const nextCheckOut = parseNptTimestamp(d.checkOutTime) ?? existing.checkOutTime;
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(attendanceRecords)
        .set({
          status: d.status,
          attendanceDate: d.attendanceDate,
          checkInTime: nextCheckIn,
          checkOutTime: nextCheckOut,
          verificationMethod: "manual_corrected",
          markedByUserId: session.appUser.id,
          remarks: d.reason,
          updatedAt: now,
        })
        .where(eq(attendanceRecords.id, existing.id));

      await tx.insert(attendanceCorrections).values({
        attendanceRecordId: existing.id,
        previousStatus: existing.status,
        newStatus: d.status,
        previousCheckInTime: existing.checkInTime,
        newCheckInTime: nextCheckIn,
        previousCheckOutTime: existing.checkOutTime,
        newCheckOutTime: nextCheckOut,
        reason: d.reason,
        correctedByUserId: session.appUser.id,
      });

      await tx.insert(notifications).values({
        recipientUserId: existing.subjectUserId,
        type: "attendance_corrected",
        title: "Attendance Record Updated by Administrator",
        message: `Your attendance for ${d.attendanceDate} was updated to ${d.status}. Reason: ${d.reason}`,
        linkUrl: "/attendance",
        createdByUserId: session.appUser.id,
      });

      await logAudit(tx, {
        actorUserId: session.appUser.id,
        actorRole: session.appUser.role,
        action: "ADMIN_ATTENDANCE_RECORD_EDITED",
        entityType: "attendance_record",
        entityId: existing.id,
        details: {
          previousStatus: existing.status,
          newStatus: d.status,
          attendanceDate: d.attendanceDate,
          reason: d.reason,
        },
      });
    });

    revalidatePath("/attendance");
    revalidatePath("/reports");
    return { success: true };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Could not update attendance record." };
  }
}


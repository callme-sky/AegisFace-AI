import { Settings } from "lucide-react";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { USER_ROLES } from "@/config/roles";
import { siteConfig } from "@/config/site";
import { env } from "@/config/env";
import { requireRole } from "@/lib/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { CutoffSettingForm, GovernanceSettingsForm } from "@/components/settings/cutoff-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function SettingsPage() {
  await requireRole([USER_ROLES.ADMIN]);

  const settingsRows = await db.select().from(systemSettings);
  const settingMap = new Map(settingsRows.map((s) => [s.key, s.value]));

  const currentCutoff =
    typeof settingMap.get("default_late_cutoff_time") === "string"
      ? (settingMap.get("default_late_cutoff_time") as string)
      : siteConfig.defaultLateCutoff;
  const retentionDays =
    typeof settingMap.get("biometric_retention_days") === "number"
      ? (settingMap.get("biometric_retention_days") as number)
      : env.BIOMETRIC_RETENTION_DAYS;
  const autoFaceAttendance =
    typeof settingMap.get("auto_face_attendance_enabled") === "boolean"
      ? (settingMap.get("auto_face_attendance_enabled") as boolean)
      : env.ENABLE_AUTO_FACE_ATTENDANCE === "true";

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Institution-wide attendance cutoff, timezone, and privacy governance"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard/admin" },
          { label: "Settings" },
        ]}
      />

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings className="size-4" />
              Attendance Cutoff (Nepal Standard Time)
            </CardTitle>
            <CardDescription>
              Check-ins on or before this time are marked Present; after this time are
              marked Late
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CutoffSettingForm currentCutoff={currentCutoff} />
            <div className="space-y-1.5 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800">
              <div className="flex justify-between">
                <span className="text-zinc-500">Institution</span>
                <span className="font-medium">{siteConfig.institution}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Default Timezone</span>
                <span className="font-mono text-xs">{env.APP_TIMEZONE}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account &amp; Biometric Governance</CardTitle>
            <CardDescription>Active security &amp; privacy policies</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-zinc-500">Student Self-Registration</span>
              <span className="font-medium">Disabled (Admin Provisioned)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Biometric Enrollment Policy</span>
              <span className="font-medium">Opt-In with Guardian Consent</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Biometric Retention Period</span>
              <span className="font-medium">{retentionDays} days</span>
            </div>
            <GovernanceSettingsForm
              retentionDays={retentionDays}
              autoFaceAttendance={autoFaceAttendance}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

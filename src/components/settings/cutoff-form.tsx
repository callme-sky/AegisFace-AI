"use client";

import * as React from "react";
import { Loader2, Save } from "lucide-react";
import {
  updateDefaultCutoffSettingAction,
  updateGovernanceSettingsAction,
} from "@/app/actions/attendance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CutoffSettingForm({ currentCutoff }: { currentCutoff: string }) {
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await updateDefaultCutoffSettingAction(new FormData(e.currentTarget));
    setBusy(false);
    if (res.success) {
      setFeedback({
        type: "success",
        text: `Default late cutoff updated to ${res.data?.cutoff} NPT.`,
      });
    } else {
      setFeedback({
        type: "error",
        text: res.error ?? "Failed to update cutoff.",
      });
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {feedback && (
        <p
          role={feedback.type === "error" ? "alert" : "status"}
          className={
            feedback.type === "error"
              ? "text-xs font-medium text-rose-600 dark:text-rose-400"
              : "text-xs font-medium text-emerald-700 dark:text-emerald-400"
          }
        >
          {feedback.text}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Input
          name="defaultLateCutoff"
          type="time"
          defaultValue={currentCutoff}
          required
          className="w-36"
        />
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save Cutoff
        </Button>
      </div>
    </form>
  );
}

export function GovernanceSettingsForm({
  retentionDays,
  autoFaceAttendance,
}: {
  retentionDays: number;
  autoFaceAttendance: boolean;
}) {
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await updateGovernanceSettingsAction(new FormData(e.currentTarget));
    setBusy(false);
    if (res.success && res.data) {
      setFeedback({
        type: "success",
        text: `Governance settings saved (retention ${res.data.retentionDays} days).`,
      });
    } else {
      setFeedback({
        type: "error",
        text: res.error ?? "Failed to save governance settings.",
      });
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      {feedback && (
        <p
          role={feedback.type === "error" ? "alert" : "status"}
          className={
            feedback.type === "error"
              ? "text-xs font-medium text-rose-600 dark:text-rose-400"
              : "text-xs font-medium text-emerald-700 dark:text-emerald-400"
          }
        >
          {feedback.text}
        </p>
      )}
      <div className="space-y-1.5">
        <label htmlFor="biometricRetentionDays" className="text-xs font-medium">
          Biometric Retention Period (days, 30–3650)
        </label>
        <Input
          id="biometricRetentionDays"
          name="biometricRetentionDays"
          type="number"
          min={30}
          max={3650}
          defaultValue={retentionDays}
          required
          className="w-36"
        />
      </div>

      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          name="autoFaceAttendance"
          defaultChecked={autoFaceAttendance}
          className="size-4 rounded border-zinc-300"
        />
        <span>Allow automatic high-confidence face attendance marking</span>
      </label>

      <Button type="submit" size="sm" disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
        Save Governance Settings
      </Button>
    </form>
  );
}

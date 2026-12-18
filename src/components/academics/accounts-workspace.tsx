"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Plus, Trash2, UserCog } from "lucide-react";
import {
  createUserAccountAction,
  deleteUserAccountAction,
  resetUserPasswordAction,
  updateUserAccountAction,
} from "@/app/actions/accounts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface ManagedAccountRow {
  id: string;
  fullName: string;
  email: string;
  role: "admin" | "teacher" | "student";
  status: "active" | "inactive" | "suspended" | "pending_approval";
  phone: string | null;
  createdAt: string;
}

export function AccountsWorkspace({
  accounts,
  currentAdminId,
}: {
  accounts: ManagedAccountRow[];
  currentAdminId: string;
}) {
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [resettingId, setResettingId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setCreating(true);
    setFeedback(null);
    const res = await createUserAccountAction(new FormData(form));
    setCreating(false);
    if (res.success) {
      form.reset();
      setFeedback({ type: "success", text: "User account created and ready for login." });
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.error ?? "Failed to create account." });
    }
  };

  const handleUpdate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const userId = fd.get("userId")?.toString() ?? "";
    setBusyId(userId);
    setFeedback(null);
    const res = await updateUserAccountAction(fd);
    setBusyId(null);
    if (res.success) {
      setEditingId(null);
      setFeedback({ type: "success", text: "Account updated successfully." });
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.error ?? "Failed to update account." });
    }
  };

  const handleResetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const userId = fd.get("userId")?.toString() ?? "";
    setBusyId(userId);
    setFeedback(null);
    const res = await resetUserPasswordAction(fd);
    setBusyId(null);
    if (res.success) {
      setResettingId(null);
      setFeedback({ type: "success", text: "Password reset successfully." });
    } else {
      setFeedback({ type: "error", text: res.error ?? "Failed to reset password." });
    }
  };

  const handleDelete = async (row: ManagedAccountRow) => {
    if (
      !window.confirm(
        `Delete account "${row.fullName}" (${row.email})? This action cannot be undone.`
      )
    ) {
      return;
    }
    setBusyId(row.id);
    setFeedback(null);
    const res = await deleteUserAccountAction(row.id);
    setBusyId(null);
    if (res.success) {
      setFeedback({ type: "success", text: `Account "${row.fullName}" deleted.` });
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.error ?? "Failed to delete account." });
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={
            feedback.type === "error"
              ? "rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
          }
        >
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleCreate} className="grid gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6 dark:border-zinc-800 dark:bg-zinc-950">
        <Input name="fullName" placeholder="Full Name" required />
        <Input name="email" type="email" placeholder="Email Address" required />
        <Input name="password" type="password" minLength={8} placeholder="Password (8+ chars)" required />
        <select
          name="role"
          defaultValue="teacher"
          className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-950"
        >
          <option value="admin">Admin</option>
          <option value="teacher">Teacher</option>
          <option value="student">Student</option>
        </select>
        <Input name="phone" placeholder="Phone (optional)" />
        <Button type="submit" disabled={creating}>
          {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Create Account
        </Button>
      </form>

      <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
        {accounts.map((acc) => (
          <div key={acc.id} className="space-y-3 p-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{acc.fullName}</p>
                  <Badge variant="outline" className="capitalize">
                    {acc.role}
                  </Badge>
                  <Badge variant={acc.status === "active" ? "default" : "outline"} className="capitalize">
                    {acc.status.replace("_", " ")}
                  </Badge>
                </div>
                <p className="text-xs text-zinc-500">
                  {acc.email} {acc.phone ? `· ${acc.phone}` : ""}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEditingId(editingId === acc.id ? null : acc.id)}
                >
                  <UserCog className="size-3.5" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setResettingId(resettingId === acc.id ? null : acc.id)}
                >
                  <KeyRound className="size-3.5" />
                  Reset Password
                </Button>
                {acc.id !== currentAdminId && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === acc.id}
                    onClick={() => handleDelete(acc)}
                  >
                    {busyId === acc.id ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="size-3.5" />
                    )}
                    Delete
                  </Button>
                )}
              </div>
            </div>

            {editingId === acc.id && (
              <form onSubmit={handleUpdate} className="grid gap-2 rounded-lg bg-zinc-50 p-3 sm:grid-cols-5 dark:bg-zinc-900">
                <input type="hidden" name="userId" value={acc.id} />
                <Input name="fullName" defaultValue={acc.fullName} required />
                <select
                  name="role"
                  defaultValue={acc.role}
                  className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <option value="admin">Admin</option>
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                </select>
                <select
                  name="status"
                  defaultValue={acc.status}
                  className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                </select>
                <Input name="phone" defaultValue={acc.phone ?? ""} placeholder="Phone" />
                <Button type="submit" size="sm" disabled={busyId === acc.id}>
                  {busyId === acc.id && <Loader2 className="size-3.5 animate-spin" />}
                  Save Changes
                </Button>
              </form>
            )}

            {resettingId === acc.id && (
              <form onSubmit={handleResetPassword} className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
                <input type="hidden" name="userId" value={acc.id} />
                <Input
                  name="newPassword"
                  type="password"
                  minLength={8}
                  placeholder="New password (min 8 chars)"
                  className="max-w-xs"
                  required
                />
                <Button type="submit" size="sm" disabled={busyId === acc.id}>
                  {busyId === acc.id && <Loader2 className="size-3.5 animate-spin" />}
                  Confirm Reset
                </Button>
              </form>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}


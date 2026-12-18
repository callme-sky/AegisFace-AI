"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Trash2, Upload } from "lucide-react";
import {
  removeAvatarAction,
  updateProfileAction,
  uploadAvatarAction,
} from "@/app/actions/profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ProfileFormProps {
  initialData: {
    userId: string;
    hasAvatar: boolean;
    fullName: string;
    email: string;
    role: string;
    phone: string;
    bio: string;
    address: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
  };
}

export function ProfileForm({ initialData }: ProfileFormProps) {
  const router = useRouter();
  const [isPending, setIsPending] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const [isRemoving, setIsRemoving] = React.useState(false);
  const [hasAvatar, setHasAvatar] = React.useState(initialData.hasAvatar);
  const [avatarVersion, setAvatarVersion] = React.useState(1);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const initials = initialData.fullName
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsPending(true);
    setFeedback(null);
    const res = await updateProfileAction(new FormData(event.currentTarget));
    setIsPending(false);
    if (res.success) {
      setFeedback({ type: "success", text: res.data?.message ?? "Profile updated." });
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.error ?? "Failed to update profile." });
    }
  };

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setIsUploading(true);
    setFeedback(null);
    const fd = new FormData();
    fd.append("avatar", file);
    const res = await uploadAvatarAction(fd);
    setIsUploading(false);
    if (res.success) {
      setHasAvatar(true);
      setAvatarVersion((v) => v + 1);
      setFeedback({ type: "success", text: "Profile photo updated." });
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.error ?? "Failed to upload photo." });
    }
  };

  const handleAvatarRemove = async () => {
    setIsRemoving(true);
    setFeedback(null);
    const res = await removeAvatarAction();
    setIsRemoving(false);
    if (res.success) {
      setHasAvatar(false);
      setFeedback({ type: "success", text: "Profile photo removed." });
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.error ?? "Failed to remove photo." });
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
              : "rounded-lg border border-zinc-300 bg-zinc-100 px-3 py-2 text-sm text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
          }
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        {hasAvatar ? (
          <img
            src={`/api/avatar/${initialData.userId}?v=${avatarVersion}`}
            alt={initialData.fullName}
            className="size-16 rounded-full border border-zinc-200 object-cover dark:border-zinc-800"
          />
        ) : (
          <div className="flex size-16 items-center justify-center rounded-full bg-zinc-900 text-lg font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
            {initials || "U"}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800">
            {isUploading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Upload className="size-3.5" />
            )}
            {hasAvatar ? "Replace Photo" : "Upload Profile Photo"} (JPEG/PNG/WebP, max 2 MB)
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarChange}
              disabled={isUploading || isRemoving}
              className="hidden"
            />
          </label>

          {hasAvatar && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isUploading || isRemoving}
              onClick={handleAvatarRemove}
            >
              {isRemoving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              Remove Photo
            </Button>
          )}
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="fullName" className="text-xs font-medium">
              Full Name
            </label>
            <Input
              id="fullName"
              name="fullName"
              defaultValue={initialData.fullName}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="email" className="text-xs font-medium">
              Email Address (Managed by Administrator)
            </label>
            <Input id="email" value={initialData.email} disabled />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="role" className="text-xs font-medium">
              Account Role (Read-only)
            </label>
            <Input id="role" value={initialData.role} className="capitalize" disabled />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="phone" className="text-xs font-medium">
              Phone Number
            </label>
            <Input id="phone" name="phone" defaultValue={initialData.phone} />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="bio" className="text-xs font-medium">
            Bio
          </label>
          <textarea
            id="bio"
            name="bio"
            rows={3}
            defaultValue={initialData.bio}
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="address" className="text-xs font-medium">
              Address
            </label>
            <Input id="address" name="address" defaultValue={initialData.address} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="emergencyContactName" className="text-xs font-medium">
              Emergency Contact Name
            </label>
            <Input
              id="emergencyContactName"
              name="emergencyContactName"
              defaultValue={initialData.emergencyContactName}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="emergencyContactPhone" className="text-xs font-medium">
              Emergency Contact Phone
            </label>
            <Input
              id="emergencyContactPhone"
              name="emergencyContactPhone"
              defaultValue={initialData.emergencyContactPhone}
            />
          </div>
        </div>

        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save Profile
        </Button>
      </form>
    </div>
  );
}

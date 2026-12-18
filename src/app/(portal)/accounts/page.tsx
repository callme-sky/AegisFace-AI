import { and, asc, desc, eq, ilike, or } from "drizzle-orm";
import { Search } from "lucide-react";
import { db } from "@/db";
import { userProfiles, users } from "@/db/schema";
import { USER_ROLES } from "@/config/roles";
import { requireRole } from "@/lib/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { AccountsWorkspace } from "@/components/academics/accounts-workspace";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; status?: string; sort?: string }>;
}) {
  const { appUser } = await requireRole([USER_ROLES.ADMIN]);
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const roleFilter = params.role?.trim() ?? "";
  const statusFilter = params.status?.trim() ?? "";
  const sort = params.sort?.trim() ?? "name_asc";

  const conditions = [];
  if (q) {
    const cond = or(ilike(users.fullName, `%${q}%`), ilike(users.email, `%${q}%`));
    if (cond) conditions.push(cond);
  }
  if (roleFilter === "admin" || roleFilter === "teacher" || roleFilter === "student") {
    conditions.push(eq(users.role, roleFilter));
  }
  if (
    statusFilter === "active" ||
    statusFilter === "inactive" ||
    statusFilter === "suspended" ||
    statusFilter === "pending_approval"
  ) {
    conditions.push(eq(users.status, statusFilter));
  }

  const orderBy =
    sort === "newest"
      ? desc(users.createdAt)
      : sort === "name_desc"
      ? desc(users.fullName)
      : asc(users.fullName);

  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      role: users.role,
      status: users.status,
      phone: userProfiles.phone,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(orderBy)
    .limit(100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account Management"
        description="Create, edit, activate/deactivate, reset passwords, and manage all user accounts"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard/admin" },
          { label: "Accounts" },
        ]}
      />

      <Card>
        <CardContent className="pt-6">
          <form method="GET" className="flex flex-wrap items-end gap-3">
            <div className="relative min-w-52 flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-zinc-400" />
              <Input name="q" placeholder="Search name or email..." defaultValue={q} className="pl-9" />
            </div>
            <select
              name="role"
              defaultValue={roleFilter}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-950"
            >
              <option value="">All Roles</option>
              <option value="admin">Admin</option>
              <option value="teacher">Teacher</option>
              <option value="student">Student</option>
            </select>
            <select
              name="status"
              defaultValue={statusFilter}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-950"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
            </select>
            <select
              name="sort"
              defaultValue={sort}
              className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-950"
            >
              <option value="name_asc">Name (A–Z)</option>
              <option value="name_desc">Name (Z–A)</option>
              <option value="newest">Newest First</option>
            </select>
            <Button type="submit" size="sm" variant="outline">
              Filter
            </Button>
          </form>
        </CardContent>
      </Card>

      <AccountsWorkspace
        accounts={rows.map((r) => ({
          ...r,
          createdAt: r.createdAt.toISOString(),
        }))}
        currentAdminId={appUser.id}
      />
    </div>
  );
}


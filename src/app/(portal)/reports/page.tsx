import { and, asc, desc, eq, gte, ilike, inArray, lte } from "drizzle-orm";
import { BarChart3 } from "lucide-react";
import { db } from "@/db";
import { attendanceRecords, classes, sections, users } from "@/db/schema";
import { USER_ROLES } from "@/config/roles";
import { getTeacherAssignedSectionIds, requireAuthUser } from "@/lib/auth/session";
import { getSchoolDateISO } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { ReportExportActions } from "@/components/reports/report-export-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const ALLOWED_STATUSES = new Set(["present", "late", "absent", "excused"]);

function resolvePeriodDates(period: string, rawFrom: string, rawTo: string): { fromDate: string; toDate: string } {
  const todayIso = getSchoolDateISO();
  if (period === "daily") {
    return { fromDate: todayIso, toDate: todayIso };
  }
  if (period === "weekly") {
    const d = new Date(`${todayIso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 6);
    return { fromDate: d.toISOString().slice(0, 10), toDate: todayIso };
  }
  if (period === "monthly") {
    return { fromDate: `${todayIso.slice(0, 7)}-01`, toDate: todayIso };
  }
  return { fromDate: rawFrom, toDate: rawTo };
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    from?: string;
    to?: string;
    classId?: string;
    status?: string;
    q?: string;
  }>;
}) {
  const { appUser } = await requireAuthUser();
  const params = await searchParams;
  const period = params.period?.trim() ?? "custom";
  const { fromDate, toDate } = resolvePeriodDates(
    period,
    params.from?.trim() ?? "",
    params.to?.trim() ?? ""
  );
  const classId = params.classId?.trim() ?? "";
  const statusFilter = params.status?.trim() ?? "";
  const studentQuery = params.q?.trim() ?? "";

  const conditions = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
    conditions.push(gte(attendanceRecords.attendanceDate, fromDate));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    conditions.push(lte(attendanceRecords.attendanceDate, toDate));
  }
  if (/^[0-9a-fA-F-]{36}$/.test(classId)) {
    conditions.push(eq(attendanceRecords.classId, classId));
  }
  if (ALLOWED_STATUSES.has(statusFilter)) {
    conditions.push(
      eq(
        attendanceRecords.status,
        statusFilter as "present" | "late" | "absent" | "excused"
      )
    );
  }
  if (studentQuery) {
    conditions.push(ilike(users.fullName, `%${studentQuery}%`));
  }

  const classOptions =
    appUser.role === USER_ROLES.ADMIN || appUser.role === USER_ROLES.TEACHER
      ? await db
        .select({ id: classes.id, name: classes.name })
        .from(classes)
        .where(eq(classes.isActive, true))
        .orderBy(asc(classes.numericLevel))
      : [];

  let hasScope = true;
  if (appUser.role === USER_ROLES.STUDENT) {
    conditions.push(eq(attendanceRecords.subjectUserId, appUser.id));
  } else if (appUser.role === USER_ROLES.TEACHER) {
    const assigned = await getTeacherAssignedSectionIds(appUser.id);
    if (assigned.length === 0) {
      hasScope = false;
    } else {
      conditions.push(eq(attendanceRecords.subjectType, "student"));
      conditions.push(inArray(attendanceRecords.sectionId, assigned));
    }
  }

  const rows = hasScope
    ? await db
      .select({
        id: attendanceRecords.id,
        date: attendanceRecords.attendanceDate,
        status: attendanceRecords.status,
        fullName: users.fullName,
        className: classes.name,
        sectionName: sections.name,
      })
      .from(attendanceRecords)
      .innerJoin(users, eq(attendanceRecords.subjectUserId, users.id))
      .leftJoin(classes, eq(attendanceRecords.classId, classes.id))
      .leftJoin(sections, eq(attendanceRecords.sectionId, sections.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(attendanceRecords.attendanceDate))
      .limit(1000)
    : [];

  const total = rows.length;
  const present = rows.filter((r) => r.status === "present").length;
  const late = rows.filter((r) => r.status === "late").length;
  const absent = rows.filter((r) => r.status === "absent").length;
  const excused = rows.filter((r) => r.status === "excused").length;
  const rate =
    total > 0 ? Math.round(((present + late + excused) / total) * 100) : null;

  // Class-wise breakdown
  const byClass = new Map<
    string,
    { present: number; late: number; absent: number; excused: number; total: number }
  >();
  for (const r of rows) {
    const key = r.className
      ? `${r.className}${r.sectionName ? ` - ${r.sectionName}` : ""}`
      : "General";
    const entry = byClass.get(key) ?? {
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      total: 0,
    };
    entry[r.status] += 1;
    entry.total += 1;
    byClass.set(key, entry);
  }

  const breakdown = [
    { label: "Present", count: present },
    { label: "Late", count: late },
    { label: "Absent", count: absent },
    { label: "Excused", count: excused },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Role-scoped attendance summaries, visual distributions, and formula-safe CSV/PDF exports"
        breadcrumbs={[
          { label: "Dashboard", href: `/dashboard/${appUser.role}` },
          { label: "Reports" },
        ]}
        actions={
          <ReportExportActions
            fromDate={fromDate}
            toDate={toDate}
            classId={classId}
            status={statusFilter}
            studentQuery={studentQuery}
          />
        }
      />

      <Card className="print:hidden">
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-wrap gap-2">
            <a href="/reports?period=daily">
              <Button size="sm" variant={period === "daily" ? "default" : "outline"} type="button">
                Daily
              </Button>
            </a>
            <a href="/reports?period=weekly">
              <Button size="sm" variant={period === "weekly" ? "default" : "outline"} type="button">
                Weekly
              </Button>
            </a>
            <a href="/reports?period=monthly">
              <Button size="sm" variant={period === "monthly" ? "default" : "outline"} type="button">
                Monthly
              </Button>
            </a>
          </div>
          <form method="GET" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="period" value="custom" />
            <div className="space-y-1">
              <label htmlFor="from" className="text-xs font-medium">
                From Date
              </label>
              <Input id="from" name="from" type="date" defaultValue={fromDate} />
            </div>
            <div className="space-y-1">
              <label htmlFor="to" className="text-xs font-medium">
                To Date
              </label>
              <Input id="to" name="to" type="date" defaultValue={toDate} />
            </div>
            {classOptions.length > 0 && (
              <div className="space-y-1">
                <label htmlFor="classId" className="text-xs font-medium">
                  Class
                </label>
                <select
                  id="classId"
                  name="classId"
                  defaultValue={classId}
                  className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <option value="">All Classes</option>
                  {classOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <label htmlFor="status" className="text-xs font-medium">
                Status
              </label>
              <select
                id="status"
                name="status"
                defaultValue={statusFilter}
                className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-950"
              >
                <option value="">All Statuses</option>
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="absent">Absent</option>
                <option value="excused">Excused</option>
              </select>
            </div>
            {appUser.role !== USER_ROLES.STUDENT && (
              <div className="space-y-1">
                <label htmlFor="q" className="text-xs font-medium">
                  Student Name
                </label>
                <Input
                  id="q"
                  name="q"
                  placeholder="Search student..."
                  defaultValue={studentQuery}
                />
              </div>
            )}
            <Button type="submit" size="sm">
              Apply Filter
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Records</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Attendance Rate</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{rate !== null ? `${rate}%` : "—"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Present</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{present}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Late</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{late}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Absent / Excused</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">
              {absent} / {excused}
            </p>
          </CardContent>
        </Card>
      </div>

      {total === 0 ? (
        <EmptyState
          icon={<BarChart3 className="size-5" />}
          title="No attendance records match this filter"
          description="Record attendance or adjust your date range to generate analytics and exportable reports."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Status Distribution</CardTitle>
              <CardDescription>Visual breakdown across filtered records</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {breakdown.map((b) => {
                const pct = total > 0 ? Math.round((b.count / total) * 100) : 0;
                return (
                  <div key={b.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{b.label}</span>
                      <span className="text-zinc-500">
                        {b.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Class / Section Summary</CardTitle>
              <CardDescription>Scoped attendance percentages</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Group</th>
                      <th className="py-2 pr-3 font-medium">P / L / A / E</th>
                      <th className="py-2 text-right font-medium">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {Array.from(byClass.entries()).map(([group, stats]) => {
                      const pct = Math.round(
                        ((stats.present + stats.late + stats.excused) / stats.total) * 100
                      );
                      return (
                        <tr key={group}>
                          <td className="py-2.5 pr-3 font-medium">{group}</td>
                          <td className="py-2.5 pr-3 text-xs text-zinc-500">
                            {stats.present} / {stats.late} / {stats.absent} /{" "}
                            {stats.excused}
                          </td>
                          <td className="py-2.5 text-right">
                            <Badge variant="outline">{pct}%</Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

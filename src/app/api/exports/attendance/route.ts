import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, ilike, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { attendanceRecords, classes, sections, users } from "@/db/schema";
import { USER_ROLES } from "@/config/roles";
import { getAppUser, getTeacherAssignedSectionIds } from "@/lib/auth/session";
import { formatSchoolTime, getSchoolDateISO, sanitizeCsvCell } from "@/lib/utils";
import { checkRateLimit } from "@/lib/security/rate-limit";

const CSV_HEADER = [
  "Date",
  "AttendanceCode",
  "FullName",
  "SubjectType",
  "Class",
  "Section",
  "Status",
  "CheckIn_NPT",
  "CheckOut_NPT",
  "Method",
  "Remarks",
].join(",");

const ALLOWED_STATUSES = new Set(["present", "late", "absent", "excused"]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildExcelResponse(
  rows: Array<{
    date: string;
    code: string;
    fullName: string;
    subjectType: string;
    className: string | null;
    sectionName: string | null;
    status: string;
    checkInTime: Date | null;
    checkOutTime: Date | null;
    method: string;
    remarks: string | null;
  }>
): NextResponse {
  const headers = [
    "Date",
    "AttendanceCode",
    "FullName",
    "SubjectType",
    "Class",
    "Section",
    "Status",
    "CheckIn_NPT",
    "CheckOut_NPT",
    "Method",
    "Remarks",
  ];
  const th = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
  const trs = rows
    .map((r) => {
      const cells = [
        r.date,
        r.code,
        r.fullName,
        r.subjectType,
        r.className ?? "",
        r.sectionName ?? "",
        r.status,
        formatSchoolTime(r.checkInTime),
        formatSchoolTime(r.checkOutTime),
        r.method,
        r.remarks ?? "",
      ].map((c) => `<td>${escapeHtml(sanitizeCsvCell(c))}</td>`);
      return `<tr>${cells.join("")}</tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /></head><body><table border="1"><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.ms-excel; charset=utf-8",
      "Content-Disposition": `attachment; filename="aegisface-attendance-${getSchoolDateISO()}.xls"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
function buildCsvResponse(csvBody: string): NextResponse {
  // Prefix UTF-8 BOM for clean Nepali/Unicode rendering in spreadsheet apps
  return new NextResponse(`\uFEFF${csvBody}`, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="aegisface-attendance-${getSchoolDateISO()}.csv"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * RBAC-protected, formula-injection-safe CSV attendance report export.
 */
export async function GET(request: NextRequest) {
  const session = await getAppUser();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rl = checkRateLimit(`export:csv:${session.appUser.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many export requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { searchParams } = request.nextUrl;
  const fromDate = searchParams.get("from")?.trim() || "";
  const toDate = searchParams.get("to")?.trim() || "";
  const statusFilter = searchParams.get("status")?.trim() || "";
  const classId = searchParams.get("classId")?.trim() || "";
  const studentQuery = searchParams.get("q")?.trim() || "";
  const format = searchParams.get("format")?.trim() || "csv";

  const conditions = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
    conditions.push(gte(attendanceRecords.attendanceDate, fromDate));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    conditions.push(lte(attendanceRecords.attendanceDate, toDate));
  }
  if (ALLOWED_STATUSES.has(statusFilter)) {
    conditions.push(
      eq(
        attendanceRecords.status,
        statusFilter as "present" | "late" | "absent" | "excused"
      )
    );
  }
  if (/^[0-9a-fA-F-]{36}$/.test(classId)) {
    conditions.push(eq(attendanceRecords.classId, classId));
  }
  if (studentQuery) {
    conditions.push(ilike(users.fullName, `%${studentQuery}%`));
  }

  if (session.appUser.role === USER_ROLES.STUDENT) {
    conditions.push(eq(attendanceRecords.subjectUserId, session.appUser.id));
  } else if (session.appUser.role === USER_ROLES.TEACHER) {
    const assignedIds = await getTeacherAssignedSectionIds(session.appUser.id);
    if (assignedIds.length === 0) {
      return buildCsvResponse(`${CSV_HEADER}\n`);
    }
    conditions.push(eq(attendanceRecords.subjectType, "student"));
    conditions.push(inArray(attendanceRecords.sectionId, assignedIds));
  }

  const rows = await db
    .select({
      date: attendanceRecords.attendanceDate,
      code: attendanceRecords.attendanceCode,
      fullName: users.fullName,
      subjectType: attendanceRecords.subjectType,
      className: classes.name,
      sectionName: sections.name,
      status: attendanceRecords.status,
      checkInTime: attendanceRecords.checkInTime,
      checkOutTime: attendanceRecords.checkOutTime,
      method: attendanceRecords.verificationMethod,
      remarks: attendanceRecords.remarks,
    })
    .from(attendanceRecords)
    .innerJoin(users, eq(attendanceRecords.subjectUserId, users.id))
    .leftJoin(classes, eq(attendanceRecords.classId, classes.id))
    .leftJoin(sections, eq(attendanceRecords.sectionId, sections.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(attendanceRecords.attendanceDate))
    .limit(5000);

  if (format === "excel") {
    return buildExcelResponse(rows);
  }

  const lines = rows.map((r) =>
    [
      sanitizeCsvCell(r.date),
      sanitizeCsvCell(r.code),
      sanitizeCsvCell(r.fullName),
      sanitizeCsvCell(r.subjectType),
      sanitizeCsvCell(r.className ?? ""),
      sanitizeCsvCell(r.sectionName ?? ""),
      sanitizeCsvCell(r.status),
      sanitizeCsvCell(formatSchoolTime(r.checkInTime)),
      sanitizeCsvCell(formatSchoolTime(r.checkOutTime)),
      sanitizeCsvCell(r.method),
      sanitizeCsvCell(r.remarks ?? ""),
    ].join(",")
  );

  const csv = [CSV_HEADER, ...lines].join("\n") + "\n";
  return buildCsvResponse(csv);
}

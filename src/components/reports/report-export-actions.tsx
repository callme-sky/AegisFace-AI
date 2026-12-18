"use client";

import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ReportExportActions({
  fromDate,
  toDate,
  classId,
  status,
  studentQuery,
}: {
  fromDate: string;
  toDate: string;
  classId?: string;
  status?: string;
  studentQuery?: string;
}) {
  const qs = new URLSearchParams();
  if (fromDate) qs.set("from", fromDate);
  if (toDate) qs.set("to", toDate);
  if (classId) qs.set("classId", classId);
  if (status) qs.set("status", status);
  if (studentQuery) qs.set("q", studentQuery);

  const csvHref = `/api/exports/attendance${qs.toString() ? `?${qs.toString()}` : ""}`;
  const excelQs = new URLSearchParams(qs);
  excelQs.set("format", "excel");
  const excelHref = `/api/exports/attendance?${excelQs.toString()}`;

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <a href={csvHref}>
        <Button size="sm" variant="outline">
          <Download className="size-4" />
          Export CSV
        </Button>
      </a>
      <a href={excelHref}>
        <Button size="sm" variant="outline">
          <FileSpreadsheet className="size-4" />
          Export Excel
        </Button>
      </a>
      <Button size="sm" variant="outline" onClick={() => window.print()}>
        <Printer className="size-4" />
        Print / Save PDF
      </Button>
    </div>
  );
}

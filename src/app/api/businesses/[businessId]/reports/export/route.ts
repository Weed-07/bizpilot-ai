import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isAuthConfigError } from "@/lib/auth";
import { getBusinessAccess, getCurrentUser } from "@/lib/auth/guards";
import { pdfResponse, type PdfLine } from "@/lib/pdf/simple-pdf";
import { getReportData } from "@/lib/reports/queries";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

const dateOrEmpty = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date.")
  .optional()
  .or(z.literal(""));

const querySchema = z.object({
  type: z
    .enum(["sales", "revenue", "expenses", "profit", "inventory", "customers", "outstanding"])
    .optional(),
  period: z.enum(["daily", "weekly", "monthly", "annual", "custom"]).optional(),
  from: dateOrEmpty,
  to: dateOrEmpty,
  format: z.enum(["csv", "pdf"]).optional().default("csv"),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  if (!UUID_REGEX.test(businessId)) {
    return new NextResponse("Invalid business", { status: 400 });
  }
  const rawQuery = Object.fromEntries(request.nextUrl.searchParams.entries());
  const parsed = querySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return new NextResponse("Invalid report filters", { status: 400 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return new NextResponse("Unauthorized", { status: 401 });
    const access = await getBusinessAccess(user.id, businessId);
    if (!access) return new NextResponse("Not found", { status: 404 });

    const input = parsed.data;
    const result = await getReportData(user.id, access, {
      type: input.type,
      period: input.period,
      from: input.from || undefined,
      to: input.to || undefined,
    });
    if (!result.available) {
      return new NextResponse(result.message ?? "Forbidden", { status: 403 });
    }

    const baseName = `report-${result.type}-${result.range.startDate}-to-${result.range.endDate}`;

    if (input.format === "pdf") {
      const lines: PdfLine[] = [];
      lines.push({ text: access.business.name, bold: true, size: 16, spacing: 22 });
      lines.push({ text: result.title, bold: true, size: 14, spacing: 20 });
      lines.push({ text: result.description, size: 9 });
      lines.push({ text: `${result.range.label} · Currency ${result.currency}`, size: 9, spacing: 18 });
      for (const card of result.cards) {
        lines.push({
          text: `${card.label}: ${card.value}${card.hint ? ` (${card.hint})` : ""}`,
          size: 10,
        });
      }
      for (const table of result.tables) {
        lines.push({ text: "", spacing: 8 });
        lines.push({ text: table.title, bold: true, size: 11, spacing: 18 });
        if (table.description) lines.push({ text: table.description, size: 8.5 });
        lines.push({
          text: table.columns
            .map((column, index) => (table.align?.[index] === "right" ? `${column} [right]` : column))
            .join(" | "),
          bold: true,
          size: 8.5,
        });
        for (const row of table.rows) {
          lines.push({ text: row.join(" | "), size: 8.5, spacing: 12 });
        }
      }
      return pdfResponse(`${baseName}.pdf`, lines);
    }

    const csvLines: string[] = [];
    csvLines.push([`${access.business.name} — ${result.title}`].map(csvCell).join(","));
    csvLines.push([result.range.label, `Currency ${result.currency}`].map(csvCell).join(","));
    csvLines.push("");
    csvLines.push(["Metric", "Value", "Note"].map(csvCell).join(","));
    for (const card of result.cards) {
      csvLines.push([card.label, card.value, card.hint ?? ""].map(csvCell).join(","));
    }
    for (const table of result.tables) {
      csvLines.push("");
      csvLines.push([table.title].map(csvCell).join(","));
      if (table.description) csvLines.push([table.description].map(csvCell).join(","));
      csvLines.push(table.columns.map(csvCell).join(","));
      if (table.rows.length === 0) {
        csvLines.push(["No rows"].map(csvCell).join(","));
      } else {
        for (const row of table.rows) {
          csvLines.push(row.map(csvCell).join(","));
        }
      }
    }
    const csv = `\uFEFF${csvLines.join("\r\n")}\r\n`;
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return new NextResponse("Authentication is not configured", { status: 503 });
    }
    console.error("[bizpilot:reports-export] failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return new NextResponse("Could not export report", { status: 500 });
  }
}

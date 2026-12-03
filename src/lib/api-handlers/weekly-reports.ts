import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { VERIFY } from "@/lib/api-handlers/auth";
import { isInstaller } from "@/lib/access";
import { weeklyReportRangeError, type WeeklyReportDraft } from "@/lib/weekly-report";
import type { UserInfo } from "@/types";

const response = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

type StaffAccess = { user: UserInfo; error?: never } | { user?: never; error: Response };
async function staff(request: Request): Promise<StaffAccess> {
  const session = await VERIFY(request);
  if (!session.ok) return { error: session };
  const { user } = await session.json() as { user: UserInfo };
  if (isInstaller(user)) return { error: response({ success: false, message: "직원만 주간 보고서를 관리할 수 있습니다." }, 403) };
  return { user };
}

let schema: Promise<void> | undefined;
async function ensureSchema() {
  if (!db) throw new Error("주간 보고서 저장 서버에 연결할 수 없습니다.");
  if (!schema) schema = (async () => {
    await db!.execute(`CREATE TABLE IF NOT EXISTS bo_weekly_reports (
      id TEXT PRIMARY KEY,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      title TEXT NOT NULL,
      report_content TEXT NOT NULL,
      processing_result TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1
    )`);
    await db!.execute("CREATE INDEX IF NOT EXISTS bo_weekly_reports_range ON bo_weekly_reports(start_date DESC,end_date DESC,updated_at DESC)");
  })().catch(error => { schema = undefined; throw error; });
  await schema;
}

function reportFromRow(row: Record<string, unknown>) {
  return {
    id: String(row.id), startDate: String(row.start_date), endDate: String(row.end_date), title: String(row.title),
    reportContent: String(row.report_content || ""), processingResult: String(row.processing_result || ""),
    createdBy: String(row.created_by || ""), createdAt: String(row.created_at), updatedAt: String(row.updated_at), revision: Number(row.revision || 1),
  };
}

function validateDraft(input: unknown, updating: boolean): { value?: WeeklyReportDraft; error?: string } {
  if (!input || typeof input !== "object") return { error: "보고서 내용을 확인해 주세요." };
  const raw = input as Record<string, unknown>;
  const startDate = typeof raw.startDate === "string" ? raw.startDate : "";
  const endDate = typeof raw.endDate === "string" ? raw.endDate : "";
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const reportContent = typeof raw.reportContent === "string" ? raw.reportContent.trim() : "";
  const processingResult = typeof raw.processingResult === "string" ? raw.processingResult.trim() : "";
  const rangeError = weeklyReportRangeError(startDate, endDate);
  if (rangeError) return { error: rangeError };
  if (!title || title.length > 160) return { error: "보고서 제목은 1~160자까지 입력해 주세요." };
  if (reportContent.length > 20_000 || processingResult.length > 20_000) return { error: "각 보고 항목은 20,000자 이하로 입력해 주세요." };
  if (updating && (typeof raw.id !== "string" || !raw.id || !Number.isSafeInteger(raw.revision) || Number(raw.revision) < 1)) return { error: "수정할 보고서 정보를 확인해 주세요." };
  return { value: { id: typeof raw.id === "string" ? raw.id : undefined, startDate, endDate, title, reportContent, processingResult, revision: typeof raw.revision === "number" ? raw.revision : undefined } };
}

export async function GET(request: Request) {
  const access = await staff(request);
  if ("error" in access) return access.error;
  try {
    await ensureSchema();
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      const result = await db!.execute({ sql: "SELECT * FROM bo_weekly_reports WHERE id=?", args: [id] });
      if (!result.rows[0]) return response({ success: false, message: "주간 보고서를 찾을 수 없습니다." }, 404);
      return response({ success: true, data: reportFromRow(result.rows[0] as Record<string, unknown>) });
    }
    const result = await db!.execute("SELECT * FROM bo_weekly_reports ORDER BY start_date DESC,end_date DESC,updated_at DESC LIMIT 500");
    return response({ success: true, data: result.rows.map(row => reportFromRow(row as Record<string, unknown>)) });
  } catch { return response({ success: false, message: "주간 보고서를 불러오지 못했습니다. 다시 시도해 주세요." }, 503); }
}

export async function POST(request: Request) {
  const access = await staff(request);
  if ("error" in access) return access.error;
  let draft: WeeklyReportDraft;
  try {
    const raw = await request.text();
    if (raw.length > 50_000) return response({ success: false, message: "보고서가 너무 큽니다." }, 413);
    const checked = validateDraft(JSON.parse(raw), false);
    if (!checked.value) return response({ success: false, message: checked.error }, 400);
    draft = checked.value;
  } catch { return response({ success: false, message: "보고서 내용을 확인해 주세요." }, 400); }
  try {
    await ensureSchema();
    const id = randomUUID(), now = new Date().toISOString(), createdBy = access.user.name || "직원";
    await db!.execute({ sql: "INSERT INTO bo_weekly_reports(id,start_date,end_date,title,report_content,processing_result,created_by,created_at,updated_at,revision) VALUES(?,?,?,?,?,?,?,?,?,1)", args: [id, draft.startDate, draft.endDate, draft.title, draft.reportContent, draft.processingResult, createdBy, now, now] });
    const saved = await db!.execute({ sql: "SELECT * FROM bo_weekly_reports WHERE id=?", args: [id] });
    return response({ success: true, data: reportFromRow(saved.rows[0] as Record<string, unknown>) }, 201);
  } catch { return response({ success: false, message: "보고서를 저장하지 못했습니다. 입력 내용은 유지됩니다." }, 503); }
}

export async function PUT(request: Request) {
  const access = await staff(request);
  if ("error" in access) return access.error;
  let draft: WeeklyReportDraft;
  try {
    const raw = await request.text();
    if (raw.length > 50_000) return response({ success: false, message: "보고서가 너무 큽니다." }, 413);
    const checked = validateDraft(JSON.parse(raw), true);
    if (!checked.value) return response({ success: false, message: checked.error }, 400);
    draft = checked.value;
  } catch { return response({ success: false, message: "보고서 내용을 확인해 주세요." }, 400); }
  try {
    await ensureSchema();
    const now = new Date().toISOString();
    const result = await db!.execute({ sql: "UPDATE bo_weekly_reports SET start_date=?,end_date=?,title=?,report_content=?,processing_result=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=?", args: [draft.startDate, draft.endDate, draft.title, draft.reportContent, draft.processingResult, now, draft.id!, draft.revision!] });
    if (!result.rowsAffected) return response({ success: false, message: "보고서가 다른 사람에 의해 수정되었거나 삭제되었습니다. 목록을 새로고침해 주세요." }, 409);
    const saved = await db!.execute({ sql: "SELECT * FROM bo_weekly_reports WHERE id=?", args: [draft.id!] });
    return response({ success: true, data: reportFromRow(saved.rows[0] as Record<string, unknown>) });
  } catch { return response({ success: false, message: "보고서를 저장하지 못했습니다. 입력 내용은 유지됩니다." }, 503); }
}

export async function DELETE(request: Request) {
  const access = await staff(request);
  if ("error" in access) return access.error;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return response({ success: false, message: "삭제할 보고서 정보를 확인해 주세요." }, 400); }
  if (typeof body.id !== "string" || !body.id || !Number.isSafeInteger(body.revision) || Number(body.revision) < 1) return response({ success: false, message: "삭제할 보고서 정보를 확인해 주세요." }, 400);
  try {
    await ensureSchema();
    const result = await db!.execute({ sql: "DELETE FROM bo_weekly_reports WHERE id=? AND revision=?", args: [body.id, body.revision as number] });
    if (!result.rowsAffected) return response({ success: false, message: "보고서가 다른 사람에 의해 수정되었거나 이미 삭제되었습니다. 목록을 새로고침해 주세요." }, 409);
    return response({ success: true, data: { id: body.id } });
  } catch { return response({ success: false, message: "보고서를 삭제하지 못했습니다. 다시 시도해 주세요." }, 503); }
}

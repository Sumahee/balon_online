import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { VERIFY } from "@/lib/api-handlers/auth";
import { isInstaller } from "@/lib/access";
import { isWeeklyReportDate, type WeeklyIssueDraft } from "@/lib/weekly-report";
import type { UserInfo } from "@/types";

const response = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
type StaffAccess = { user: UserInfo; error?: never } | { user?: never; error: Response };

async function staff(request: Request): Promise<StaffAccess> {
  const session = await VERIFY(request);
  if (!session.ok) return { error: session };
  const { user } = await session.json() as { user: UserInfo };
  if (isInstaller(user)) return { error: response({ success: false, message: "직원만 보고 사항을 관리할 수 있습니다." }, 403) };
  return { user };
}

let schema: Promise<void> | undefined;
async function ensureSchema() {
  if (!db) throw new Error("보고 사항 저장 서버에 연결할 수 없습니다.");
  if (!schema) schema = (async () => {
    await db!.execute(`CREATE TABLE IF NOT EXISTS bo_weekly_report_issues (
      id TEXT PRIMARY KEY,
      issue_date TEXT NOT NULL,
      title TEXT NOT NULL,
      issue_content TEXT NOT NULL,
      processing_result TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1
    )`);
    await db!.execute("CREATE INDEX IF NOT EXISTS bo_weekly_report_issues_date ON bo_weekly_report_issues(issue_date DESC,updated_at DESC)");
  })().catch(error => { schema = undefined; throw error; });
  await schema;
}

function issueFromRow(row: Record<string, unknown>) {
  return {
    id: String(row.id), issueDate: String(row.issue_date), title: String(row.title),
    issueContent: String(row.issue_content || ""), processingResult: String(row.processing_result || ""),
    createdBy: String(row.created_by || ""), createdAt: String(row.created_at), updatedAt: String(row.updated_at), revision: Number(row.revision || 1),
  };
}

function validateDraft(input: unknown, updating: boolean): { value?: WeeklyIssueDraft; error?: string } {
  if (!input || typeof input !== "object") return { error: "보고 내용을 확인해 주세요." };
  const raw = input as Record<string, unknown>;
  const issueDate = typeof raw.issueDate === "string" ? raw.issueDate : "";
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const issueContent = typeof raw.issueContent === "string" ? raw.issueContent.trim() : "";
  const processingResult = typeof raw.processingResult === "string" ? raw.processingResult.trim() : "";
  if (!isWeeklyReportDate(issueDate)) return { error: "작성일을 올바르게 입력해 주세요." };
  if (!title || title.length > 160) return { error: "제목은 1~160자까지 입력해 주세요." };
  if (!issueContent || issueContent.length > 20_000 || processingResult.length > 20_000) return { error: "보고 내용은 필수이며 각 항목은 20,000자 이하로 입력해 주세요." };
  if (updating && (typeof raw.id !== "string" || !raw.id || !Number.isSafeInteger(raw.revision) || Number(raw.revision) < 1)) return { error: "수정할 보고 사항 정보를 확인해 주세요." };
  return { value: { id: typeof raw.id === "string" ? raw.id : undefined, issueDate, title, issueContent, processingResult, revision: typeof raw.revision === "number" ? raw.revision : undefined } };
}

export async function GET(request: Request) {
  const access = await staff(request);
  if ("error" in access) return access.error;
  try {
    await ensureSchema();
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      const result = await db!.execute({ sql: "SELECT * FROM bo_weekly_report_issues WHERE id=?", args: [id] });
      if (!result.rows[0]) return response({ success: false, message: "보고 사항을 찾을 수 없습니다." }, 404);
      return response({ success: true, data: issueFromRow(result.rows[0] as Record<string, unknown>) });
    }
    const result = await db!.execute("SELECT * FROM bo_weekly_report_issues ORDER BY issue_date DESC,updated_at DESC LIMIT 1000");
    return response({ success: true, data: result.rows.map(row => issueFromRow(row as Record<string, unknown>)) });
  } catch { return response({ success: false, message: "보고 사항을 불러오지 못했습니다. 다시 시도해 주세요." }, 503); }
}

export async function POST(request: Request) {
  const access = await staff(request);
  if ("error" in access) return access.error;
  let draft: WeeklyIssueDraft;
  try {
    const raw = await request.text();
    if (raw.length > 50_000) return response({ success: false, message: "보고 내용이 너무 큽니다." }, 413);
    const checked = validateDraft(JSON.parse(raw), false);
    if (!checked.value) return response({ success: false, message: checked.error }, 400);
    draft = checked.value;
  } catch { return response({ success: false, message: "보고 내용을 확인해 주세요." }, 400); }
  try {
    await ensureSchema();
    const id = randomUUID(), now = new Date().toISOString(), createdBy = access.user.name || "직원";
    await db!.execute({ sql: "INSERT INTO bo_weekly_report_issues(id,issue_date,title,issue_content,processing_result,created_by,created_at,updated_at,revision) VALUES(?,?,?,?,?,?,?,?,1)", args: [id, draft.issueDate, draft.title, draft.issueContent, draft.processingResult, createdBy, now, now] });
    const saved = await db!.execute({ sql: "SELECT * FROM bo_weekly_report_issues WHERE id=?", args: [id] });
    return response({ success: true, data: issueFromRow(saved.rows[0] as Record<string, unknown>) }, 201);
  } catch { return response({ success: false, message: "보고 사항을 저장하지 못했습니다. 입력 내용은 유지됩니다." }, 503); }
}

export async function PUT(request: Request) {
  const access = await staff(request);
  if ("error" in access) return access.error;
  let draft: WeeklyIssueDraft;
  try {
    const raw = await request.text();
    if (raw.length > 50_000) return response({ success: false, message: "보고 내용이 너무 큽니다." }, 413);
    const checked = validateDraft(JSON.parse(raw), true);
    if (!checked.value) return response({ success: false, message: checked.error }, 400);
    draft = checked.value;
  } catch { return response({ success: false, message: "보고 내용을 확인해 주세요." }, 400); }
  try {
    await ensureSchema();
    const now = new Date().toISOString();
    const result = await db!.execute({ sql: "UPDATE bo_weekly_report_issues SET issue_date=?,title=?,issue_content=?,processing_result=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=?", args: [draft.issueDate, draft.title, draft.issueContent, draft.processingResult, now, draft.id!, draft.revision!] });
    if (!result.rowsAffected) return response({ success: false, message: "보고 사항이 다른 사람에 의해 수정되었거나 삭제되었습니다. 목록을 새로고침해 주세요." }, 409);
    const saved = await db!.execute({ sql: "SELECT * FROM bo_weekly_report_issues WHERE id=?", args: [draft.id!] });
    return response({ success: true, data: issueFromRow(saved.rows[0] as Record<string, unknown>) });
  } catch { return response({ success: false, message: "보고 사항을 저장하지 못했습니다. 입력 내용은 유지됩니다." }, 503); }
}

export async function DELETE(request: Request) {
  const access = await staff(request);
  if ("error" in access) return access.error;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return response({ success: false, message: "삭제할 보고 사항 정보를 확인해 주세요." }, 400); }
  if (typeof body.id !== "string" || !body.id || !Number.isSafeInteger(body.revision) || Number(body.revision) < 1) return response({ success: false, message: "삭제할 보고 사항 정보를 확인해 주세요." }, 400);
  try {
    await ensureSchema();
    const result = await db!.execute({ sql: "DELETE FROM bo_weekly_report_issues WHERE id=? AND revision=?", args: [body.id, body.revision as number] });
    if (!result.rowsAffected) return response({ success: false, message: "보고 사항이 다른 사람에 의해 수정되었거나 이미 삭제되었습니다. 목록을 새로고침해 주세요." }, 409);
    return response({ success: true, data: { id: body.id } });
  } catch { return response({ success: false, message: "보고 사항을 삭제하지 못했습니다. 다시 시도해 주세요." }, 503); }
}

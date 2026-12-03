"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardCheck, FilePlus2, LoaderCircle, Printer, RefreshCw, Save, Search, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { requestApi } from "@/lib/api-client";
import { defaultAsReportRange, asReceivedDate } from "@/lib/as-report";
import { getToday } from "@/lib/date";
import { weeklyReportAsItems, weeklyReportIssues, weeklyReportRangeError, type WeeklyIssue, type WeeklyIssueDraft } from "@/lib/weekly-report";
import type { AsItem } from "@/types";
import styles from "./weekly-reports.module.css";

type LoadData = { issues: WeeklyIssue[]; asItems: AsItem[] };
const displayDate = (value: string) => value ? value.replaceAll("-", ".") : "—";
const blankDraft = (): WeeklyIssueDraft => ({ issueDate: getToday(), title: "", issueContent: "", processingResult: "" });
const asValue = (value?: string) => value?.trim() || "—";

function ReportPrint({ startDate, endDate, issues, asItems, author }: { startDate: string; endDate: string; issues: WeeklyIssue[]; asItems: AsItem[]; author: string }) {
  const rangeAsItems = weeklyReportAsItems(asItems, startDate, endDate);
  const rangeIssues = weeklyReportIssues(issues, startDate, endDate);
  return <div id="weekly-report-print-root" className={styles.printRoot}>
    <article className={styles.document}>
      <header className={styles.documentHeader}>
        <div><p className={styles.brand}>BALON</p><h1>주간 업무 보고서</h1><p className={styles.period}>{displayDate(startDate)} ~ {displayDate(endDate)}</p></div>
        <div className={styles.documentMeta}><p>출력자 {author || "—"}</p><p>출력일 {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" }).format(new Date())}</p></div>
      </header>
      <section className={styles.asSection}>
        <h2>A/S 접수 및 처리 내역 <span>{rangeAsItems.length}건</span></h2>
        <table className={styles.asTable}>
          <colgroup>{[4, 9, 12, 17, 15, 18, 9, 10, 6].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
          <thead><tr><th>번호</th><th>접수일</th><th>업체명 · 최초 시공</th><th>현장 주소 · 연락처</th><th>A/S 사유</th><th>처리 내용 · 조치 결과</th><th>상태</th><th>담당기사</th><th>유·무상</th></tr></thead>
          <tbody>{rangeAsItems.length ? rangeAsItems.map((item, index) => <tr key={item.id}>
            <td className={styles.center}>{index + 1}</td><td className={styles.center}>{displayDate(asReceivedDate(item))}</td>
            <td><strong>{asValue(item.clientName)}</strong><small>{asValue(item.constructDate)} · {asValue(item.installer)}</small></td>
            <td>{asValue(item.siteAddress)}<small>{asValue(item.contactPhone)}</small></td><td>{asValue(item.reason)}</td>
            <td>{asValue(item.resolutionDetails)}</td><td className={styles.center}>{asValue(item.resultStatus)}</td>
            <td className={styles.center}>{asValue(item.technician)}</td><td className={styles.center}>{asValue(item.serviceType)}{item.serviceType === "유상" && item.paidReason ? ` · ${item.paidReason}` : ""}</td>
          </tr>) : <tr><td colSpan={9} className={styles.empty}>선택 기간에 A/S 접수 내역이 없습니다.</td></tr>}</tbody>
        </table>
      </section>
      <section className={styles.reportSection}>
        <h2>기간 내 보고 이슈 <span>{rangeIssues.length}건</span></h2>
        {rangeIssues.length ? <table className={styles.issueTable}>
          <colgroup><col style={{ width: "12%" }} /><col style={{ width: "27%" }} /><col style={{ width: "39%" }} /><col style={{ width: "12%" }} /><col style={{ width: "10%" }} /></colgroup>
          <thead><tr><th>작성일</th><th>이슈</th><th>이슈 · 지시 내용</th><th>처리 결과 · 후속 조치</th><th>작성자</th></tr></thead>
          <tbody>{rangeIssues.map(issue => <tr key={issue.id}><td className={styles.center}>{displayDate(issue.issueDate)}</td><td><strong>{issue.title}</strong></td><td>{issue.issueContent}</td><td>{issue.processingResult || "—"}</td><td className={styles.center}>{issue.createdBy || "—"}</td></tr>)}</tbody>
        </table> : <p className={styles.noIssues}>선택 기간에 등록된 보고 이슈가 없습니다.</p>}
        <footer>보고 기간 {displayDate(startDate)} ~ {displayDate(endDate)} · A/S 접수일 및 이슈 작성일 기준</footer>
      </section>
    </article>
  </div>;
}

export default function WeeklyReportsPage() {
  const { user } = useAuth();
  const initialRange = defaultAsReportRange();
  const [data, setData] = useState<LoadData>({ issues: [], asItems: [] });
  const [draft, setDraft] = useState<WeeklyIssueDraft | null>(null);
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const rangeError = weeklyReportRangeError(startDate, endDate);
  const rangeIssues = useMemo(() => weeklyReportIssues(data.issues, startDate, endDate), [data.issues, startDate, endDate]);
  const asItems = useMemo(() => weeklyReportAsItems(data.asItems, startDate, endDate), [data.asItems, startDate, endDate]);
  const visibleIssues = useMemo(() => data.issues.filter(issue => `${issue.title} ${issue.issueContent} ${issue.processingResult} ${issue.createdBy}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())), [data.issues, search]);

  async function load() {
    setLoading(true); setError("");
    try {
      const [issues, as] = await Promise.all([
        requestApi<WeeklyIssue[]>("/api/weekly-reports"),
        requestApi<AsItem[]>("/api/posts?type=as"),
      ]);
      if (!Array.isArray(issues.data)) throw new Error("보고 이슈 목록을 확인할 수 없습니다.");
      if (!Array.isArray(as.data) || !("isDb" in as) || as.isDb !== true) throw new Error("실제 A/S 저장 서버에 연결할 수 없습니다. 연결 후 다시 조회해 주세요.");
      setData({ issues: issues.data, asItems: as.data });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "보고 이슈를 불러오지 못했습니다."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    if (!draft || saving) return;
    setSaving(true); setError("");
    try {
      const result = await requestApi<WeeklyIssue>("/api/weekly-reports", {
        method: draft.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft),
      });
      if (!result.data) throw new Error("저장 결과를 확인할 수 없습니다.");
      setData(current => ({ ...current, issues: [result.data!, ...current.issues.filter(issue => issue.id !== result.data!.id)].sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.updatedAt.localeCompare(a.updatedAt)) }));
      setDraft(result.data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "이슈를 저장하지 못했습니다."); }
    finally { setSaving(false); }
  }

  async function remove(issue: WeeklyIssue) {
    if (saving || !window.confirm(`‘${issue.title}’ 이슈를 삭제할까요?`)) return;
    setSaving(true); setError("");
    try {
      await requestApi("/api/weekly-reports", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: issue.id, revision: issue.revision }) });
      setData(current => ({ ...current, issues: current.issues.filter(item => item.id !== issue.id) }));
      if (draft?.id === issue.id) setDraft(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "이슈를 삭제하지 못했습니다."); }
    finally { setSaving(false); }
  }

  return <div className="space-y-5">
    <PageHeader title="주간 보고서 게시판" description="보고 이슈는 건별로 기록하고, 지정한 기간의 A/S 내역과 이슈를 모아 출력합니다." actions={<>
      <button type="button" onClick={() => void load()} disabled={loading || saving} className="action-secondary"><RefreshCw className="h-4 w-4" />새로고침</button>
      <button type="button" onClick={() => { setError(""); setDraft(blankDraft()); }} disabled={saving} className="action-primary"><FilePlus2 className="h-4 w-4" />이슈 등록</button>
    </>} />
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
    <section className={styles.printControls} aria-label="주간 인쇄 기간">
      <div><strong>주간 인쇄 기간</strong><span>이 기간의 A/S 내역과 등록 이슈를 한 번에 출력합니다.</span></div>
      <label>시작일<input type="date" value={startDate} onChange={event => setStartDate(event.target.value)} /></label>
      <label>종료일<input type="date" value={endDate} onChange={event => setEndDate(event.target.value)} /></label>
      <span className={styles.printCounts}>이슈 {rangeIssues.length}건 · A/S {asItems.length}건</span>
      <button type="button" className={styles.saveButton} disabled={!!rangeError} onClick={() => window.print()}><Printer size={16} />주간 보고서 인쇄</button>
      {rangeError && <p role="alert" className={styles.validation}>{rangeError}</p>}
    </section>
    <div className={styles.board}>
      <section className={styles.listPanel} aria-label="보고 이슈 목록">
        <div className={styles.listHeader}><div><h2>등록한 보고 이슈</h2><p>{data.issues.length}건 · 전체 이슈는 인쇄 기간과 별도로 보관됩니다.</p></div><label className={styles.search}><Search size={16} /><input aria-label="이슈 검색" placeholder="이슈·내용·작성자 검색" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
        {loading ? <p className={styles.state}><LoaderCircle className="animate-spin" size={18} />불러오는 중…</p> : visibleIssues.length ? <div className={styles.reportList}>{visibleIssues.map(issue => <article key={issue.id} className={`${styles.reportCard} ${draft?.id === issue.id ? styles.selected : ""}`}>
          <button type="button" className={styles.reportOpen} onClick={() => { setError(""); setDraft({ id: issue.id, issueDate: issue.issueDate, title: issue.title, issueContent: issue.issueContent, processingResult: issue.processingResult, revision: issue.revision }); }}>
            <strong>{issue.title}</strong><span>{displayDate(issue.issueDate)}</span><small>{issue.issueContent}</small><small>{issue.createdBy} · 수정 {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" }).format(new Date(issue.updatedAt))}</small>
          </button>
        </article>)}</div> : <p className={styles.state}>{search ? "검색 결과가 없습니다." : "등록된 이슈가 없습니다. 이슈 등록 버튼으로 추가해 주세요."}</p>}
      </section>
      <section className={styles.editorPanel} aria-label="보고 이슈 작성">
        {!draft ? <div className={styles.emptyEditor}><ClipboardCheck size={32} /><h2>보고 이슈를 등록하거나 선택하세요</h2><p>주간 인쇄 기간은 위에서 따로 지정합니다.</p></div> : <>
          <div className={styles.editorHeader}><div><p className={styles.kicker}>{draft.id ? "이슈 수정" : "새 이슈"}</p><h2>보고 이슈 내용</h2></div></div>
          <div className={styles.fields}>
            <label>작성일<input type="date" value={draft.issueDate} onChange={event => setDraft(current => current ? { ...current, issueDate: event.target.value } : current)} /></label>
            <label className={styles.full}>이슈 제목<input maxLength={160} value={draft.title} onChange={event => setDraft(current => current ? { ...current, title: event.target.value } : current)} placeholder="예: 현장 추가 자재 요청 확인" /></label>
            <label className={styles.full}>이슈 · 지시 내용<textarea rows={6} maxLength={20_000} value={draft.issueContent} onChange={event => setDraft(current => current ? { ...current, issueContent: event.target.value } : current)} placeholder="보고할 이슈나 전달받은 지시 사항을 적어주세요." /></label>
            <label className={styles.full}>처리 결과 · 후속 조치<textarea rows={6} maxLength={20_000} value={draft.processingResult} onChange={event => setDraft(current => current ? { ...current, processingResult: event.target.value } : current)} placeholder="처리 결과, 미완료 사유, 이후 조치 계획을 적어주세요." /></label>
          </div>
          {(!draft.title.trim() || !draft.issueContent.trim() || !draft.issueDate) && <p role="alert" className={styles.validation}>작성일, 이슈 제목, 이슈 내용을 입력해 주세요.</p>}
          <div className={styles.editorActions}>
            {draft.id && <button type="button" className={styles.deleteButton} disabled={saving} onClick={() => { const issue = data.issues.find(item => item.id === draft.id); if (issue) void remove(issue); }}><Trash2 size={16} />삭제</button>}
            <button type="button" className={styles.saveButton} disabled={saving || !draft.title.trim() || !draft.issueContent.trim() || !draft.issueDate} onClick={() => void save()}><Save size={16} />{saving ? "저장 중…" : draft.id ? "변경 저장" : "이슈 저장"}</button>
          </div>
        </>}
      </section>
    </div>
    {typeof document !== "undefined" && createPortal(<ReportPrint startDate={startDate} endDate={endDate} issues={data.issues} asItems={data.asItems} author={user?.name || ""} />, document.body)}
  </div>;
}

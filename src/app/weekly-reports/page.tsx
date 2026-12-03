"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardCheck, FilePlus2, LoaderCircle, Printer, RefreshCw, Save, Search, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { requestApi } from "@/lib/api-client";
import { defaultAsReportRange, asReceivedDate } from "@/lib/as-report";
import { weeklyReportAsItems, weeklyReportRangeError, type WeeklyReportDraft, type WeeklyReportRecord } from "@/lib/weekly-report";
import type { AsItem } from "@/types";
import styles from "./weekly-reports.module.css";

type LoadData = { reports: WeeklyReportRecord[]; asItems: AsItem[] };
const displayDate = (value: string) => value ? value.replaceAll("-", ".") : "—";
const blankDraft = (): WeeklyReportDraft => {
  const range = defaultAsReportRange();
  return { startDate: range.start, endDate: range.end, title: `${displayDate(range.start)} ~ ${displayDate(range.end)} 주간 업무 보고`, reportContent: "", processingResult: "" };
};
const asValue = (value?: string) => value?.trim() || "—";

function ReportPrint({ report, asItems, author }: { report: WeeklyReportDraft; asItems: AsItem[]; author: string }) {
  const items = weeklyReportAsItems(asItems, report.startDate, report.endDate);
  return <div id="weekly-report-print-root" className={styles.printRoot}>
    <article className={styles.document}>
      <header className={styles.documentHeader}>
        <div><p className={styles.brand}>BALON</p><h1>주간 업무 보고서</h1><p className={styles.period}>{displayDate(report.startDate)} ~ {displayDate(report.endDate)}</p></div>
        <div className={styles.documentMeta}><p>작성자 {author || "—"}</p><p>출력일 {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" }).format(new Date())}</p></div>
      </header>
      <section className={styles.asSection}>
        <h2>A/S 접수 및 처리 내역 <span>{items.length}건</span></h2>
        <table className={styles.asTable}>
          <colgroup>{[4, 9, 12, 17, 15, 18, 9, 10, 6].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
          <thead><tr><th>번호</th><th>접수일</th><th>업체명 · 최초 시공</th><th>현장 주소 · 연락처</th><th>A/S 사유</th><th>처리 내용 · 조치 결과</th><th>상태</th><th>담당기사</th><th>유·무상</th></tr></thead>
          <tbody>{items.length ? items.map((item, index) => <tr key={item.id}>
            <td className={styles.center}>{index + 1}</td><td className={styles.center}>{displayDate(asReceivedDate(item))}</td>
            <td><strong>{asValue(item.clientName)}</strong><small>{asValue(item.constructDate)} · {asValue(item.installer)}</small></td>
            <td>{asValue(item.siteAddress)}<small>{asValue(item.contactPhone)}</small></td><td>{asValue(item.reason)}</td>
            <td>{asValue(item.resolutionDetails)}</td><td className={styles.center}>{asValue(item.resultStatus)}</td>
            <td className={styles.center}>{asValue(item.technician)}</td><td className={styles.center}>{asValue(item.serviceType)}{item.serviceType === "유상" && item.paidReason ? ` · ${item.paidReason}` : ""}</td>
          </tr>) : <tr><td colSpan={9} className={styles.empty}>선택 기간에 A/S 접수 내역이 없습니다.</td></tr>}</tbody>
        </table>
      </section>
      <section className={styles.reportSection}>
        <h2>{report.title || "주간 업무 보고"}</h2>
        <div className={styles.reportBlock}><h3>보고 사항 · 지시 내용</h3><p>{report.reportContent?.trim() || "기록된 내용이 없습니다."}</p></div>
        <div className={styles.reportBlock}><h3>처리 결과 · 후속 조치</h3><p>{report.processingResult?.trim() || "기록된 내용이 없습니다."}</p></div>
        <footer>보고 기간 {displayDate(report.startDate)} ~ {displayDate(report.endDate)} · A/S 접수일 기준</footer>
      </section>
    </article>
  </div>;
}

export default function WeeklyReportsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<LoadData>({ reports: [], asItems: [] });
  const [draft, setDraft] = useState<WeeklyReportDraft | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const rangeError = draft ? weeklyReportRangeError(draft.startDate, draft.endDate) : "";
  const asItems = useMemo(() => draft && !rangeError ? weeklyReportAsItems(data.asItems, draft.startDate, draft.endDate) : [], [data.asItems, draft, rangeError]);
  const visibleReports = useMemo(() => data.reports.filter(report => `${report.title} ${report.reportContent} ${report.processingResult} ${report.createdBy}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())), [data.reports, search]);

  async function load() {
    setLoading(true); setError("");
    try {
      const [reports, as] = await Promise.all([
        requestApi<WeeklyReportRecord[]>("/api/weekly-reports"),
        requestApi<AsItem[]>("/api/posts?type=as"),
      ]);
      if (!Array.isArray(reports.data)) throw new Error("주간 보고서 목록을 확인할 수 없습니다.");
      if (!Array.isArray(as.data) || !("isDb" in as) || as.isDb !== true) throw new Error("실제 A/S 저장 서버에 연결할 수 없습니다. 연결 후 다시 조회해 주세요.");
      setData({ reports: reports.data, asItems: as.data });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "주간 보고서를 불러오지 못했습니다."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    if (!draft || saving || rangeError) return;
    setSaving(true); setError("");
    try {
      const result = await requestApi<WeeklyReportRecord>("/api/weekly-reports", {
        method: draft.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft),
      });
      if (!result.data) throw new Error("저장 결과를 확인할 수 없습니다.");
      setData(current => ({ ...current, reports: [result.data!, ...current.reports.filter(report => report.id !== result.data!.id)].sort((a, b) => b.startDate.localeCompare(a.startDate) || b.updatedAt.localeCompare(a.updatedAt)) }));
      setDraft(result.data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "보고서를 저장하지 못했습니다."); }
    finally { setSaving(false); }
  }

  async function remove(report: WeeklyReportRecord) {
    if (saving || !window.confirm(`‘${report.title}’ 보고서를 삭제할까요?`)) return;
    setSaving(true); setError("");
    try {
      await requestApi(`/api/weekly-reports`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: report.id, revision: report.revision }) });
      setData(current => ({ ...current, reports: current.reports.filter(item => item.id !== report.id) }));
      if (draft?.id === report.id) setDraft(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "보고서를 삭제하지 못했습니다."); }
    finally { setSaving(false); }
  }

  return <div className="space-y-5">
    <PageHeader title="주간 보고서 게시판" description="기간별 A/S 접수 내역과 주간 지시 사항·처리 결과를 함께 기록하고 출력합니다." actions={<>
      <button type="button" onClick={() => void load()} disabled={loading || saving} className="action-secondary"><RefreshCw className="h-4 w-4" />새로고침</button>
      <button type="button" onClick={() => { setError(""); setDraft(blankDraft()); }} disabled={saving} className="action-primary"><FilePlus2 className="h-4 w-4" />새 보고서</button>
    </>} />
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
    <div className={styles.board}>
      <section className={styles.listPanel} aria-label="저장된 주간 보고서">
        <div className={styles.listHeader}><div><h2>저장된 보고서</h2><p>{data.reports.length}건</p></div><label className={styles.search}><Search size={16} /><input aria-label="보고서 검색" placeholder="제목·내용·작성자 검색" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
        {loading ? <p className={styles.state}><LoaderCircle className="animate-spin" size={18} />불러오는 중…</p> : visibleReports.length ? <div className={styles.reportList}>{visibleReports.map(report => <article key={report.id} className={`${styles.reportCard} ${draft?.id === report.id ? styles.selected : ""}`}>
          <button type="button" className={styles.reportOpen} onClick={() => { setError(""); setDraft({ id: report.id, startDate: report.startDate, endDate: report.endDate, title: report.title, reportContent: report.reportContent, processingResult: report.processingResult, revision: report.revision }); }}>
            <strong>{report.title}</strong><span>{displayDate(report.startDate)} ~ {displayDate(report.endDate)}</span><small>{report.createdBy} · 수정 {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" }).format(new Date(report.updatedAt))}</small>
          </button>
        </article>)}</div> : <p className={styles.state}>{search ? "검색 결과가 없습니다." : "저장된 보고서가 없습니다. 새 보고서를 작성해 주세요."}</p>}
      </section>

      <section className={styles.editorPanel} aria-label="주간 보고서 작성">
        {!draft ? <div className={styles.emptyEditor}><ClipboardCheck size={32} /><h2>보고서를 선택하거나 새로 작성하세요</h2><p>출력물에는 선택한 기간의 A/S 표가 위쪽에 포함됩니다.</p></div> : <>
          <div className={styles.editorHeader}><div><p className={styles.kicker}>{draft.id ? "보고서 수정" : "새 보고서"}</p><h2>주간 보고 내용</h2></div><span className={styles.asCount}>A/S {asItems.length}건</span></div>
          <div className={styles.fields}>
            <label>시작일<input type="date" value={draft.startDate} onChange={event => setDraft(current => current ? { ...current, startDate: event.target.value } : current)} /></label>
            <label>종료일<input type="date" value={draft.endDate} onChange={event => setDraft(current => current ? { ...current, endDate: event.target.value } : current)} /></label>
            <label className={styles.full}>보고서 제목<input maxLength={160} value={draft.title} onChange={event => setDraft(current => current ? { ...current, title: event.target.value } : current)} placeholder="예: 설치팀 주간 업무 보고" /></label>
            <label className={styles.full}>보고 사항 · 지시 내용<textarea rows={7} maxLength={20_000} value={draft.reportContent} onChange={event => setDraft(current => current ? { ...current, reportContent: event.target.value } : current)} placeholder="이번 주 지시 사항, 주요 진행 내용, 공유할 이슈를 적어주세요." /></label>
            <label className={styles.full}>처리 결과 · 후속 조치<textarea rows={7} maxLength={20_000} value={draft.processingResult} onChange={event => setDraft(current => current ? { ...current, processingResult: event.target.value } : current)} placeholder="완료한 일, 미처리 항목, 다음 주 조치 계획을 적어주세요." /></label>
          </div>
          {(rangeError || !draft.title.trim()) && <p role="alert" className={styles.validation}>{rangeError || "보고서 제목을 입력해 주세요."}</p>}
          <div className={styles.editorActions}>
            {draft.id && <button type="button" className={styles.deleteButton} disabled={saving} onClick={() => { const report = data.reports.find(item => item.id === draft.id); if (report) void remove(report); }}><Trash2 size={16} />삭제</button>}
            <button type="button" className={styles.secondaryButton} disabled={!!rangeError} onClick={() => window.print()}><Printer size={16} />인쇄 · PDF 저장</button>
            <button type="button" className={styles.saveButton} disabled={saving || !!rangeError || !draft.title.trim()} onClick={() => void save()}><Save size={16} />{saving ? "저장 중…" : draft.id ? "변경 저장" : "보고서 저장"}</button>
          </div>
        </>}
      </section>
    </div>
    {draft && typeof document !== "undefined" && createPortal(<ReportPrint report={draft} asItems={data.asItems} author={draft.id ? data.reports.find(item => item.id === draft.id)?.createdBy || user?.name || "" : user?.name || ""} />, document.body)}
  </div>;
}

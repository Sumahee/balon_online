import type { AsItem } from "@/types";
import { asReceivedDate } from "@/lib/as-report";

export interface WeeklyIssue {
  id: string;
  issueDate: string;
  title: string;
  issueContent: string;
  processingResult: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  revision: number;
}

export interface WeeklyIssueDraft {
  id?: string;
  issueDate: string;
  title: string;
  issueContent: string;
  processingResult: string;
  revision?: number;
}

export function isWeeklyReportDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export function weeklyReportRangeError(startDate: string, endDate: string): string {
  if (!isWeeklyReportDate(startDate) || !isWeeklyReportDate(endDate)) return "시작일과 종료일을 올바르게 입력해 주세요.";
  if (startDate > endDate) return "종료일은 시작일보다 빠를 수 없습니다.";
  if ((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 >= 366) return "한 번에 최대 366일의 보고서를 출력할 수 있습니다.";
  return "";
}

export function weeklyReportAsItems(items: AsItem[], startDate: string, endDate: string): AsItem[] {
  if (weeklyReportRangeError(startDate, endDate)) return [];
  return items
    .filter(item => {
      const date = asReceivedDate(item);
      return !!date && date >= startDate && date <= endDate;
    })
    .sort((a, b) => asReceivedDate(a).localeCompare(asReceivedDate(b)) || a.clientName.localeCompare(b.clientName, "ko") || a.id.localeCompare(b.id));
}

export function weeklyReportIssues(issues: WeeklyIssue[], startDate: string, endDate: string): WeeklyIssue[] {
  if (weeklyReportRangeError(startDate, endDate)) return [];
  return issues.filter(issue => issue.issueDate >= startDate && issue.issueDate <= endDate)
    .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.createdAt.localeCompare(b.createdAt));
}

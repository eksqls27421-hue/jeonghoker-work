import { createContext, useContext } from "react";
import type { Base, Channel, Task } from "./api";

export const STATUS = ["요청", "진행 중", "확인 대기", "완료"];
export const COST = ["승인 대기", "지급 대기", "지급 완료"];
export const PRIORITY = ["보통", "중요", "긴급"];
export const KIND: Record<string, string> = { influencer: "인플루언서", trial: "체험단·왕홍", ad: "광고", content: "콘텐츠", design: "디자인", sales: "영업", settle: "정산·서류", etc: "보고·기타" };
export const CHANNEL: Record<Channel, { name: string; who: string }> = {
  in: { name: "본사끼리", who: "대표·팀장·담당 마케터·디자인" }, st: { name: "매장과", who: "본사 담당자와 이 매장 점주·점장·매니저·직원" }, pay: { name: "정산", who: "대표·팀장·담당 마케터·경리" },
};

const KST = "Asia/Seoul";
export const dayKey = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE", { timeZone: KST });
export const today = () => dayKey(new Date());
export const addDays = (key: string, n: number) => { const d = new Date(key + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekday = (key: string) => new Date(key + "T00:00:00Z").getUTCDay();
export const fmtDay = (key: string | null) => (key ? `${+key.slice(5, 7)}/${+key.slice(8)}(${"일월화수목금토"[weekday(key)]})` : "미정");
export const hm = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { timeZone: KST, hour: "2-digit", minute: "2-digit", hour12: false });
export const fmtTime = (iso: string) => `${fmtDay(dayKey(iso))} ${hm(iso)}`;
export const won = (n: number) => n.toLocaleString("ko-KR") + "원";

/** tasks는 맨 위에서 고른 회사(co)의 업무만. co가 비면 전체 */
export type App = Base & { tasks: Task[]; co: string; setCo: (id: string) => void; reload: () => Promise<void>; run: (f: () => Promise<unknown>, done?: string) => Promise<boolean>; open: (id: number) => void; create: (preset?: Partial<Task>) => void };
export const AppCtx = createContext<App>(null!);
export const useApp = () => useContext(AppCtx);

export const nameOf = (a: Base, id: string | null) => (id ? a.members.find((m) => m.id === id)?.name ?? "알 수 없음" : "담당 미정");
export const place = (a: Base, t: Task) => (t.store_id ? a.stores.find((s) => s.id === t.store_id)?.name ?? "" : (a.companies.find((c) => c.id === t.company_id)?.name ?? "") + (t.client ? ` · ${t.client}` : ""));
export const isLate = (t: Task) => t.status < 3 && !!t.due && t.due < today();
export const manages = (a: Base) => a.role.see_all || a.role.see_company;
export const canMove = (a: Base, t: Task) => manages(a) || (a.role.see_design && t.kind === "design") || t.assignee === a.me.id;
export const byDue = (x: Task, y: Task) => (x.due ?? "9").localeCompare(y.due ?? "9") || y.priority - x.priority;
/** 내가 볼 수 있는 회사. 매장 사람은 없음 */
export const myCompanies = (a: Base) => (a.role.see_all ? a.companies : a.companies.filter((c) => a.memberCompanies.some((x) => x.member_id === a.me.id && x.company_id === c.id)));
export const channelsOf = (a: Base, t: Task): Channel[] => {
  const byStore = a.roles.find((r) => r.id === a.members.find((m) => m.id === t.created_by)?.role_id)?.side === "store";
  return (["in", "st", "pay"] as Channel[]).filter((c) => (c === "in" ? a.role.chat_in : c === "st" ? a.role.chat_st && !!t.store_id && (t.shared || byStore) : a.role.chat_pay && t.amount !== null));
};

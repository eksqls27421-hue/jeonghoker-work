import { createContext, useContext, useEffect } from "react";
import type { Approval, Base, Channel, Note, Part, ReportRow, Room, Signup, Task, Topic, Waiting } from "./api";

export const STATUS = ["요청", "진행 중", "확인 대기", "완료"];
/** 취소한 일도 상태는 완료와 같은 자리에 있어서 이름만 다르게 보인다 */
export const stateOf = (t: Pick<Task, "status" | "cancelled">) => (t.cancelled ? "취소됨" : STATUS[t.status]);
export const COST = ["승인 대기", "지급 대기", "지급 완료"];
export const PRIORITY = ["보통", "중요", "긴급"];
export const KIND: Record<string, string> = { influencer: "먹스타·인플루언서", trial: "샤오홍슈·체험단", ad: "광고", content: "콘텐츠", design: "디자인", sales: "영업", settle: "정산·서류", etc: "보고·기타" };
export const CHANNEL: Record<Channel, { name: string; who: string }> = {
  in: { name: "본사끼리", who: "대표·팀장·담당 마케터·디자인" }, st: { name: "매장과", who: "본사 담당자와 이 매장 점주·점장·매니저·직원" }, pay: { name: "정산", who: "대표·팀장·담당 마케터·경리" },
};

const KST = "Asia/Seoul";
export const dayKey = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE", { timeZone: KST });
export const today = () => dayKey(new Date());
export const addDays = (key: string, n: number) => { const d = new Date(key + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekday = (key: string) => new Date(key + "T00:00:00Z").getUTCDay();
export const fmtDay = (key: string | null) => (key ? `${+key.slice(5, 7)}/${+key.slice(8)}(${"일월화수목금토"[weekday(key)]})` : "미정");
/** datetime-local 칸에 넣는 서울 시각과, 그 칸의 값을 서버에 보낼 모양 */
export const toLocal = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: KST }).slice(0, 16).replace(" ", "T");
export const fromLocal = (v: string) => v + ":00+09:00";
export const hm = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { timeZone: KST, hour: "2-digit", minute: "2-digit", hour12: false });
export const fmtTime = (iso: string) => `${fmtDay(dayKey(iso))} ${hm(iso)}`;
/** 올린 시각과 고친 시각 */
export const stampOf = (made: string, edited?: string | null) => `올림 ${fmtTime(made)}${edited && +new Date(edited) - +new Date(made) > 6e4 ? ` · 수정됨 ${dayKey(edited) === dayKey(made) ? hm(edited) : fmtTime(edited)}` : ""}`;
export const man = (n: number) => `${Math.round(n / 1e4).toLocaleString("ko-KR")}만원`;
export const won = (n: number) => n.toLocaleString("ko-KR") + "원";

/** tasks는 맨 위에서 고른 회사(co)의 업무만. co가 비면 전체 */
type RunFn = (f: () => Promise<unknown>, done?: string) => Promise<boolean>;
export type App = Base & { tasks: Task[]; rooms: Room[]; dayRows: ReportRow[]; waiting: Waiting[]; signups: Signup[]; /** 안 본 메뉴 변경 */ changes: number[]; /** 확인·이모티콘·중요 표시 */ notes: Map<string, Note>; /** 대표 승인 상태 */ approvals: Approval[]; reloadNotes: () => Promise<void>; tick: Record<Topic, number>; co: string; setCo: (id: string) => void; reload: () => Promise<void>; reloadRooms: () => Promise<void>; reloadSpend: () => Promise<void>; /** 저장하고 업무 목록까지 다시 읽는다 */ run: RunFn; /** 저장만 하고 화면이 스스로 다시 읽는다 */ quick: RunFn; open: (id: number) => void; create: (preset?: Partial<Task>, /** 촬영 가이드에서 들고 온 사진, 처음 고를 양식 */ start?: { files?: File[]; menu?: string; then?: () => void; form?: string }) => void };
export const AppCtx = createContext<App>(null!);
export const useApp = () => useContext(AppCtx);

/** 앞 값이 뒤 값보다 얼마나 다른지: +12% */
export const fmtRate = (now: number, was: number) => { const r = Math.round((now - was) / was * 100); return `${r > 0 ? "+" : ""}${r}%`; };
export const nameOf = (a: Base, id: string | null) => (id ? a.members.find((m) => m.id === id)?.name ?? "알 수 없음" : "담당 미정");
/** 소속, 직급, 이름을 함께: "대목 점장 ○○", 본사는 "마케터 ○○" */
export const whoIs = (a: Base, id: string, store: string | null = null) => {
  const m = a.members.find((x) => x.id === id), r = a.roles.find((x) => x.id === m?.role_id); if (!m || !r) return nameOf(a, id);
  const own = a.memberStores.filter((x) => x.member_id === id).map((x) => x.store_id), at = r.side === "store" ? a.stores.find((s) => s.id === (store && (!own.length || own.includes(store)) ? store : own[0])) : null;
  return [at?.name, r.name, m.name].filter(Boolean).join(" ");
};
/** 대표·팀장이 보낸 것은 지시, 나머지는 요청 */
export const orderWord = (a: Base, t: Task) => (t.ordered && a.roles.find((r) => r.id === a.members.find((m) => m.id === t.created_by)?.role_id)?.see_all ? "지시" : "요청");
export const mayOrder = (a: Base) => a.role.side === "hq" || a.role.can_report;
export const doerOf = (a: Base, t: Task) => (t.assignee ? whoIs(a, t.assignee, t.store_id) : t.ordered && t.store_id ? `${a.stores.find((s) => s.id === t.store_id)?.name ?? "매장"} 모두` : "미정");
export const atSpot = (t: { store_id: string | null; company_id: string }, v: string) => !v || (v.startsWith("co:") ? !t.store_id && t.company_id === v.slice(3) : t.store_id === v);
export const spotOf = (v: string) => (v.startsWith("co:") ? { company_id: v.slice(3) } : v ? { store_id: v } : {});
export const askedOf = (a: Base, t: Task) => (t.assignee === t.created_by ? `담당: ${whoIs(a, t.created_by, t.store_id)} (직접 등록)` : `${orderWord(a, t)}: ${whoIs(a, t.created_by, t.store_id)} → 담당: ${doerOf(a, t)}`);
export const place = (a: Base, t: Task) => (t.store_id ? a.stores.find((s) => s.id === t.store_id)?.name ?? "" : (a.companies.find((c) => c.id === t.company_id)?.name ?? "") + (t.client ? ` · ${t.client}` : ""));
export const isLate = (t: Task) => t.status < 3 && !!t.due && t.due < today();
export const manages = (a: Base) => a.role.see_all || a.role.see_company;
export const canMove = (a: Base, t: Task) => manages(a) || (a.role.see_design && t.kind === "design") || t.assignee === a.me.id;
/** 취소·날짜 변경: 담당 마케터와 대표·팀장은 끝나기 전까지, 요청한 사람은 시작하기 전까지 (서버도 같은 규칙) */
export const mayDrop = (a: Base, t: Task) => t.status < 3 && (manages(a) || (t.created_by === a.me.id && t.status === 0));
export const byDue = (x: Task, y: Task) => (x.due ?? "9").localeCompare(y.due ?? "9") || y.priority - x.priority;
/** 내가 볼 수 있는 회사. 매장 사람은 없음 */
/** 보고를 쓸 사람이 가입한 매장. 아직 아무도 없는 매장은 안 올렸다고 세지 않는다 */
export const joinedStores = (a: Base) => new Set(a.memberStores.filter((s) => a.members.some((m) => m.id === s.member_id && m.active && a.roles.find((q) => q.id === m.role_id)?.can_report)).map((s) => s.store_id));
export const myCompanies = (a: Base) => (a.role.see_all ? a.companies : a.companies.filter((c) => a.memberCompanies.some((x) => x.member_id === a.me.id && x.company_id === c.id)));
export const channelsOf = (a: Base, t: Task): Channel[] => {
  const byStore = a.roles.find((r) => r.id === a.members.find((m) => m.id === t.created_by)?.role_id)?.side === "store";
  return (["in", "st", "pay"] as Channel[]).filter((c) => (c === "in" ? a.role.chat_in : c === "st" ? a.role.chat_st && !!t.store_id && (t.shared || byStore) : a.role.chat_pay && t.amount !== null));
};

/** 매장 마감은 자정을 넘긴다: 새벽 6시까지는 전날 보고. 본사는 저녁 6시까지 전날 보고를 본다 */
const hoursAgo = (h: number) => dayKey(new Date(Date.now() - h * 36e5));
export const writeDay = () => hoursAgo(6);
export const homeDay = (a: Base) => (a.role.can_report ? writeDay() : hoursAgo(18));

export const PART: Record<Part, string> = { hall: "홀", kitchen: "주방", work: "업무" };
export const NATIONS: [string, string][] = [["cn", "중국"], ["jp", "일본"], ["tw", "대만"], ["hk", "홍콩"], ["us", "미국"], ["eu", "유럽"], ["ru", "러시아"], ["au", "호주"], ["sea", "동남아"], ["etc", "그 밖"]];
/** 보고 양식. 숫자는 detail의 같은 이름 칸에 들어간다 */
export const TIMES: [string, string][] = [["lunch", "런치 매출"], ["dinner", "디너 매출"], ["night", "나이트 매출"]];
/** 배달앱을 나눠 적으면 배달 매출(delivery)은 그 합 */
export const APPS: [string, string][] = [["d_baemin", "배달의민족"], ["d_coupang", "쿠팡이츠"], ["d_yogiyo", "요기요"], ["d_etc", "그 밖의 배달"]];
export const VIA: [string, string][] = [["naver", "네이버"], ["catch", "캐치테이블"], ["phone", "전화"], ["etc", "그 밖"]];
/** 예약: 경로별 건수는 t_naver(오늘), n_naver(내일)처럼, 합계는 bookToday·bookNext에 */
export const BOOKS = [{ pre: "t_", sum: "bookToday", people: "bookTodayPeople", name: "오늘 예약" }, { pre: "n_", sum: "bookNext", people: "bookNextPeople", name: "내일 예약" }];
export const NUMBERS = ["card", "cash", "delivery", ...APPS.map(([k]) => k), ...TIMES.map(([k]) => k), ...BOOKS.flatMap((b) => [b.sum, b.people, ...VIA.map(([k]) => b.pre + k)])];
export const TEXTS: Record<"hall" | "kitchen", [string, string, string][]> = {
  hall: [["voc", "고객 의견(VOC)", "기억에 남는 손님, 칭찬, 불편"], ["ops", "매장 운영", "행사, 단체, 진행 중인 일"], ["menu", "메뉴 판매", "신메뉴, 많이 나간 메뉴"], ["marketing", "마케팅", "이벤트, 체험단, 먹스타"], ["facility", "시설", "고장, 수리, 교체"], ["hr", "근무 인원", "홀 3명, 주방 2명, 파출 1명"]],
  kitchen: [["ops", "주방 운영", "서비스 속도, 라인 상황"], ["facility", "시설·위생", "냉장고, 가스, 라벨링"], ["menu", "메뉴", "신메뉴, 주력 메뉴 판매"], ["todo", "할 일", "내일 준비할 것"], ["hr", "근무 인원", "직원 9명, 파출 1명"]],
};

export const SPEND_PART: Record<string, string> = { hall: "홀", kitchen: "주방", bar: "바", hq: "본사" };
export const PAY_BY: Record<string, string> = { transfer: "입금 요청", card: "법인카드", easy: "쿠팡·네이버페이" };
export const SPEND_KIND: Record<string, string> = { food: "식자재", drink: "주류·음료", supply: "소모품", fixture: "비품", repair: "수리·관리", parttime: "파출·일용", meal: "식대", ad: "광고", etc: "그 밖" };
export const SPEND_STATUS = ["입금 대기", "입금 완료", "다시 확인"];
export const mayPay = (a: Base, company: string) => a.role.can_pay && (a.role.see_all || a.memberCompanies.some((x) => x.member_id === a.me.id && x.company_id === company));

type Named = Pick<Room, "kind" | "name" | "company_id" | "store_id"> & { peer?: string | null };
/** 바꾼 이름이 있으면 그 이름, 없으면 매장·회사 이름 */
export const roomName = (a: Base, r: Named) => r.kind === "dm" ? nameOf(a, r.peer ?? null) : r.name ? r.name : r.kind === "store" ? a.stores.find((s) => s.id === r.store_id)?.name ?? "매장" : r.kind === "company" ? `${a.companies.find((c) => c.id === r.company_id)?.name ?? ""} 본사` : r.name;
export const roomWho: Record<Room["kind"], string> = { notice: "전 직원에게 알림", hq: "본사 모두", company: "이 회사 담당", store: "이 매장과 본사 담당", group: "초대한 사람만", dm: "1:1 대화" };
export const storeCo = (a: Base, id: string | null) => a.stores.find((s) => s.id === id)?.company_id;
/** 맨 위에서 고른 회사에 맞는 것만 */
export const inCo = (a: App, company: string | null | undefined) => !a.co || !company || company === a.co;
export const roleOf = (a: Base, id: string) => a.roles.find((r) => r.id === a.members.find((m) => m.id === id)?.role_id)?.name ?? "";

/** 01012345678 → 010-1234-5678 */
export const telText = (p: string) => p.replace(/^(02|\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
/** 처음 한 번, 알림이 바뀔 때, 다른 앱에 갔다 돌아올 때 다시 읽는다 */
export function useFresh(load: () => unknown) {
  const { tick } = useApp(), beat = tick.notes;
  useEffect(() => { void load(); const f = () => { if (!document.hidden) void load(); }; document.addEventListener("visibilitychange", f); addEventListener("hashchange", f); return () => { document.removeEventListener("visibilitychange", f); removeEventListener("hashchange", f); }; }, [load, beat]);
}

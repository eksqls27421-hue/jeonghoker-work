import { useEffect, useState } from "react";
import { loadCalls, type Call, type Task } from "../api";
import { loadFixes, loadLeaves, type Fix, type Leave } from "../apiStaff";
import { waitingApprovals } from "../approve";
import { addDays, askedOf, fmtDay, inCo, isLate, nameOf, place, roomName, today, useApp, useFresh, whoIs } from "../lib";
import { firstLines, type Line } from "../marks";
import { callsMe } from "../order";
import type { Item } from "../plan";
import { leaveSpan } from "./Staff";

const to = (hash: string) => () => { location.hash = `#/${hash}`; };

/** 홈의 맨 위 세 칸: 오늘 할 일, 온 연락, 먼저 볼 것. 저마다 세 줄만 보이고 누르면 바로 그 글로 간다 */
export function Desk({ plan, due, asked, report, onApprove }: { /** 오늘 일정 */ plan: Item[]; /** 오늘까지 끝낼 내 일. 대표·팀장은 전체 */ due: Task[]; /** 촬영 날짜에 답할 요청 */ asked: Task[]; /** 아직 안 쓴 보고 */ report?: { day: string; names: string[] }; onApprove: () => void }) {
  const a = useApp(), r = a.role, now = today(), decides = r.see_all || r.can_staff || a.me.is_admin, [calls, setCalls] = useState<Call[]>([]), [asks, setAsks] = useState<{ l: Leave[]; f: Fix[] }>({ l: [], f: [] }), beat = a.tick.rooms;
  useEffect(() => { let on = true; loadCalls(addDays(now, -14) + "T00:00:00+09:00").then((l) => on && setCalls(l), () => { /* 대화 화면에서 볼 수 있다 */ }); return () => { on = false; }; }, [now, beat]);
  useFresh(() => { if (decides) Promise.all([loadLeaves(now, addDays(now, 90)), loadFixes(addDays(now, -30), now)]).then(([l, f]) => setAsks({ l: l.filter((x) => x.may_decide), f: f.filter((x) => x.may_decide) }), () => { /* 휴가 화면에서 볼 수 있다 */ }); });

  // 온 연락: 나를 부른 글, 받은 지시·요청, 안 읽은 대화, 답할 신청
  const called = calls.filter((c) => c.author !== a.me.id && callsMe(a, c.body)).flatMap((c) => { const x = a.rooms.find((y) => y.id === c.room_id); return x && inCo(a, x.company_id) && (!x.read_at || x.read_at < c.created_at) ? [{ c, x }] : []; }), inCall = new Set(called.map((y) => y.x.id));
  const own = new Set(a.memberStores.filter((m) => m.member_id === a.me.id).map((m) => m.store_id)), got = a.tasks.filter((t) => t.ordered && t.status === 0 && t.created_by !== a.me.id && (t.assignee ? t.assignee === a.me.id : r.side === "store" && own.has(t.store_id!))), said = a.tasks.filter((t) => t.unread > 0 && !got.includes(t));
  const contact: Line[] = [
    ...called.map(({ c, x }): Line => ({ key: `c${c.id}`, title: `${nameOf(a, c.author)} 님이 불렀어요`, sub: `${roomName(a, x)} · ${c.body}`, hot: true, tag: "나를 언급", go: to(`chat/${x.id}`) })),
    ...got.map((t): Line => ({ key: `g${t.id}`, title: t.title, sub: `${askedOf(a, t).split(" → ")[0]} · 마감 ${fmtDay(t.due)}`, hot: true, tag: "받은 일", go: () => a.open(t.id) })),
    ...asks.l.map((l): Line => ({ key: `l${l.id}`, title: `휴가 신청: ${whoIs(a, l.member_id)}`, sub: leaveSpan(l), tag: "답할 것", go: to("leave") })), ...asks.f.map((f): Line => ({ key: `f${f.id}`, title: `출퇴근 수정: ${whoIs(a, f.member_id)}`, sub: `${fmtDay(f.day)} · ${f.reason}`, tag: "답할 것", go: to("leave/clock") })),
    ...a.signups.map((s): Line => ({ key: `s${s.user_id}`, title: `가입 신청: ${s.name}`, sub: "확인해야 어플이 열려요", tag: "답할 것", go: to("people") })),
    ...said.map((t): Line => ({ key: `m${t.id}`, title: t.title, sub: `${nameOf(a, t.last_author)}: ${t.last_body ?? ""}`, tag: `새 글 ${t.unread}`, go: () => a.open(t.id) })),
    ...a.rooms.filter((x) => x.unread > 0 && !x.muted && !inCall.has(x.id) && inCo(a, x.company_id)).map((x): Line => ({ key: x.id, title: x.kind === "notice" ? "새 공지" : roomName(a, x), sub: `${x.last_author ? `${nameOf(a, x.last_author)}: ` : ""}${x.last_body || (x.last_image ? "사진" : "파일")}`, tag: `새 글 ${x.unread}`, go: to(`chat/${x.id}`) }))];

  // 오늘 할 일: 시간이 있는 것부터, 그다음 오늘까지 끝낼 일
  const late = due.filter(isLate).length, jobs = [...due].sort((x, y) => (x.due ?? "").localeCompare(y.due ?? "") || y.priority - x.priority), held = new Set(plan.flatMap((x) => (x.task ? [x.task.id] : [])));
  const todo: Line[] = [
    ...plan.filter((x) => !x.done && x.type !== "due" && x.type !== "off").map((x): Line => ({ key: x.key, title: x.title, sub: [x.at || "시간 미정", x.sub].join(" · "), go: x.task ? () => a.open(x.task!.id) : to(x.event ? `calendar/${x.day}` : x.go ?? "calendar") })),
    ...asked.map((t): Line => ({ key: `a${t.id}`, title: `촬영 날짜 답하기: ${t.title}`, sub: place(a, t), tag: "답할 것", go: () => a.open(t.id) })),
    ...(report?.names.length ? [{ key: "report", title: `${fmtDay(report.day)} 보고 쓰기`, sub: report.names.join(", "), go: to("reports/write") }] : []),
    ...(r.see_all ? (due.length ? [{ key: "due", title: `오늘까지 끝낼 일 ${due.length}건`, sub: `${late ? `마감 지난 일 ${late}건 · ` : ""}${[...new Set(jobs.map((t) => place(a, t)))].slice(0, 3).join(", ")}`, hot: late > 0, go: to("tasks") }] : []) : jobs.filter((t) => !held.has(t.id)).map((t): Line => ({ key: `d${t.id}`, title: t.title, sub: `${place(a, t)} · ${isLate(t) ? "마감 지남 " : "마감 "}${fmtDay(t.due)}`, hot: isLate(t), tag: isLate(t) ? "늦음" : undefined, go: () => a.open(t.id) })))];

  // 먼저 볼 것: 승인·반려, 중요 표시, 새 보고와 리뷰
  const waits = r.can_approve ? waitingApprovals(a) : [], mine = a.approvals.filter((x) => x.status === 2 && x.asked_by === a.me.id && inCo(a, x.company_id));
  const first: Line[] = [...(waits.length ? [{ key: "wait", title: `승인할 것 ${waits.length}건`, sub: waits.map((x) => x.title).slice(0, 2).join(", "), hot: true, tag: "승인", go: onApprove }] : []), ...mine.map((x): Line => ({ key: `n${x.kind}${x.ref}`, title: `반려됨: ${x.title}`, sub: x.reason || "이유를 확인해 주세요", hot: true, tag: "반려", go: x.kind === "report" ? to(`reports/${x.ref}`) : () => a.open(x.ref) })), ...firstLines(a, new Set([...got, ...said].map((t) => t.id)))];
  return <div className="desk"><Box name="오늘 할 일" l={todo} none="오늘 할 일이 없어요." /><Box name="온 연락" l={contact} none="새 연락이 없어요." /><Box name="먼저 볼 것" l={first} none="먼저 볼 것이 없어요." /></div>;
}

function Box({ name, l, none }: { name: string; l: Line[]; none: string }) {
  const [all, setAll] = useState(false);
  return <section className="panel"><h2>{name} {l.length > 0 && <em className="count">{l.length}</em>}</h2>{l.length ? (all ? l : l.slice(0, 3)).map((x) => <button key={x.key} type="button" className="line2" onClick={x.go}><b>{x.title}</b>{x.tag && <em className={x.hot ? "tag hot" : "tag"}>{x.tag}</em>}<small>{x.sub}</small></button>) : <p className="empty">{none}</p>}
    {l.length > 3 && <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "접기" : `${l.length - 3}건 더 보기`}</button>}</section>;
}

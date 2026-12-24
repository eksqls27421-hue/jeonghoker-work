import { ApprovalTag } from "./approve";
import { useCallback, useEffect, useState } from "react";
import { cheerItem, itemPeople, markItem, starItem, type Note, type Person, type Task } from "./api";
import { addDays, fmtDay, fmtTime, byDue, manages, nameOf, orderWord, PART, place, roleOf, today, useApp, type App } from "./lib";
import { Fold } from "./ui";

export const EMOJI = ["👍", "❤️", "😆", "😮", "😢", "✅"];
export const noteOf = (a: App, kind: Note["kind"], ref: string | number) => a.notes.get(`${kind}:${ref}`);
export const vocRef = (store: string, day: string) => `${store}:${day}`;
const starred = (a: App, t: Task) => t.priority > 0 || !!noteOf(a, "task", t.id)?.star;
const news = (a: App, t: Task) => t.unread > 0 || a.changes.includes(t.id) || !!noteOf(a, "task", t.id)?.fresh;
/** 먼저 볼 순서: 중요 표시, 그다음 새 알림. 끝난 일은 올리지 않는다 */
export const taskRank = (a: App, t: Task) => (t.status === 3 ? 0 : (starred(a, t) ? 2 + t.priority * 2 : 0) + (news(a, t) ? 1 : 0));
export const byFirst = (a: App) => (x: Task, y: Task) => taskRank(a, y) - taskRank(a, x) || byDue(x, y);
export const noteRank = (n?: Note) => (n?.star ? 2 : 0) + (n?.fresh ? 1 : 0);

/** 목록 한 줄에 붙는 표시 */
export const TaskTags = ({ t }: { t: Task }) => { const a = useApp(); return t.status === 3 ? null : <><ApprovalTag t={t} />{t.ordered && <em className="tag lilac">{orderWord(a, t)}</em>}{t.priority === 2 ? <em className="tag hot">긴급</em> : starred(a, t) && <em className="tag hot">중요</em>}{t.unread > 0 ? <em className="count" aria-label={`새 대화 ${t.unread}개`}>{t.unread}</em> : news(a, t) && <em className="tag new">새 글</em>}</>; };
export const NoteTags = ({ n }: { n?: Note }) => <>{n?.star && <em className="tag hot">중요</em>}{n?.fresh && <em className="tag new">새 글</em>}</>;
export const Seen = ({ n }: { n?: Note }) => (n && (n.seen > 0 || n.emojis.length > 0) ? <> · {n.seen > 0 && `확인 ${n.seen}`} {[...new Set(n.emojis)].join("")}</> : null);

/** 누가 확인했고 누가 아직인지, 이모티콘, 중요 표시. 열면 내가 확인한 것으로 남는다 */
export function Marks({ kind, id, author, priority = 0 }: { kind: Note["kind"]; id: string | number; author: string | null; priority?: number }) {
  const a = useApp(), ref = String(id), me = a.me.id, n = noteOf(a, kind, ref), [l, setL] = useState<Person[]>(), { reloadNotes, reload, quick } = a, job = a.tasks.find((t) => kind === "task" && t.id === id), [had] = useState(() => !!job && news(a, job));
  const load = useCallback(() => itemPeople(kind, ref).then(setL, () => { /* 확인 표시를 못 읽어도 내용은 보인다 */ }), [kind, ref]);
  useEffect(() => { let on = true; void markItem(kind, ref).then(() => { if (on) void (had ? reload() : reloadNotes()); }, () => {}).then(() => { if (on) void load(); }); return () => { on = false; }; }, [kind, ref, had, load, reload, reloadNotes]);
  useEffect(() => { if (a.tick.notes) void load(); }, [a.tick.notes, load]);
  const others = (l ?? []).filter((p) => p.member_id !== author), seen = others.filter((p) => p.seen_at), wait = others.filter((p) => !p.seen_at), mine = l?.find((p) => p.member_id === me)?.emoji ?? "", on = priority > 0 || !!n?.star;
  const may = (a.role.see_all || author === me) && (priority === 0 || manages(a));
  const again = async () => { await Promise.all([load(), a.reload()]); };
  return <div className="marksbox">
    <div className="marks" role="group" aria-label="이모티콘 남기기">{EMOJI.map((e) => { const who = (l ?? []).filter((p) => p.emoji === e); return <button key={e} type="button" aria-label={`${e} ${who.length}명`} aria-pressed={mine === e} title={who.map((p) => nameOf(a, p.member_id)).join(", ")} onClick={() => void quick(async () => { await cheerItem(kind, ref, mine === e ? "" : e); await Promise.all([load(), reloadNotes()]); })}>{e}{who.length > 0 && ` ${who.length}`}</button>; })}
      {may ? <button type="button" className="star" aria-pressed={on} onClick={() => void quick(async () => { await starItem(kind, ref, !on); await again(); }, on ? "중요 표시를 껐어요." : "중요로 표시했어요. 모두의 목록 맨 위에 보여요.")}>{on ? "중요 끄기" : "중요로 표시"}</button> : on && <em className="tag hot">중요</em>}</div>
    {l && others.length > 0 && <Fold title="확인" sum={wait.length ? `${others.length}명 중 ${seen.length}명 확인` : "모두 확인했어요"}>
      {([["아직 안 봤어요", wait], ["확인했어요", seen]] as const).map(([name, g]) => g.length > 0 && <div key={name}><p className="hint">{name} {g.length}명</p>{g.map((p) => <p key={p.member_id} className="seenrow"><b>{nameOf(a, p.member_id)} <small className="off">{roleOf(a, p.member_id)}</small></b><span className={p.seen_at ? "hint" : "late"}>{p.emoji} {p.seen_at ? fmtTime(p.seen_at) : "확인 전"}</span></p>)}</div>)}</Fold>}
  </div>;
}

/** 홈의 짧은 한 줄: 제목과 덧붙인 말, 누르면 갈 곳 */
export type Line = { key: string; title: string; sub: string; go: () => void; hot?: boolean; /** 오른쪽 작은 표시 */ tag?: string };
/** 먼저 볼 것: 중요 표시한 것과 새 알림. 새 보고와 새 리뷰는 많으므로 한 줄로 묶는다. skip은 다른 칸에 이미 나온 업무 */
export function firstLines(a: App, skip: Set<number>): Line[] {
  const jobs = a.tasks.filter((t) => taskRank(a, t) > 1 || (taskRank(a, t) === 1 && !skip.has(t.id))).sort(byFirst(a)), notes = [...a.notes.values()].filter((n) => n.kind !== "task" && (!a.co || !n.store_id || a.stores.find((s) => s.id === n.store_id)?.company_id === a.co)), name = (n: Note) => `${a.stores.find((s) => s.id === n.store_id)?.name ?? "본사"} ${fmtDay(n.day)} ${n.kind === "voc" ? "리뷰" : `${PART[n.part!]} 보고`}`;
  const go = (n: Note) => () => { location.hash = n.kind === "voc" ? `#/shops/voc-${n.day}` : `#/reports/${n.ref}`; };
  // 보고와 리뷰의 중요 표시는 사흘 동안, 안 봤으면 볼 때까지 맨 위에 둔다
  const since = addDays(today(), -3), stars = notes.filter((n) => n.star && (n.fresh || n.day! >= since)), fresh = (k: Note["kind"]) => notes.filter((n) => n.kind === k && n.fresh && !n.star).sort((x, y) => y.day!.localeCompare(x.day!));
  const job = (t: Task): Line => ({ key: `t${t.id}`, title: t.title, sub: `${place(a, t)}${a.changes.includes(t.id) ? " · 새 메뉴 변경·특이사항" : ` · 마감 ${fmtDay(t.due)}`}`, hot: taskRank(a, t) > 1, tag: taskRank(a, t) > 1 ? "중요" : "새 글", go: () => a.open(t.id) });
  return [...jobs.filter((t) => taskRank(a, t) > 1).map(job), ...stars.map((n): Line => ({ key: n.kind + n.ref, title: name(n), sub: n.fresh ? "새 글이나 답장이 있어요" : "중요 표시한 글이에요", hot: true, tag: "중요", go: go(n) })), ...jobs.filter((t) => taskRank(a, t) === 1).map(job),
    ...(["report", "voc"] as const).flatMap((k): Line[] => { const l = fresh(k); return l.length ? [{ key: k, title: l.length > 1 ? `새 ${k === "voc" ? "리뷰" : "보고"} ${l.length}건` : name(l[0]), sub: l.length > 1 ? `${name(l[0])} 외 ${l.length - 1}건` : "새 글이나 답장이 있어요", tag: "새 글", go: l.length > 1 && k === "report" ? () => { location.hash = "#/reports"; } : go(l[0]) }] : []; })];
}

import { useEffect, useState } from "react";
import { loadTrials, loadVisits, say, type Trial, type Visit } from "../api";
import { dayKey, fmtDay, fmtTime, hm, inCo, useApp } from "../lib";
import { Excel } from "../excel";
import { Fold, Sheet } from "../ui";

const STATE: Record<Visit["state"], string> = { wait: "방문 전", done: "방문 완료", noshow: "노쇼", cancel: "취소" };

export const TRIAL = { trial: "체험단", wanghong: "왕홍", mukstar: "먹스타" };
/** 매장마다 한 줄 요약, 누르면 예약 전체 */
export function Trials() {
  const a = useApp(), [all, setAll] = useState<Trial[]>(), [err, setErr] = useState(""), [open, setOpen] = useState<Trial | null>(null), [only, setOnly] = useState<"" | Trial["kind"]>("");
  const load = () => { loadTrials().then((x) => { setAll(x); setErr(""); }, (e) => setErr(say(e))); };
  useEffect(() => { load(); const f = () => { if (!document.hidden) load(); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  if (err) return <p className="alert" role="alert">{err} <button onClick={load}>다시 시도</button></p>;
  if (!all) return <p className="empty">불러오는 중</p>;
  const mine = all.filter((t) => inCo(a, t.company_id) && (t.kind !== "mukstar" || t.booked > 0)), kinds = (["mukstar", "trial", "wanghong"] as const).filter((k) => mine.some((t) => t.kind === k)), l = mine.filter((t) => !only || t.kind === only), on = l.filter((t) => t.active), off = l.filter((t) => !t.active), at = l.map((t) => t.synced_at).filter(Boolean).sort().at(-1), sum = (k: "booked" | "visited" | "posted") => on.reduce((n, t) => n + t[k], 0);
  const cos = a.companies.filter((c) => on.some((t) => t.company_id === c.id));
  const row = (t: Trial) => <button key={t.id} className="row" onClick={() => setOpen(t)}><span className="rowt"><b>{t.name}</b><small>예약 {t.booked} · 방문 {t.visited} · 업로드 {t.posted}{t.noshow > 0 && ` · 노쇼 ${t.noshow}`}{t.next_at && ` · 다음 ${fmtTime(t.next_at)}`}</small></span><em className={`tag ${{ trial: "sky", wanghong: "peach", mukstar: "lilac" }[t.kind]}`}>{TRIAL[t.kind]}</em></button>;
  if (!mine.length) return <section className="panel"><p className="empty">아직 먹스타나 체험단이 없어요.{a.me.is_admin && <> <a href="#/people">직원 화면의 ‘자동 연결’</a>에서 시트를 이으면 여기에 보여요.</>}</p></section>;
  return <>
    {kinds.length > 1 && <div className="chips" role="group" aria-label="종류"><button aria-pressed={!only} onClick={() => setOnly("")}>모두</button>{kinds.map((k) => <button key={k} aria-pressed={only === k} onClick={() => setOnly(k)}>{TRIAL[k]}</button>)}</div>}
    <div className="btns tools"><Excel key={only} name={only ? TRIAL[only] : "먹스타·체험단"} cols={["매장", "종류", "이름", "팔로워", "방문", "인원", "상태", "제공", "비고", "업로드", "리뷰"]} rows={async () => (await Promise.all(l.map(async (t) => (await loadVisits(t.id)).map((v) => ({ id: `${t.id}${v.key}`, name: `${t.name} ${v.name}`, sub: `${TRIAL[t.kind]} · ${v.visit_at ? fmtTime(v.visit_at) : "날짜 미정"} · ${STATE[v.state]}`, cells: [t.name, TRIAL[t.kind], v.name, v.followers, v.visit_at ? fmtTime(v.visit_at) : "", v.people, STATE[v.state], v.offer || t.offer, v.note, v.post_url, v.review_url] }))))).flat()} /></div>
    <div className="tiles see"><div className="tile sky"><span>진행 중</span><strong className="mid">{on.length}개</strong><small>예약 {sum("booked")}팀</small></div><div className="tile mint"><span>방문 완료</span><strong className="mid">{sum("visited")}팀</strong><small>업로드 {sum("posted")}팀</small></div></div>
    {cos.map((c) => <section key={c.id} className="panel slim">{cos.length > 1 && <h2>{c.name}</h2>}{on.filter((t) => t.company_id === c.id).map(row)}</section>)}
    {off.length > 0 && <section className="panel slim"><Fold title="끝난 것" sum={`${off.length}개`}>{off.map(row)}</Fold></section>}
    {at && <p className="hint">{fmtTime(at)} 시트 기준이에요. 예약은 시트에서 고치면 여기에도 바뀌어요.</p>}
    {open && <Sheet label={`${open.name} ${TRIAL[open.kind]}`} onClose={() => setOpen(null)}><Detail t={open} onClose={() => setOpen(null)} /></Sheet>}
  </>;
}
function Detail({ t, onClose }: { t: Trial; onClose: () => void }) {
  const [l, setL] = useState<Visit[]>(), [err, setErr] = useState("");
  useEffect(() => { let on = true; loadVisits(t.id).then((x) => on && setL(x), (e) => on && setErr(say(e))); return () => { on = false; }; }, [t.id]);
  const now = new Date().toISOString(), is = (s: Visit["state"]) => (l ?? []).filter((v) => v.state === s), ms = (v: Visit) => (v.visit_at ? new Date(v.visit_at).toISOString() : ""), next = is("wait").filter((v) => !v.visit_at || ms(v) > now), past = is("wait").filter((v) => v.visit_at && ms(v) <= now), done = is("done").reverse(), left = done.filter((v) => !v.post_url);
  const days = [...new Set(next.map((v) => (v.visit_at ? dayKey(v.visit_at) : "")))];
  return <><header className="head sm"><div><h1>{t.name} {TRIAL[t.kind]}</h1><p className="hint">{t.goal && `모집 ${t.goal} · `}예약 {t.booked} · 방문 {t.visited} · 업로드 {t.posted}</p></div><button onClick={onClose}>닫기</button></header>
    {t.offer && <p className="readout"><b>제공</b> {t.offer}</p>}
    {err ? <p className="alert" role="alert">{err}</p> : !l ? <p className="empty">불러오는 중</p> : <>
      <section className="panel"><h2>다가오는 방문 {next.length}팀</h2>{next.length ? days.map((d) => <div key={d}><h3>{d ? fmtDay(d) : "날짜 미정"}</h3><List l={next.filter((v) => (v.visit_at ? dayKey(v.visit_at) : "") === d)} /></div>) : <p className="empty">예정된 방문이 없어요.</p>}</section>
      <section className="panel slim">{past.length > 0 && <Fold title="방문 확인 필요" sum={`${past.length}팀 · 시간이 지났는데 완료 표시가 없어요`}><List l={past} day /></Fold>}
        {left.length > 0 && <Fold title="업로드 기다리는 중" sum={`${left.length}팀`}><List l={left} day /></Fold>}
        {done.length > 0 && <Fold title="방문 완료" sum={`${done.length}팀`}><List l={done} day /></Fold>}
        {is("noshow").length > 0 && <Fold title="노쇼" sum={`${is("noshow").length}팀`}><List l={is("noshow")} day /></Fold>}
        {is("cancel").length > 0 && <Fold title="취소" sum={`${is("cancel").length}팀`}><List l={is("cancel")} day /></Fold>}</section></>}
    {t.url && <p><a href={t.url} target="_blank" rel="noreferrer">구글 시트 열기</a></p>}</>;
}
const List = ({ l, day }: { l: Visit[]; day?: boolean }) => <ul className="guests visits">{l.map((v) => <li key={v.key}><b>{!v.visit_at ? "미정" : day ? fmtTime(v.visit_at) : hm(v.visit_at)}</b><span><b>{v.link ? <a className="plain" href={v.link} target="_blank" rel="noreferrer">{v.name}</a> : v.name}</b>{v.followers && <small> 팔로워 {v.followers}</small>}{v.offer && <small className="q">{v.offer}</small>}{v.note && <small className="q">{v.note}</small>}{v.post_url && <a href={v.post_url} target="_blank" rel="noreferrer">{v.link ? "올라온 영상" : "샤오홍슈"}</a>} {v.review_url && <a href={v.review_url} target="_blank" rel="noreferrer">{v.link ? "다른 업로드" : "따종"}</a>}</span><span className="pp">{v.people}</span></li>)}</ul>;

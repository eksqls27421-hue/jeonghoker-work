import "@fontsource/jua/400.css"; // 배달의민족 주아 (SIL OFL 1.1, 상업용·웹 사용 가능)
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { PlanEvent } from "../api";
import { holiday } from "../holidays";
import { addDays, fmtDay, nameOf, today, useApp, weekday } from "../lib";
import { monthDays, MonthHead } from "../month";
import { CAT, usePlan, type Cat, type Item } from "../plan";
import { Sheet, StorePick } from "../ui";
import { DayPlan, EventForm, EventSheet } from "./Calendar";

type Bar = { x: Item; from: number; to: number; lane: number; /** 앞뒤 주로 이어짐 */ cutL: boolean; cutR: boolean };
/** 막대에는 짧게: 종류는 색으로 보이므로 제목 앞의 "촬영:" 같은 말은 뺀다 */
const label = (x: Item) => (x.type === "off" ? x.title.replace(" 쉬는 날", " 휴가") : x.title.replace(/^(촬영|메뉴 변경|디자인 요청|공고 요청): */, ""));
/** 자리가 모자라면 끝난 것, 마감, 내 할 일이 먼저 숨는다 */
const low = (x: Item) => (x.done ? 2 : x.type === "due" || x.type === "mine" ? 1 : 0);
/** 한 주의 막대 자리: 긴 것부터 위에 놓고, 겹치면 아래 줄로 */
function lanes(week: string[], items: Item[]) {
  const runs = new Map<string, { x: Item; from: number; to: number }>();
  for (const x of items) { const c = week.indexOf(x.day); if (c < 0) continue; const k = x.run?.id ?? x.key, r = runs.get(k); if (r) r.to = Math.max(r.to, c); else runs.set(k, { x, from: c, to: c }); }
  const used: number[][] = week.map(() => []);
  return [...runs.values()].sort((a, b) => Number(!!b.x.run) - Number(!!a.x.run) || low(a.x) - low(b.x) || a.from - b.from || b.to - a.to).map((r): Bar => {
    let lane = 0; const cols = used.slice(r.from, r.to + 1); while (cols.some((c) => c.includes(lane))) lane++; cols.forEach((c) => c.push(lane));
    return { ...r, lane, cutL: !!r.x.run && r.x.run.from < week[r.from], cutR: !!r.x.run && r.x.run.to > week[r.to] };
  });
}

/** 그날이 든 주 (일요일부터) */
const weekOf = (d: string) => Array.from({ length: 7 }, (_, i) => addDays(d, i - weekday(d)));
/** 한 달을 한 화면에. one이면 그 주 한 줄만. 일정은 종류별 파스텔 막대로 보이고, 여러 날 일정은 이어진다 */
function Grid({ day, items, onPick, one: line }: { day: string; items: Item[]; onPick: (d: string) => void; one?: boolean }) {
  const a = useApp(), days = line ? weekOf(day) : monthDays(day), weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7)), n = weeks.length, box = useRef<HTMLDivElement>(null), [fit, setFit] = useState({ h: 0, w: 0 }), now = today();
  useLayoutEffect(() => {
    const el = box.current!, main = el.closest("main"); if (!main) return;
    // 아래에 색 안내 한 줄이 보일 만큼 남긴다
    const measure = () => { if (line) { const w = el.clientWidth / 7; setFit({ h: 24 + (w < 84 ? 33 + 2 * 32 : 31 + 3 * 28), w }); return; } const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop, all = main.clientHeight - top - 6, room = all - 44 >= n * 46 + 24 ? all - 44 : all; setFit({ h: Math.round(Math.max(n * 33 + 24, Math.min(room, n * 170 + 24))), w: el.clientWidth / 7 }); };
    measure(); const o = new ResizeObserver(measure); o.observe(main); for (const x of main.children) o.observe(x); return () => o.disconnect();
  }, [n, line]);
  const slim = fit.w < 84, row = (fit.h - 24) / n, tiny = row < 40, one = slim ? 20 : 28, who = (x: Item) => (x.type === "off" || x.type === "mine" || !x.who.length ? "" : nameOf(a, x.who[0]));
  return <div ref={box} className={`cal${slim ? " slim" : ""}${tiny ? " tiny" : ""}`} style={{ height: fit.h || undefined, gridTemplateRows: `24px repeat(${n},minmax(0,1fr))` }}>
    <div className="wds" aria-hidden="true">{["일", "월", "화", "수", "목", "금", "토"].map((d) => <span key={d}>{d}</span>)}</div>
    {fit.h > 0 && weeks.map((w) => {
      const bars = lanes(w, items), top = tiny ? 16 : slim ? (w.some(holiday) ? 33 : 22) : 29, most = Math.min(slim ? 2 : line ? 3 : 4, Math.max(0, Math.floor((row - top) / one))), need = Math.min(most, Math.max(0, ...bars.map((b) => b.lane + 1)));
      // 하루에 휴대폰은 둘, 컴퓨터는 넷까지만 보이고 나머지는 "+2"로 적는다. 좁은 화면에서 자리가 남는 주는 담당자 이름을 둘째 줄에 적는다
      const two = slim && need > 0 && top + need * 32 <= row, h = two ? 32 : one, shown = bars.filter((b) => b.lane < most);
      return <div key={w[0]} className="wk">
        {w.map((d, c) => { const l = items.filter((x) => x.day === d), off = holiday(d), rest = l.length - shown.filter((b) => b.from <= c && b.to >= c).length; return <button key={d} type="button" data-day={d} aria-label={`${fmtDay(d)}${off ? ` ${off}` : ""} 일정 ${l.length}개`} className={`${d === now ? "now" : ""}${!line && d.slice(0, 7) !== day.slice(0, 7) ? " far" : ""}${c === 0 || off ? " red" : ""}`} onClick={() => onPick(d)}><b>{+d.slice(8)}</b>{off && <small className="hol">{off}</small>}{rest > 0 && <small className="more">+{rest}</small>}</button>; })}
        {shown.map(({ x, from, to, lane, cutL, cutR }) => <span key={x.key} aria-hidden="true" className={`ev c-${x.cat}${two ? " two" : ""}${x.done ? " fin" : ""}${cutL ? " cutl" : ""}${cutR ? " cutr" : ""}${x.cancelled ? " cut" : ""}${!line && w.slice(from, to + 1).every((d) => d.slice(0, 7) !== day.slice(0, 7)) ? " far" : ""}`} style={{ left: `calc(${from} * 100% / 7)`, width: `calc(${to - from + 1} * 100% / 7)`, top: top + lane * h, height: h }}><span><i>{two && (line || !who(x)) ? <span className="fold2">{label(x)}</span> : label(x)}{who(x) && (two ? !line : !slim) && <small>{who(x)}</small>}</i></span></span>)}
      </div>; })}</div>;
}

/** 일정 달력: 담당자와 종류로 골라 보고, 날짜를 누르면 그날 일정이 모두 열린다 */
export function PlanMonth({ sel, setSel, opened, shops, brief, onDay, extra }: { sel: string; setSel: (d: string) => void; /** 처음부터 그날을 연다 */ opened?: boolean; /** 매장 고르기도 보인다 */ shops?: boolean; /** 처음에는 한 주만 한 줄로 */ brief?: boolean; /** 그날의 매출·예약으로 가기 */ onDay?: { name: string; go: (d: string) => void; upto: string }; /** 달 이름 옆 단추 */ extra?: ReactNode }) {
  const a = useApp(), [full, setFull] = useState(!brief), days = full ? monthDays(sel) : weekOf(sel), { items, bad, reload } = usePlan(days[0], days.length), [who, setWho] = useState(""), [cat, setCat] = useState<Cat | "">(""), [spot, setSpot] = useState(""), [open, setOpen] = useState(!!opened), [form, setForm] = useState<Partial<PlanEvent> | null>(null), [show, setShow] = useState<PlanEvent | null>(null);
  const near = items.filter((x) => !spot || x.at_store?.includes(spot)), list = near.filter((x) => (!who || x.who.includes(who) || !!x.event?.everyone) && (!cat || x.cat === cat)), on = (full ? list : items).filter((x) => x.day === sel);
  const names = [...new Set(items.flatMap((x) => x.who))].filter((m) => m !== a.me.id && a.members.some((x) => x.id === m)).sort((x, y) => nameOf(a, x).localeCompare(nameOf(a, y), "ko")), cats = (Object.keys(CAT) as Cat[]).filter((k) => k === cat || items.some((x) => x.cat === k)), add = () => setForm({ day: sel, ...(spot && !spot.startsWith("co:") && { stores: [spot] }) });
  const plus = <button type="button" className="main" onClick={add} aria-label="일정 추가">+<span className="wide"> 일정</span></button>;
  return <div className="planmonth">
    {full ? <MonthHead day={sel} set={setSel}>{extra}{brief && <button type="button" onClick={() => setFull(false)}>접기</button>}{plus}</MonthHead>
      : <div className="calhead round one"><button type="button" aria-label="지난주" onClick={() => setSel(addDays(sel, -7))}>‹</button><h2>{+days[0].slice(5, 7)}/{+days[0].slice(8)} ~ {+days[6].slice(5, 7)}/{+days[6].slice(8)}</h2><button type="button" aria-label="다음 주" onClick={() => setSel(addDays(sel, 7))}>›</button><span className="gap" />{!days.includes(today()) && <button type="button" onClick={() => setSel(today())}>이번 주</button>}<button type="button" onClick={() => setFull(true)}>한 달 보기</button>{plus}</div>}
    {bad && <p className="alert" role="alert">일정 일부를 불러오지 못했어요. <button onClick={() => void reload()}>다시 시도</button></p>}
    <Grid one={!full} day={sel} items={full ? list : items} onPick={(d) => { setSel(d); setOpen(true); }} />
    {full && cats.length > 0 && <div className="chips line cats" role="group" aria-label="일정 종류">{cats.map((k) => <button key={k} className={`c-${k}`} aria-pressed={cat === k} onClick={() => setCat(cat === k ? "" : k)}>{CAT[k]}</button>)}</div>}
    {full && (names.length > 0 || who) && <div className="chips line" role="group" aria-label="담당자"><button aria-pressed={!who} onClick={() => setWho("")}>모두</button><button aria-pressed={who === a.me.id} onClick={() => setWho(a.me.id)}>나</button>{names.map((m) => <button key={m} aria-pressed={who === m} onClick={() => setWho(m)}>{nameOf(a, m)}</button>)}</div>}
    {shops && <StorePick value={spot} onChange={setSpot} count={(v) => items.filter((x) => !v || x.at_store?.includes(v)).length} />}
    {open && !show && !form && <Sheet label={`${fmtDay(sel)} 일정`} onClose={() => setOpen(false)}><header className="head sm"><div><h1>{fmtDay(sel)}{sel === today() && " 오늘"}</h1>{holiday(sel) && <p className="holname">{holiday(sel)}</p>}</div><button onClick={() => setOpen(false)}>닫기</button></header>
      <DayPlan l={on} onEvent={setShow} onEdit={setForm} onChanged={() => void reload()} />
      <div className="btns gap"><button onClick={add}>이날 일정 추가</button>{onDay && sel <= onDay.upto && <button onClick={() => { setOpen(false); onDay.go(sel); }}>이날 {onDay.name} 보기</button>}</div></Sheet>}
    {show && <EventSheet e={show} day={sel} onClose={() => setShow(null)} onEdit={() => { setForm(show); setShow(null); }} onChanged={() => { setShow(null); void reload(); }} />}
    {form && <EventForm e={form} onClose={() => setForm(null)} onSaved={(d) => { setForm(null); setSel(d); void reload(); }} />}
  </div>;
}
/** 주소에 적힌 날짜 */
export const dayArg = (arg?: string) => arg?.match(/^\d{4}-\d\d-\d\d$/)?.[0];

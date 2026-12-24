import { useState } from "react";
import { atSpot, byDue, fmtDay, fmtTime, KIND, isLate, nameOf, place, spotOf, stateOf, STATUS, useApp, myCompanies } from "../lib";
import { StoreTodos } from "./Boss";
import { MyWork } from "./Todo";
import { byFirst, taskRank } from "../marks";
import { Excel } from "../excel";
import { Page, StorePick, Tag, TaskList, TaskRow } from "../ui";

export function Tasks() {
  const a = useApp(), hq = a.role.side === "hq", cos = hq ? myCompanies(a) : [];
  const [q, setQ] = useState(""), [kind, setKind] = useState(""), [mine, setMine] = useState(false), [view, setView] = useState<"store" | "status">(hq ? "store" : "status"), [store, setStore] = useState<string | null>(null);
  const co = a.co, [spot, setSpot] = useState("");
  const wide = a.tasks.filter((t) => !mine || t.assignee === a.me.id), pool = wide.filter((t) => atSpot(t, spot)), count = (k: string) => pool.filter((t) => t.status < 3 && (!k || t.kind === k)).length;
  const list = pool.filter((t) => (!kind || t.kind === kind) && (!q.trim() || (t.title + place(a, t)).includes(q.trim())));
  const open = list.filter((t) => t.status < 3), pays = list.some((t) => t.amount !== null);
  const groups = [
    ...a.stores.filter((s) => s.active && (co ? s.company_id === co : !hq || cos.some((c) => c.id === s.company_id))).map((s) => ({ id: s.id, name: s.name, items: open.filter((t) => t.store_id === s.id) })),
    ...cos.filter((c) => !co || c.id === co).map((c) => ({ id: c.id, name: c.id === "wefun" ? "위펀 업무" : `${c.name} 공통`, items: open.filter((t) => !t.store_id && t.company_id === c.id) })),
  ].map((g) => ({ ...g, top: Math.max(0, ...g.items.map((t) => taskRank(a, t))) })).sort((x, y) => y.top - x.top);
  const shown = groups.filter((g) => !spot || g.id === spot.replace("co:", "")), cur = shown.find((g) => g.id === store);
  return (
    <Page title={hq ? "업무" : "우리 매장"} action={<div className="btns"><Excel name={hq ? "업무" : "우리 매장 업무"} cols={["매장·거래처", "종류", "제목", "진행", "담당", "요청한 사람", "올린 때", "마감", "촬영·방문", ...(pays ? ["금액", "받는 곳"] : [])]} rows={() => [...list].sort(byDue).map((t) => ({ id: String(t.id), name: t.title, sub: `${place(a, t)} · ${stateOf(t)} · 마감 ${fmtDay(t.due)}`, cells: [place(a, t), KIND[t.kind], t.title, stateOf(t), nameOf(a, t.assignee), nameOf(a, t.created_by), fmtTime(t.created_at), t.due ?? "", t.visit_at ? fmtTime(t.visit_at) : "", ...(pays ? [t.amount, t.payee ?? ""] : [])] }))} />{a.role.can_create && <button className="main" onClick={() => a.create(spotOf(spot))}>{hq ? "업무 추가" : "본사에 요청하기"}</button>}</div>}>
      {hq && <MyWork />}
      <div className="filters"><input type="search" aria-label="검색" placeholder="제목, 매장, 거래처 검색" value={q} onChange={(e) => setQ(e.target.value)} /><StorePick value={spot} onChange={(v) => { setSpot(v); setStore(v ? v.replace("co:", "") : null); }} count={(v) => wide.filter((t) => t.status < 3 && atSpot(t, v)).length} />
        {hq && <div className="seg" role="group" aria-label="보는 방식"><button aria-pressed={view === "store"} onClick={() => setView("store")}>매장별</button><button aria-pressed={view === "status"} onClick={() => setView("status")}>진행별</button></div>}</div>
      <div className="chips" role="group" aria-label="업무 종류">{hq && <button aria-pressed={mine} onClick={() => setMine(!mine)}>내 담당만</button>}<button aria-pressed={!kind} onClick={() => setKind("")}>전체 {count("")}</button>{Object.entries(KIND).filter(([k]) => k === kind || pool.some((t) => t.kind === k)).map(([k, n]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{n} {count(k)}</button>)}</div>
      {q.trim() ? <section className="panel"><h2>검색 결과 {list.length}건</h2><TaskList items={list} empty="맞는 업무가 없어요. 다른 단어로 찾아보세요." /></section>
        : view === "store" && a.role.see_all ? <StoreTodos items={list} />
        : view === "store" ? <>
          {cur && <section className="panel"><header className="head sm"><h2>{cur.name}</h2><button onClick={() => setStore(null)}>접기</button></header><TaskList items={cur.items} empty="진행 중인 업무가 없어요." /></section>}
          <div className="stores">{shown.map((g) => {
            const late = g.items.filter(isLate).length, next = [...g.items].sort(byDue)[0];
            return <button key={g.id} className="store" aria-pressed={store === g.id} onClick={() => { setStore(store === g.id ? null : g.id); document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" }); }}>
              <b>{g.name}{g.top > 1 ? <em className="tag hot">중요</em> : g.top === 1 && <em className="tag new">새 글</em>}</b><strong className={g.items.length ? "" : "zero"}>{g.items.length}</strong><small>{late ? <span className="late">마감 지난 일 {late}건</span> : next ? `다음 마감 ${fmtDay(next.due)}` : "진행 중인 업무 없음"}</small></button>;
          })}</div></>
        : <div className="board">{STATUS.map((s, i) => { const l = list.filter((t) => t.status === i).sort(byFirst(a)); return <section key={s} className={`col c${i}`}><h2>{s}<span>{l.length}</span></h2>{l.map((t) => <div key={t.id} className="cardx"><Tag t={t} /><TaskRow t={t} /></div>)}{!l.length && <p className="empty">없음</p>}</section>; })}</div>}
    </Page>
  );
}

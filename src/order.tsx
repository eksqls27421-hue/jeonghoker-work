import { useEffect, useMemo, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { orderTargets, sendOrder, type Target, type To } from "./api";
import { dueIn, pet } from "./boards";
import { fmtDay, mayOrder, myCompanies, nameOf, roleOf, storeCo, useApp, whoIs, type App } from "./lib";
import { Sheet } from "./ui";

/** 글을 쓰는 곳: 받는 곳을 따로 적지 않으면 이 매장이나 이 사람에게 간다 */
export type Base = { store?: string | null; company?: string | null; people?: string[] };
type Tag = { key: string; name: string; hint: string; store?: string; role?: string; who?: string; all?: boolean };
const VERB = ["지시", "요청", "할일"], bare = (s: string) => s.replace(/\s/g, ""), same = (x: To, y: To) => x.store_id === y.store_id && x.assignee === y.assignee && (!!x.store_id || !!x.assignee || x.company_id === y.company_id);

let got: Promise<Target[]> | undefined, till = 0;
const targets = () => { if (!got || Date.now() > till) { till = Date.now() + 5 * 6e4; got = orderTargets(); got.catch(() => { got = undefined; }); } return got; };

/** 보낼 수 있는 매장 */
const myStores = (a: App) => { const cos = myCompanies(a); return a.stores.filter((s) => s.active && (a.role.side === "store" ? a.memberStores.some((m) => m.member_id === a.me.id && m.store_id === s.id) : cos.some((c) => c.id === s.company_id))); };
/** 붙일 수 있는 태그: 매장, 직급, 사람. 같은 이름의 매장 줄임말도 알아듣는다 */
function tagsFor(a: App, l: Target[]): Tag[] {
  const shops = myStores(a), roles = a.roles.filter((r) => l.some((t) => t.role_id === r.id));
  return [...(shops.length > 1 ? [{ key: "전매장", name: "전 매장", hint: `${shops.length}곳`, all: true }] : []), ...shops.map((s) => ({ key: bare(s.name), name: s.name, hint: "매장", store: s.id })),
    ...roles.map((r) => ({ key: bare(r.name), name: r.name, hint: "직급", role: r.id })), ...l.map((t) => ({ key: bare(nameOf(a, t.member_id)), name: nameOf(a, t.member_id), hint: whoIs(a, t.member_id, t.stores[0]).replace(` ${nameOf(a, t.member_id)}`, ""), who: t.member_id }))];
}
const words = (text: string) => [...text.matchAll(/(?:^|\s)[@#]([^\s@#]+)/g)].map((m) => m[1]);
/** "@대목에"처럼 조사가 붙어도 가장 길게 맞는 태그를 찾는다 */
const find = (tags: Tag[], w: string) => { const hit = tags.filter((t) => w.startsWith(t.key)), top = Math.max(0, ...hit.map((t) => t.key.length)); return top ? hit.filter((t) => t.key.length === top) : tags.filter((t) => t.store && w === pet(t.name)); };

/** 이 글이 나를 불렀는지: 내 이름, 내 직급, 우리 매장, 전 매장. 매장과 직급을 함께 적었으면 그 매장의 그 직급만 */
export function callsMe(a: App, body: string) {
  const w = words(body); if (!w.length) return false;
  const all: Tag[] = [{ key: "전매장", name: "", hint: "", all: true }, ...a.stores.map((s) => ({ key: bare(s.name), name: s.name, hint: "", store: s.id })), ...a.roles.map((r) => ({ key: bare(r.name), name: "", hint: "", role: r.id })), ...a.members.map((m) => ({ key: bare(m.name), name: "", hint: "", who: m.id }))].filter((t) => t.key);
  const hit = w.flatMap((x) => find(all, x)), at = hit.flatMap((t) => t.store ?? []), every = hit.some((t) => t.all), roles = hit.flatMap((t) => t.role ?? []), who = hit.flatMap((t) => t.who ?? []), store = a.role.side === "store";
  if (who.includes(a.me.id)) return true;
  const near = every || a.stores.some((s) => at.includes(s.id) && (store ? a.memberStores.some((m) => m.member_id === a.me.id && m.store_id === s.id) : a.role.see_all || a.memberCompanies.some((c) => c.member_id === a.me.id && c.company_id === s.company_id)));
  return roles.length ? roles.includes(a.role.id) && (!at.length || near) : !who.length && store && near;
}

/** 태그를 실제로 보낼 줄로 바꾼다. 매장에 그 직급이 한 명이면 그 사람, 여럿이면 매장 모두에게 */
function expand(a: App, l: Target[], picked: Tag[], base: Base): To[] {
  const side = (t: Target) => a.roles.find((r) => r.id === t.role_id)!.side, shops = myStores(a), ids = shops.map((s) => s.id), own = a.role.side === "store" ? ids : [], cos = new Set(myCompanies(a).map((c) => c.id));
  let at = picked.some((t) => t.all) ? ids : [...new Set(picked.flatMap((t) => t.store ?? []))]; if (!at.length) at = base.store && ids.includes(base.store) ? [base.store] : own.length === 1 ? own : [];
  const named = picked.some((t) => t.store || t.all), out: To[] = [], put = (x: To) => { if (!out.some((y) => same(x, y))) out.push(x); };
  const person = (t: Target) => {
    if (side(t) === "store") { const s = t.stores.find((x) => at.includes(x)) ?? t.stores.find((x) => ids.includes(x)); if (s) put({ store_id: s, company_id: null, assignee: t.member_id }); return; }
    const near = at.filter((s) => t.companies.includes(storeCo(a, s) ?? "")); if (near.length) return near.forEach((s) => put({ store_id: s, company_id: null, assignee: t.member_id }));
    if (own.length) return put({ store_id: own[0], company_id: null, assignee: t.member_id });
    const co = [base.company, a.co, ...t.companies].find((c) => c && t.companies.includes(c) && (a.role.see_all || cos.has(c))); if (co) put({ store_id: null, company_id: co, assignee: t.member_id });
  };
  const who = l.filter((t) => picked.some((p) => p.who === t.member_id)), roles = [...new Set(picked.flatMap((p) => p.role ?? []))];
  who.forEach(person);
  for (const r of roles) {
    const m = l.filter((t) => t.role_id === r); if (!m.length) continue;
    if (side(m[0]) === "hq") { const near = at.length ? m.filter((t) => at.some((s) => t.companies.includes(storeCo(a, s) ?? ""))) : base.company ? m.filter((t) => t.companies.includes(base.company!)) : m; (near.length ? near : m).forEach(person); continue; }
    for (const s of at.length ? at : ids.filter((x) => m.some((t) => t.stores.includes(x)))) { const n = m.filter((t) => t.stores.includes(s)); put({ store_id: s, company_id: null, assignee: n.length === 1 ? n[0].member_id : null }); }
  }
  if (named && !who.length && !roles.length) at.forEach((s) => put({ store_id: s, company_id: null, assignee: null }));
  if (!out.length && !who.length && !roles.length) { const p = l.filter((t) => base.people?.includes(t.member_id)); if (p.length) p.forEach(person); else if (base.store && ids.includes(base.store)) put({ store_id: base.store, company_id: null, assignee: null }); }
  return out.slice(0, 60);
}
/** 마감 칸으로 옮긴 말은 제목에서 뺀다 */
const UNTIL = /(?:^|\s)(?:오늘|내일|모레|(?:(?:이번|다음)\s*주\s*)?[월화수목금토일]요일|(?:\d{1,2}월\s*)?\d{1,2}일|\d{1,2}\/\d{1,2})\s*까지(?=\s|$|[.,])/;
const plain = (text: string, tags: Tag[]) => { const s = text.replace(/(^|\s)[@#]([^\s@#]+)/g, (all, sp: string, w: string) => (VERB.some((v) => w.startsWith(v)) || find(tags, w).length ? sp : all)).split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean); return (s[0] ?? "").replace(UNTIL, " ").replace(/\s+/g, " ").trim().slice(0, 80); };

/** 글 칸에 붙인다. tip은 태그 목록, ask는 보내기 전에 받는 곳과 마감을 확인하는 창을 띄우고 띄웠으면 true */
export function useOrder(base: Base): { tip: (text: string, set: (v: string) => void, box: RefObject<HTMLTextAreaElement | null>) => ReactNode; ask: (text: string, say: () => unknown) => boolean; sheet: ReactNode } {
  const a = useApp(), may = mayOrder(a), [l, setL] = useState<Target[]>([]), [open, setOpen] = useState<{ text: string; say: () => unknown } | null>(null);
  useEffect(() => { if (may) targets().then(setL, () => { /* 목록을 못 읽어도 글은 보낼 수 있다 */ }); }, [may]);
  const tags = useMemo(() => (l.length ? tagsFor(a, l) : []), [a, l]);
  return {
    tip: (text, set, box) => (may && tags.length ? <Tip tags={tags} text={text} set={set} box={box} /> : null),
    ask: (text, say) => { if (!may || !tags.length || !words(text).some((w) => VERB.some((v) => w.startsWith(v)) || find(tags, w).length)) return false; setOpen({ text, say }); return true; },
    sheet: open && <OrderSheet l={l} tags={tags} base={base} text={open.text} say={open.say} onClose={() => setOpen(null)} />,
  };
}

function Tip({ tags, text, set, box }: { tags: Tag[]; text: string; set: (v: string) => void; box: RefObject<HTMLTextAreaElement | null> }) {
  const a = useApp(), at = document.activeElement === box.current ? box.current?.selectionStart ?? text.length : text.length, m = text.slice(0, at).match(/(^|\s)([@#])([^\s@#]*)$/); if (!m) return null;
  const q = m[3], verb: Tag = a.role.see_all ? { key: "지시", name: "지시", hint: "할 일로 보내기" } : { key: "요청", name: "요청", hint: "할 일로 보내기" }, has = words(text.slice(0, at - m[3].length - 1)).some((w) => VERB.some((v) => w.startsWith(v)));
  const hit = [...(has ? [] : [verb]), ...tags].filter((t) => t.key.includes(q) || bare(t.hint).includes(q) || (t.store && pet(t.name).includes(q))).slice(0, 8); if (!hit.length || hit.some((t) => t.key === q)) return null;
  const pick = (t: Tag) => { const head = text.slice(0, at - q.length) + t.key + " "; set(head + text.slice(at).trimStart()); setTimeout(() => { box.current?.focus(); box.current?.setSelectionRange(head.length, head.length); }); };
  return <div className="tagtip" role="listbox" aria-label="받는 곳 고르기">{hit.map((t, i) => <button type="button" role="option" aria-selected="false" key={t.key + i} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(t)}><b>{m[2]}{t.name}</b><small>{t.hint}</small></button>)}</div>;
}

/** 받는 곳, 할 일, 마감을 확인하고 보낸다. text가 비면 처음부터 적는 창이다 */
function OrderSheet({ l, tags, base, text, say, onClose }: { l: Target[]; tags: Tag[]; base: Base; text: string; say?: () => unknown; onClose: () => void }) {
  const a = useApp(), word = a.role.see_all ? "지시" : "요청", [to, setTo] = useState<To[]>(() => expand(a, l, words(text).flatMap((w) => find(tags, w)), base)), [title, setTitle] = useState(() => plain(text, tags)), [due, setDue] = useState(() => dueIn(text) ?? ""), [body, setBody] = useState(""), [busy, setBusy] = useState(false);
  const label = (x: To) => (x.assignee ? whoIs(a, x.assignee, x.store_id) + (x.store_id && a.role.side === "hq" && a.roles.find((r) => r.id === a.members.find((m) => m.id === x.assignee)?.role_id)?.side === "hq" ? ` (${a.stores.find((s) => s.id === x.store_id)?.name})` : "") : `${a.stores.find((s) => s.id === x.store_id)?.name} 모두`);
  const add = (i: string) => { const t = tags[+i]; if (t) setTo((o) => [...o, ...expand(a, l, [t], base).filter((x) => !o.some((y) => same(x, y)))].slice(0, 60)); };
  const send = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !to.length || !title.trim()) return; setBusy(true);
    const done = await a.run(() => sendOrder({ title: title.trim(), due: due || null, body: text || body.trim() || title.trim(), to }), `${word === "지시" ? "지시를" : "요청을"} ${to.length > 1 ? `${to.length}곳에 ` : ""}보냈어요. ${due ? "할 일과 달력에" : "할 일에"} 들어갔어요.`);
    setBusy(false); if (done) { say?.(); onClose(); }
  };
  return <Sheet label={`${word} 보내기`} onClose={onClose}><header className="head sm"><h1>{word} 보내기</h1><button type="button" onClick={onClose}>취소</button></header>
    <form className="form" onSubmit={send}>
      <div className="wide"><b>받는 곳</b><div className="picked">{to.map((x, i) => <span key={i} className="tag lilac">{label(x)}<button type="button" aria-label={`${label(x)} 빼기`} onClick={() => setTo(to.filter((y) => y !== x))}>×</button></span>)}{!to.length && <p className="late">받는 곳을 골라주세요.</p>}</div>
        <select aria-label="받는 곳 더하기" value="" onChange={(e) => add(e.target.value)}><option value="">＋ 매장, 직급, 사람 더하기</option>{([["매장", (t: Tag) => t.store || t.all], ["직급", (t: Tag) => t.role], ["사람", (t: Tag) => t.who]] as const).map(([n, f]) => <optgroup key={n} label={n}>{tags.map((t, i) => (f(t) ? <option key={i} value={i}>{t.name}{t.who ? ` (${t.hint || roleOf(a, t.who)})` : ""}</option> : null))}</optgroup>)}</select></div>
      <label className="wide">할 일<input required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      {!text && <label className="wide">자세한 내용 (선택)<textarea rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></label>}
      <label className="wide">마감 {due ? fmtDay(due) : "(없으면 비워두세요)"}<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
      <button className="main wide" disabled={busy || !to.length || !title.trim()}>{busy ? "보내는 중" : `${word} 보내기`}</button>
      {say && <button type="button" className="wide" onClick={() => { say(); onClose(); }}>할 일로 만들지 않고 글만 보내기</button>}
    </form></Sheet>;
}

/** 태그를 몰라도 쓸 수 있는 단추 */
export function OrderButton() {
  const a = useApp(), [l, setL] = useState<Target[] | null>(null), word = a.role.see_all ? "지시" : "요청"; if (!mayOrder(a)) return null;
  return <><button type="button" onClick={() => void a.quick(async () => setL(await targets()))}>{word}하기</button>{l && <OrderSheet l={l} tags={tagsFor(a, l)} base={{}} text="" onClose={() => setL(null)} />}</>;
}

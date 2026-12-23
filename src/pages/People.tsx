import { useEffect, useState, type FormEvent } from "react";
import { Links } from "./Links";
import { approve, db, invite, loadCards, reject, resetCode, setActive, updateMember, type Card, type Member, type Signup } from "../api";
import { fmtTime, telText, useApp } from "../lib";
import { Fold, Page, Sheet } from "../ui";

export function People({ arg }: { arg?: string }) {
  useEffect(() => { if (arg === "links") document.getElementById("links")?.scrollIntoView(); }, [arg]);
  const a = useApp(), [edit, setEdit] = useState<Member | "new" | null>(null), [code, setCode] = useState<{ name: string; code: string; reset?: boolean }>(), [ask, setAsk] = useState<Signup>(), [cards, setCards] = useState<Card[]>([]);
  useEffect(() => { let on = true; loadCards().then((c) => on && setCards(c), () => { /* 연락처 없이도 직원 목록은 보인다 */ }); return () => { on = false; }; }, [a.members]);
  const role = (m: Member) => a.roles.find((r) => r.id === m.role_id)!, storesOf = (id: string) => a.memberStores.filter((x) => x.member_id === id).map((x) => x.store_id), cosOf = (id: string) => a.memberCompanies.filter((x) => x.member_id === id).map((x) => x.company_id);
  const mayEdit = (m: Member) => m.id !== a.me.id && (a.me.is_admin || (role(m).side === "store" && role(m).rank > a.role.rank));
  const row = (m: Member) => { const c = cards.find((x) => x.member_id === m.id); return (
    <Fold key={m.id} title={m.name} sum={`${role(m).name}${c?.title ? ` (${c.title})` : ""}${m.is_admin ? " · 계정 관리자" : ""}${role(m).side === "hq" && cosOf(m.id).length ? " · " + cosOf(m.id).map((c) => a.companies.find((x) => x.id === c)?.name).join(", ") : ""}${m.active ? "" : " · 이용 정지"}`}>
      {c && (c.phone || c.email) && <p className="contact">{c.phone && <a href={`tel:${c.phone}`}>{telText(c.phone)}</a>}{c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}</p>}
      {mayEdit(m) ? <div className="btns">{a.me.is_admin && <button onClick={() => setEdit(m)}>역할·담당 바꾸기</button>}
        <button onClick={() => a.run(async () => setCode({ name: m.name, code: await resetCode(m.id), reset: true }))}>비밀번호 재설정 코드</button>
        <button onClick={() => a.run(() => setActive(m.id, !m.active), m.active ? "이용을 정지했어요." : "다시 쓸 수 있어요.")}>{m.active ? "이용 정지" : "이용 정지 풀기"}</button></div> : <p className="hint">{m.id === a.me.id ? "내 계정이에요." : "바꿀 권한이 없어요."}</p>}
    </Fold>); };
  const hq = a.members.filter((m) => role(m).side === "hq");
  return (
    <Page title="직원" action={<button className="main" onClick={() => setEdit("new")}>직원 초대</button>}>
      {a.signups.length > 0 && <section className="panel"><h2>가입 신청 {a.signups.length}명</h2>{a.signups.map((s) => <Fold key={s.user_id} title={s.name} sum={`${a.stores.find((x) => x.id === s.store_id)?.name ?? `${a.companies.find((x) => x.id === s.company_id)?.name} 본사`} · ${a.roles.find((x) => x.id === s.role_id)?.name}${s.title ? ` (${s.title})` : ""}`}>
        <p className="contact"><a href={`tel:${s.phone}`}>{telText(s.phone)}</a><span>{s.email}</span></p><p className="hint">{fmtTime(s.created_at)} 신청. 아는 사람이 맞는지 확인한 뒤 승인해 주세요. 거절하면 신청이 지워지고, 다시 신청할 수 있어요.</p>
        <div className="btns"><button className="main" onClick={() => setAsk(s)}>확인하고 승인</button><button onClick={() => a.run(() => reject(s.user_id), "신청을 거절했어요.")}>거절</button></div></Fold>)}</section>}
      {a.role.side === "hq" && <section className="panel"><h2>본사 {hq.length}명</h2>{hq.map(row)}</section>}
      <section className="panel"><h2>매장</h2>{a.stores.filter((s) => s.active).map((s) => {
        const l = a.members.filter((m) => storesOf(m.id).includes(s.id)).sort((x, y) => role(x).rank - role(y).rank);
        return <Fold key={s.id} title={s.name} sum={l.length ? `${l.length}명` : "아직 없음"}>{l.length ? l.map(row) : <p className="empty">위의 ‘직원 초대’로 초대하거나, 가입 신청을 기다려 주세요.</p>}</Fold>;
      })}</section>
      {a.me.is_admin && <><AddStore /><div id="links"><Links /></div></>}
      {ask && <Form key={ask.user_id} m={null} ask={ask} onClose={() => setAsk(undefined)} onCode={() => {}} stores={ask.store_id ? [ask.store_id] : []} cos={ask.store_id ? [] : [ask.company_id]} />}
      {edit && <Form m={edit === "new" ? null : edit} onClose={() => setEdit(null)} onCode={(name, c) => { setEdit(null); setCode({ name, code: c }); }} stores={edit === "new" ? [] : storesOf(edit.id)} cos={edit === "new" ? [] : cosOf(edit.id)} />}
      {code && <CodeSheet {...code} onClose={() => setCode(undefined)} />}
    </Page>
  );
}

function AddStore() {
  const a = useApp(), [name, setName] = useState(""), [co, setCo] = useState(a.companies[0].id);
  return <section className="panel"><h2>매장 추가</h2><form className="filters" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && await a.run(async () => { const { error } = await db.from("stores").insert({ company_id: co, name: name.trim(), sort: a.stores.length + 1 }); if (error) throw new Error(error.message.includes("duplicate") ? "이미 있는 매장이에요." : error.message); }, "매장을 추가했어요.")) setName(""); }}>
    <select aria-label="회사" value={co} onChange={(e) => setCo(e.target.value)}>{a.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><input aria-label="매장 이름" placeholder="매장 이름" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /><button>추가</button></form></section>;
}

function Form({ m, ask, stores, cos, onClose, onCode }: { m: Member | null; ask?: Signup; stores: string[]; cos: string[]; onClose: () => void; onCode: (name: string, code: string) => void }) {
  const a = useApp(), roles = a.roles.filter((r) => (a.me.is_admin ? true : r.side === "store" && r.rank > a.role.rank)), mineStores = a.me.is_admin ? a.stores.filter((s) => s.active) : a.stores.filter((s) => a.memberStores.some((x) => x.member_id === a.me.id && x.store_id === s.id));
  const [name, setName] = useState(m?.name ?? ask?.name ?? ""), [rid, setRid] = useState(m?.role_id ?? ask?.role_id ?? (a.me.is_admin ? "marketer" : roles[0].id)), [st, setSt] = useState(m || ask ? stores : mineStores.length === 1 ? [mineStores[0].id] : []), [co, setCo] = useState(cos), [adm, setAdm] = useState(false);
  const role = a.roles.find((r) => r.id === rid)!, flip = (l: string[], x: string) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const need = role.side === "store" ? !st.length : !role.see_all && !co.length;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (need) return;
    if (m) { if (await a.run(() => updateMember({ p_member: m.id, p_name: name, p_role: rid, p_companies: co, p_stores: st }), "저장했어요.")) onClose(); }
    else if (ask) { if (await a.run(() => approve({ p_user: ask.user_id, p_name: name, p_role: rid, p_companies: co, p_stores: st, p_admin: adm && role.side === "hq" }), `${name}님이 이제 쓸 수 있어요.`)) onClose(); }
    else await a.run(async () => onCode(name, await invite({ p_name: name, p_role: rid, p_companies: co, p_stores: st, p_admin: adm && role.side === "hq" })));
  };
  return <Sheet label="직원" onClose={onClose}><header className="head sm"><h1>{m ? "역할·담당 바꾸기" : ask ? "가입 승인" : "직원 초대"}</h1><button onClick={onClose}>닫기</button></header>
    <form className="form" onSubmit={submit}><label>이름<input required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>역할<select value={rid} onChange={(e) => setRid(e.target.value)}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      {role.side === "store" ? <fieldset><legend>매장</legend>{mineStores.map((s) => <label key={s.id} className="ck"><input type="checkbox" checked={st.includes(s.id)} onChange={() => setSt(flip(st, s.id))} />{s.name}</label>)}</fieldset>
        : role.see_all ? <p className="hint wide">대표·팀장은 모든 회사를 봐요.</p> : <fieldset><legend>담당 회사</legend>{a.companies.map((c) => <label key={c.id} className="ck"><input type="checkbox" checked={co.includes(c.id)} onChange={() => setCo(flip(co, c.id))} />{c.name}</label>)}</fieldset>}
      {!m && a.me.is_admin && role.side === "hq" && <label className="ck wide"><input type="checkbox" checked={adm} onChange={() => setAdm(!adm)} />계정 관리자 (직원 초대와 역할 변경 가능)</label>}
      <button className="main wide" disabled={need}>{need ? (role.side === "store" ? "매장을 골라주세요" : "담당 회사를 골라주세요") : m ? "저장" : ask ? "승인하기" : "초대 링크 만들기"}</button></form></Sheet>;
}
function CodeSheet({ name, code, reset, onClose }: { name: string; code: string; reset?: boolean; onClose: () => void }) {
  const link = `${location.origin}${location.pathname}#/join/${code}`, [done, set] = useState(false);
  return <Sheet label="초대 링크" onClose={onClose}><header className="head sm"><h1>{name}님께 보내주세요</h1><button onClick={onClose}>닫기</button></header>
    <p>{reset ? "이 링크에서 새 비밀번호를 정하면 돼요. 하루 동안 한 번만 쓸 수 있어요." : "이 링크에서 이메일, 휴대폰 번호, 비밀번호를 적으면 바로 쓸 수 있어요. 7일 동안 한 번만 쓸 수 있어요."}</p>
    <p className="code">{link}</p><button className="main" onClick={() => navigator.clipboard.writeText(link).then(() => set(true), () => set(false))}>{done ? "복사했어요" : "링크 복사"}</button><p className="hint">이 창을 닫으면 다시 볼 수 없어요. 링크를 받은 사람은 누구나 가입할 수 있으니 본인에게만 보내주세요.</p></Sheet>;
}

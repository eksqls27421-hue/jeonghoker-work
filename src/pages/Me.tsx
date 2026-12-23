import { useCallback, useEffect, useState } from "react";
import { changeEmail, loadCards, say, saveMyInfo, type Card } from "../api";
import { telText, useApp } from "../lib";
import { Page } from "../ui";
import { Install } from "./Install";

export function Me() {
  const a = useApp(), [c, setC] = useState<Card>(), [bad, setBad] = useState("");
  const load = useCallback(() => loadCards().then((l) => setC(l.find((x) => x.member_id === a.me.id)), (e) => setBad(say(e))), [a.me.id]);
  useEffect(() => { void load(); }, [load]);
  const cos = a.memberCompanies.filter((x) => x.member_id === a.me.id).map((x) => a.companies.find((y) => y.id === x.company_id)?.name), sts = a.memberStores.filter((x) => x.member_id === a.me.id).map((x) => a.stores.find((y) => y.id === x.store_id)?.name);
  return <Page title="내 정보" action={<Install />}>{bad && <p className="alert" role="alert">{bad}</p>}{c && <>
    <section className="panel"><h2>{a.me.name}</h2><p>{[...(a.role.see_all ? ["모든 회사"] : a.role.side === "hq" ? cos : sts), a.role.name].filter(Boolean).join(" · ")}</p><p className="hint">이름, 소속, 직급은 관리자가 바꿀 수 있어요.</p></section>
    <Info key={c.phone + c.title} c={c} done={load} /><Mail key={c.email} c={c} done={load} /></>}</Page>;
}
function Info({ c, done }: { c: Card; done: () => Promise<void> }) {
  const a = useApp(), [phone, setPhone] = useState(telText(c.phone)), [title, setTitle] = useState(c.title);
  return <section className="panel"><h2>연락처</h2><form className="form" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(() => saveMyInfo(phone, title), "저장했어요.")) await done(); }}>
    <label>휴대폰 번호<input required type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label><label>직함 (있으면)<input maxLength={20} placeholder="예: 대리, 실장" value={title} onChange={(e) => setTitle(e.target.value)} /></label><button className="main wide">저장</button></form></section>;
}
function Mail({ c, done }: { c: Card; done: () => Promise<void> }) {
  const a = useApp(), [email, setEmail] = useState(c.email), [pw, setPw] = useState("");
  return <section className="panel"><h2>로그인 이메일</h2><p className="hint">{c.email ? "바꾸면 다음부터 새 이메일로 로그인해요." : "지금은 아이디로 로그인하고 있어요. 이메일을 적으면 다음부터 이메일로 로그인해요. 계정과 자료는 그대로예요."}</p><form className="form" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(() => changeEmail(email, pw), "로그인 이메일을 바꿨어요.")) await done(); }}>
    <label>이메일<input required type="email" autoCapitalize="none" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label><label>지금 비밀번호<input required type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label><button className="main wide" disabled={email.trim().toLowerCase() === c.email}>이메일 바꾸기</button></form></section>;
}

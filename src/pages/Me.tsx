import { useCallback, useEffect, useState } from "react";
import { canPush, changeEmail, changePassword, loadCards, registerPush, say, saveMyInfo, signOut, stopPush, type Card } from "../api";
import { telText, useApp } from "../lib";
import { Fold, Page, Password } from "../ui";
import { Install } from "./Install";
import { DEMO } from "../demoMode";
import { Papers } from "./Staff";
import { PingButton, pushOff, setPushOff } from "./Alerts";

/** 내 정보, 비밀번호, 알림, 설치, 로그아웃을 한곳에. 관리자는 직원과 자동 연결로도 간다 */
export function Settings() {
  const a = useApp(), [c, setC] = useState<Card>(), [bad, setBad] = useState("");
  const load = useCallback(() => loadCards().then((l) => setC(l.find((x) => x.member_id === a.me.id)), (e) => setBad(say(e))), [a.me.id]);
  useEffect(() => { void load(); }, [load]);
  const cos = a.memberCompanies.filter((x) => x.member_id === a.me.id).map((x) => a.companies.find((y) => y.id === x.company_id)?.name), sts = a.memberStores.filter((x) => x.member_id === a.me.id).map((x) => a.stores.find((y) => y.id === x.store_id)?.name);
  return <Page title="설정">{bad && <p className="alert" role="alert">{bad}</p>}{c && <>
    <section className="panel"><h2>{a.me.name}</h2><p>{[...(a.role.see_all ? ["모든 회사"] : a.role.side === "hq" ? cos : sts), a.role.name].filter(Boolean).join(" · ")}</p><p className="hint">이름, 소속, 직급은 관리자가 바꿀 수 있어요.</p></section>
    <Info key={c.phone + c.title} c={c} done={load} /><Mail key={c.email} c={c} done={load} /></>}{!a.role.see_all && <section className="panel slim"><Fold title="내 개인정보와 서류" sum="주소, 계좌, 근로계약서, 보건증"><Papers m={a.me} /></Fold></section>}<Secret /><Bell />
    <section className="panel"><h2>앱으로 설치</h2><p className="hint">컴퓨터와 휴대폰에 앱으로 두면 바로 열 수 있어요. 이미 앱으로 열었으면 단추가 보이지 않아요.</p><div className="btns"><Install /></div></section>
    {(a.me.is_admin || a.role.can_staff || a.role.see_all || a.role.see_paid) && <section className="panel"><h2>관리</h2><div className="list"><a className="row" href="#/people"><span className="rowt"><b>직원 관리</b><small>입사일, 휴가, 서류{(a.me.is_admin || a.role.can_staff) && ", 초대와 가입 승인"}</small></span></a>{a.me.is_admin && <a className="row" href="#/people/links"><span className="rowt"><b>자동 연결</b><small>체험단 시트, 예약과 리뷰 모으기</small></span></a>}</div></section>}
    <section className="panel"><h2>로그아웃</h2><p className="hint">이 기기에서만 로그아웃하고, 이 기기로는 알림이 오지 않아요.</p><div className="btns"><button onClick={() => void signOut()}>로그아웃</button></div></section></Page>;
}
function Info({ c, done }: { c: Card; done: () => Promise<void> }) {
  const a = useApp(), [phone, setPhone] = useState(telText(c.phone)), [title, setTitle] = useState(c.title);
  return <section className="panel"><h2>연락처</h2><form className="form" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(() => saveMyInfo(phone, title), "저장했어요.")) await done(); }}>
    <label>휴대폰 번호<input required type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label><label>직함 (있으면)<input maxLength={20} placeholder="예: 대리, 실장" value={title} onChange={(e) => setTitle(e.target.value)} /></label><button className="main wide">저장</button></form></section>;
}
function Mail({ c, done }: { c: Card; done: () => Promise<void> }) {
  const a = useApp(), [email, setEmail] = useState(c.email), [pw, setPw] = useState("");
  return <section className="panel"><h2>로그인 이메일</h2><p className="hint">{c.email ? "바꾸면 다음부터 새 이메일로 로그인해요." : "지금은 아이디로 로그인하고 있어요. 이메일을 적으면 다음부터 이메일로 로그인해요. 계정과 자료는 그대로예요."}</p><form className="form" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(() => changeEmail(email, pw), "로그인 이메일을 바꿨어요.")) await done(); }}>
    <label>이메일<input required type="email" autoCapitalize="none" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label><Password label="지금 비밀번호" value={pw} set={setPw} /><button className="main wide" disabled={email.trim().toLowerCase() === c.email}>이메일 바꾸기</button></form></section>;
}
function Secret() {
  const a = useApp(), [now, setNow] = useState(""), [next, setNext] = useState("");
  return <section className="panel"><h2>비밀번호</h2><form className="form" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(() => changePassword(now, next), "비밀번호를 바꿨어요.")) { setNow(""); setNext(""); } }}>
    <Password label="지금 비밀번호" value={now} set={setNow} /><Password label="새 비밀번호 (8자 이상)" value={next} set={setNext} fresh /><button className="main wide" disabled={!now || next.length < 8}>비밀번호 바꾸기</button></form></section>;
}
/** 이 기기의 알림. 끄면 다시 켤 때까지 다른 화면에서도 저절로 켜지지 않는다 */
function Bell() {
  const a = useApp(), can = canPush(), [allow, setAllow] = useState(can ? Notification.permission : "denied"), [off, setOff] = useState(pushOff()), [busy, setBusy] = useState(false), on = can && allow === "granted" && !off;
  const flip = async () => {
    setBusy(true);
    if (on) { if (await a.quick(stopPush, "이 기기의 알림을 껐어요.")) { setPushOff(true); setOff(true); } }
    else { const p = await Notification.requestPermission(); setAllow(p); if (p === "granted" && await a.quick(registerPush, "이 기기로 알림을 보내드릴게요.")) { setPushOff(false); setOff(false); } }
    setBusy(false);
  };
  return <section className="panel"><h2>알림</h2><p className="hint">{!can ? "이 브라우저에서는 알림을 켤 수 없어요. 아이폰은 홈 화면에 추가한 앱에서 켤 수 있어요." : allow === "denied" ? "알림이 막혀 있어요. 휴대폰이나 브라우저 설정에서 이 어플의 알림을 허용해 주세요." : "새 대화, 업무, 지시와 요청, 승인 결과, 일정 변경과 취소를 이 기기로 받아요. 컴퓨터는 크롬이나 앱이 켜져 있을 때 떠요. 대화방마다 끄는 것은 대화방 메뉴에 있어요."}</p>
    {can && allow !== "denied" && <label className="ck"><input type="checkbox" role="switch" checked={on} disabled={busy || DEMO !== null} onChange={() => void flip()} />{on ? "이 기기 알림 켜짐" : "이 기기 알림 꺼짐"}</label>}{on && <PingButton />}</section>;
}

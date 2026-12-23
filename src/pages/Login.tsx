import { useEffect, useState, type FormEvent } from "react";
import { db, ID_DOMAIN, join, say } from "../api";
import { Install } from "./Install";

const Frame = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="login"><div><img src="./icon.svg" alt="" width="64" height="64" /><h1>{title}</h1>{children}</div></div>;
const signIn = async (email: string, password: string) => {
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? "아이디나 비밀번호가 맞지 않아요." : error.message);
};

export function Login() {
  const [id, setId] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(""); try { await signIn(id.trim().toLowerCase() + ID_DOMAIN, pw); } catch (x) { setErr(say(x)); } setBusy(false); };
  return <Frame title="정호커 업무 어플"><form onSubmit={go}><label>아이디<input required autoCapitalize="none" autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} /></label><label>비밀번호<input required type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>{err && <p className="late" role="alert">{err}</p>}<button className="main" disabled={busy}>{busy ? "확인하는 중" : "로그인"}</button></form><Install /><p className="hint">처음이라면 초대 링크로 들어와 주세요. 비밀번호를 잊었다면 점장님이나 본사 관리자에게 재설정 링크를 받으면 돼요.</p></Frame>;
}

export function Join({ code }: { code: string }) {
  const [who, setWho] = useState<{ name?: string; role?: string; reset?: boolean }>(), [id, setId] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { join({ code }).then(setWho, (e) => setErr(say(e))); }, [code]);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { const r = await join({ code, login: id, password: pw }); await db.auth.signOut({ scope: "local" }); await signIn(r.email!, pw); location.hash = "#/"; } catch (x) { setErr(say(x)); }
    setBusy(false);
  };
  if (!who) return <Frame title={err ? "링크를 확인해 주세요" : "초대 확인 중"}>{err && <p role="alert">{err}</p>}<a href="#/">로그인으로 가기</a></Frame>;
  return <Frame title={who.reset ? "새 비밀번호 정하기" : `${who.name}님, 반가워요`}><p>{who.reset ? `${who.name}님 계정이에요.` : `${who.role} 계정을 만들어요.`}</p><form onSubmit={go}>
    {!who.reset && <label>아이디<input required minLength={3} maxLength={30} pattern="[A-Za-z0-9._\-]+" title="영문과 숫자로 3자 이상" autoCapitalize="none" autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} /></label>}
    <label>비밀번호 (8자 이상)<input required minLength={8} maxLength={72} type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>{err && <p className="late" role="alert">{err}</p>}<button className="main" disabled={busy}>{busy ? "만드는 중" : who.reset ? "비밀번호 바꾸기" : "시작하기"}</button></form></Frame>;
}

import { useEffect, useState, type FormEvent } from "react";
import { db, ID_DOMAIN, join, mySignup, say, signOut, signUp, signupOptions, type SignupOptions } from "../api";
import { Install } from "./Install";

const Frame = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="login"><div><img src="./icon.svg" alt="" width="64" height="64" /><h1>{title}</h1>{children}</div></div>;
const signIn = async (email: string, password: string) => {
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? "이메일이나 비밀번호가 맞지 않아요." : error.message);
};
const Email = ({ value, set }: { value: string; set: (v: string) => void }) => <label>이메일<input required type="email" maxLength={200} autoCapitalize="none" autoComplete="username" placeholder="name@example.com" value={value} onChange={(e) => set(e.target.value)} /></label>;
const Phone = ({ value, set }: { value: string; set: (v: string) => void }) => <label>휴대폰 번호<input required type="tel" autoComplete="tel" pattern="[0-9 \-]{9,14}" title="숫자로 적어주세요" placeholder="010-0000-0000" value={value} onChange={(e) => set(e.target.value)} /></label>;
const NewPw = ({ value, set }: { value: string; set: (v: string) => void }) => <label>비밀번호 (8자 이상)<input required minLength={8} maxLength={72} type="password" autoComplete="new-password" value={value} onChange={(e) => set(e.target.value)} /></label>;

/** 이메일로 바꾸기 전에 만든 아이디(@ 없음)도 그대로 로그인된다 */
const loginEmail = (id: string) => { const v = id.trim().toLowerCase(); return v.includes("@") ? v : v + ID_DOMAIN; };

export function Login() {
  const [id, setId] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(""); try { await signIn(loginEmail(id), pw); } catch (x) { setErr(say(x)); } setBusy(false); };
  return <Frame title="정호커 업무 어플"><form onSubmit={go}><label>이메일<input required inputMode="email" autoCapitalize="none" autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} /></label><label>비밀번호<input required type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>{err && <p className="late" role="alert">{err}</p>}<button className="main" disabled={busy}>{busy ? "확인하는 중" : "로그인"}</button></form>
    <a className="btn" href="#/signup">회원가입</a><Install /><p className="hint">비밀번호를 잊었다면 점장님이나 본사 관리자에게 재설정 링크를 받으면 돼요. 예전에 아이디로 가입했다면 이메일 칸에 아이디를 적어도 돼요.</p></Frame>;
}

export function SignUp() {
  const [o, setO] = useState<SignupOptions>(), [f, setF] = useState({ name: "", phone: "", email: "", password: "", company: "", store: "", role: "", title: "" }), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { signupOptions().then(setO, (e) => setErr(say(e))); }, []);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v })), where = f.store ? "s:" + f.store : f.company ? "c:" + f.company : "", side = f.store ? "store" : "hq";
  const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(""); try { const r = await signUp(f); await signIn(r.email, f.password); location.hash = "#/"; } catch (x) { setErr(say(x)); } setBusy(false); };
  return <Frame title="회원가입"><p>신청하면 관리자가 확인한 뒤 열려요.</p>{o && <form onSubmit={go}>
    <label>이름<input required maxLength={30} autoComplete="name" value={f.name} onChange={(e) => set("name")(e.target.value)} /></label>
    <Phone value={f.phone} set={set("phone")} />
    <label>소속<select required value={where} onChange={(e) => { const v = e.target.value; setF({ ...f, company: v.startsWith("c:") ? v.slice(2) : "", store: v.startsWith("s:") ? v.slice(2) : "", role: "" }); }}><option value="">골라주세요</option>
      <optgroup label="본사">{o.companies.map((c) => <option key={c.id} value={"c:" + c.id}>{c.name} 본사</option>)}</optgroup>{o.companies.map((c) => ({ c, l: o.stores.filter((s) => s.company_id === c.id) })).filter((g) => g.l.length).map(({ c, l }) => <optgroup key={c.id} label={`${c.name} 매장`}>{l.map((s) => <option key={s.id} value={"s:" + s.id}>{s.name}</option>)}</optgroup>)}</select></label>
    <label>직급<select required disabled={!where} value={f.role} onChange={(e) => set("role")(e.target.value)}><option value="">{where ? "골라주세요" : "소속을 먼저 골라주세요"}</option>{o.roles.filter((r) => r.side === side).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    <label>직함 (있으면)<input maxLength={20} placeholder="예: 대리, 실장" value={f.title} onChange={(e) => set("title")(e.target.value)} /></label>
    <Email value={f.email} set={set("email")} /><NewPw value={f.password} set={set("password")} />
    {err && <p className="late" role="alert">{err}</p>}<button className="main" disabled={busy}>{busy ? "신청하는 중" : "가입 신청"}</button><p className="hint">휴대폰 번호와 이메일은 본인, 대표·팀장, 관리자, 같은 매장 점주·점장에게만 보여요.</p></form>}
    {!o && (err ? <p role="alert">{err}</p> : <p className="hint">불러오는 중</p>)}<a href="#/">이미 계정이 있어요</a></Frame>;
}

/** 로그인은 됐지만 아직 직원이 아닌 사람: 승인을 기다리거나 이용이 정지됨 */
export function Waiting({ again }: { again: () => Promise<void> }) {
  const [s, setS] = useState<Awaited<ReturnType<typeof mySignup>>>();
  useEffect(() => { const look = () => { mySignup().then(setS, () => { /* 연결이 끊긴 때는 다음에 다시 본다 */ }); }; look(); const t = setInterval(() => { if (!document.hidden) { void again(); look(); } }, 30e3); return () => clearInterval(t); }, [again]);
  if (s === undefined) return <p className="empty center">불러오는 중</p>;
  return <Frame title={s ? "확인을 기다리고 있어요" : "쓸 수 없는 계정이에요"}>{s ? <><p>{s.name}님, {s.place} {s.role}(으)로 신청했어요. 관리자가 확인하면 이 화면이 저절로 열려요.</p><button className="main" onClick={() => void again()}>지금 다시 보기</button><Install /></> : <p>이용이 정지됐거나 신청이 거절됐어요. 본사 관리자에게 물어봐 주세요.</p>}<button onClick={() => void signOut()}>로그아웃</button></Frame>;
}

export function Join({ code }: { code: string }) {
  const [who, setWho] = useState<{ name?: string; role?: string; reset?: boolean }>(), [email, setEmail] = useState(""), [phone, setPhone] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { join({ code }).then(setWho, (e) => setErr(say(e))); }, [code]);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { const r = await join({ code, email, phone, password: pw }); await db.auth.signOut({ scope: "local" }); await signIn(r.email!, pw); location.hash = "#/"; } catch (x) { setErr(say(x)); }
    setBusy(false);
  };
  if (!who) return <Frame title={err ? "링크를 확인해 주세요" : "초대 확인 중"}>{err && <p role="alert">{err}</p>}<a href="#/">로그인으로 가기</a></Frame>;
  return <Frame title={who.reset ? "새 비밀번호 정하기" : `${who.name}님, 반가워요`}><p>{who.reset ? `${who.name}님 계정이에요.` : `${who.role} 계정을 만들어요.`}</p><form onSubmit={go}>
    {!who.reset && <><Email value={email} set={setEmail} /><Phone value={phone} set={setPhone} /></>}
    <NewPw value={pw} set={setPw} />{err && <p className="late" role="alert">{err}</p>}<button className="main" disabled={busy}>{busy ? "만드는 중" : who.reset ? "비밀번호 바꾸기" : "시작하기"}</button></form></Frame>;
}

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { db, loadBase, loadTasks, say, watch, type Base, type Detail, type Task } from "./api";
import { AppCtx, myCompanies, type App } from "./lib";
import { Home } from "./pages/Home";
import { Join, Login } from "./pages/Login";
import { Calendar, Chat, Design, Pay } from "./pages/More";
import { People } from "./pages/People";
import { Tasks } from "./pages/Tasks";
import { TaskForm, TaskSheet } from "./pages/TaskSheet";
import "./style.css";

const useHash = () => { const [h, set] = useState(location.hash); useEffect(() => { const f = () => set(location.hash); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []); return h.replace(/^#\/?/, "").split("/"); };

function Root() {
  const [uid, setUid] = useState<string | null>(), [page, arg] = useHash();
  useEffect(() => { const { data } = db.auth.onAuthStateChange((_e, s) => setUid(s?.user.id ?? null)); return () => data.subscription.unsubscribe(); }, []);
  if (page === "join" && arg) return <Join key={arg} code={arg} />;
  if (uid === undefined) return null;
  return uid ? <Shell key={uid} uid={uid} page={page} /> : <Login />;
}

const CO_KEY = "work-app-company";
const savedCo = () => { try { return localStorage.getItem(CO_KEY) ?? ""; } catch { return ""; } };

function Shell({ uid, page }: { uid: string; page: string }) {
  const [picked, setPicked] = useState(savedCo);
  const setCo = useCallback((id: string) => { setPicked(id); try { localStorage.setItem(CO_KEY, id); } catch { /* 저장이 막혀도 이번 화면에서는 동작 */ } }, []);
  const [base, setBase] = useState<Base | null>(), [tasks, setTasks] = useState<Task[]>([]), [err, setErr] = useState(""), [toast, setToast] = useState("");
  const [openId, setOpenId] = useState<number | null>(null), [form, setForm] = useState<{ t?: Partial<Task>; d?: Detail } | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reload = useCallback(async () => { try { const [b, t] = await Promise.all([loadBase(uid), loadTasks()]); setBase(b); setTasks(t); setErr(""); } catch (e) { setErr(say(e)); } }, [uid]);
  useEffect(() => { void reload(); return watch(() => void reload()); }, [reload]);
  const run = useCallback(async (f: () => Promise<unknown>, done?: string) => {
    let msg = done ?? "", ok = true;
    try { await f(); await reload(); } catch (e) { msg = say(e); ok = false; }
    if (msg) { setToast(msg); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 3200); }
    return ok;
  }, [reload]);
  const app = useMemo<App | null>(() => {
    if (!base) return null;
    const cos = base.role.side === "hq" ? myCompanies(base) : [], co = cos.length > 1 && cos.some((c) => c.id === picked) ? picked : "";
    return { ...base, tasks: co ? tasks.filter((t) => t.company_id === co) : tasks, co, setCo, reload, run, open: setOpenId, create: (t) => { setOpenId(null); setForm({ t: co ? { company_id: co, ...t } : t }); } };
  }, [base, tasks, picked, setCo, reload, run]);
  if (base === undefined) return <p className="empty center">{err ? <>{err} <button onClick={() => void reload()}>다시 시도</button></> : "불러오는 중"}</p>;
  if (!app) return <div className="login"><div><h1>쓸 수 없는 계정이에요</h1><p>이용이 정지됐거나 아직 초대되지 않았어요. 본사 관리자에게 물어봐 주세요.</p><button onClick={() => void db.auth.signOut({ scope: "local" })}>로그아웃</button></div></div>;
  const r = app.role, cos = r.side === "hq" ? myCompanies(app) : [], unread = app.tasks.reduce((n, t) => n + t.unread, 0);
  const nav = [["", "오늘"], !r.see_paid && !r.visits_only && ["tasks", r.side === "hq" ? "업무" : "우리 매장"], r.can_art && ["design", "디자인"], !r.see_paid && ["calendar", "일정"], (r.chat_in || r.chat_st || r.chat_pay) && ["chat", "대화"], r.can_cost && ["pay", "정산"], (app.me.is_admin || r.can_invite_store) && ["people", "직원"]].filter(Boolean) as [string, string][];
  const at = nav.some(([k]) => k === page) ? page : "", cur = tasks.find((t) => t.id === openId);
  return (
    <AppCtx.Provider value={app}>
      <div className="shell">
        <nav aria-label="메뉴"><b className="brand"><img src="./icon.svg" alt="" width="34" height="34" />정호커<br />업무 어플</b>{nav.map(([k, n]) => <a key={k} href={`#/${k}`} aria-current={at === k ? "page" : undefined}>{n}{k === "chat" && unread > 0 && <em className="count">{unread}</em>}</a>)}<span className="me">{app.me.name} · {r.name}<button onClick={() => void db.auth.signOut({ scope: "local" })}>로그아웃</button></span></nav>
        <main>{err && <p className="alert" role="alert">{err}</p>}
          {cos.length > 1 && at !== "people" && <div className="cobar" role="group" aria-label="회사 고르기">{[{ id: "", name: "전체" }, ...cos].map((c) => {
            const n = c.id ? tasks.filter((t) => t.company_id === c.id && t.unread > 0).length : 0;
            return <button key={c.id} aria-pressed={app.co === c.id} onClick={() => setCo(c.id)}>{c.name}{n > 0 && <em className="count" aria-label={`새 대화 있는 업무 ${n}건`}>{n}</em>}</button>;
          })}</div>}
          {at === "" ? <Home /> : at === "tasks" ? <Tasks key={app.co} /> : at === "design" ? <Design /> : at === "calendar" ? <Calendar /> : at === "chat" ? <Chat /> : at === "pay" ? <Pay /> : <People />}
          <p className="mobileme">{app.me.name} · {r.name} <button onClick={() => void db.auth.signOut({ scope: "local" })}>로그아웃</button></p></main>
      </div>
      {cur && !form && <TaskSheet key={cur.id} t={cur} onClose={() => setOpenId(null)} onEdit={(d) => setForm({ t: cur, d })} />}
      {form && <TaskForm {...form} onClose={() => setForm(null)} />}
      {toast && <Toast text={toast} />}
    </AppCtx.Provider>
  );
}
/** 열린 창 위에도 보이도록 popover로 띄운다 */
function Toast({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const e = ref.current!; if (e.matches(":popover-open")) e.hidePopover(); e.showPopover(); }, [text]);
  return <div ref={ref} popover="manual" className="toast" role="status">{text}</div>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { db, loadApprovals, loadBase, loadChanges, loadDay, loadNotes, loadRooms, loadSignups, loadTasks, loadWaiting, say, watch, type Approval, type Base, type Detail, type Note, type ReportRow, type Room, type Signup, type Task, type Topic, type Waiting } from "./api";
import { DEMO, DEMO_ID, DEMO_ROLES, leaveDemo, showDemo } from "./demoMode";
import { AppCtx, homeDay, inCo, myCompanies, type App } from "./lib";
import { Leave } from "./pages/Leave";
import { Home } from "./pages/Home";
import { Join, Login, SignUp, Waiting as WaitingPage } from "./pages/Login";
import { Settings } from "./pages/Me";
import { Calendar } from "./pages/Calendar";
import { Design } from "./pages/More";
import { People } from "./pages/People";
import { Sales } from "./pages/Sales";
import { Reports } from "./pages/Reports";
import { Shops } from "./pages/Shops";
import { Chat } from "./pages/Rooms";
import { Spend } from "./pages/Spend";
import { Today } from "./pages/Today";
import { Tasks } from "./pages/Tasks";
import type { Start } from "./pages/Photos";
import { Mine } from "./pages/Mine";
import { TaskForm, TaskSheet } from "./pages/TaskSheet";
import { Gear } from "./ui";
import "./style.css";

const useHash = () => { const [h, set] = useState(location.hash); useEffect(() => { const f = () => set(location.hash); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []); return h.replace(/^#\/?/, "").split("/"); };

function Root() {
  const [uid, setUid] = useState<string | null | undefined>(DEMO ? DEMO_ID : undefined), [page, arg] = useHash();
  useEffect(() => { if (DEMO) return; const { data } = db.auth.onAuthStateChange((_e, s) => setUid(s?.user.id ?? null)); return () => data.subscription.unsubscribe(); }, []);
  if (page === "join" && arg) return <Join key={arg} code={arg} />;
  if (uid === undefined) return null;
  return uid ? <Shell key={uid} uid={uid} page={page} arg={arg} /> : page === "signup" ? <SignUp /> : <Login />;
}

const CO_KEY = DEMO ? "work-app-demo-company" : "work-app-company";
const savedCo = () => { try { return localStorage.getItem(CO_KEY) ?? ""; } catch { return ""; } };

function Shell({ uid, page, arg }: { uid: string; page: string; arg?: string }) {
  const [picked, setPicked] = useState(savedCo);
  const setCo = useCallback((id: string) => { setPicked(id); try { localStorage.setItem(CO_KEY, id); } catch { /* 저장이 막혀도 이번 화면에서는 동작 */ } }, []);
  const [base, setBase] = useState<Base | null>(), [tasks, setTasks] = useState<Task[]>([]), [changes, setChanges] = useState<number[]>([]), [notes, setNotes] = useState<Map<string, Note>>(new Map()), [err, setErr] = useState(""), [toast, setToast] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]), [dayRows, setDayRows] = useState<ReportRow[]>([]), [waiting, setWaiting] = useState<Waiting[]>([]), [signups, setSignups] = useState<Signup[]>([]), [tick, setTick] = useState({ tasks: 0, rooms: 0, reports: 0, spend: 0, notes: 0 }), [more, setMore] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null), [form, setForm] = useState<{ t?: Partial<Task>; d?: Detail; start?: Start } | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const guard = useCallback(async (f: () => Promise<void>) => { try { await f(); setErr(""); } catch (e) { setErr(say(e)); } }, []);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  // 확인 표시는 덤이라 못 읽어도 업무는 그대로 보인다
  const reloadNotes = useCallback(() => Promise.all([loadNotes().then(setNotes, () => {}), loadApprovals().then(setApprovals, () => {})]).then(() => {}), []);
  const reload = useCallback(() => guard(async () => { const [t, c] = await Promise.all([loadTasks(), loadChanges(), reloadNotes()]); setTasks(t); setChanges(c); setFresh(new Date().toISOString()); }), [guard, reloadNotes]), reloadRooms = useCallback(() => guard(async () => setRooms(await loadRooms())), [guard]), reloadSpend = useCallback(() => guard(async () => setWaiting(await loadWaiting())), [guard]);
  const [fresh, setFresh] = useState(() => new Date().toISOString());
  const reloadDay = useCallback((b: Base) => guard(async () => setDayRows(b.role.can_report || b.role.see_report ? await loadDay(homeDay(b)) : [])), [guard]), baseRef = useRef<Base | null>(null);
  const reloadAll = useCallback(() => guard(async () => { const b = await loadBase(uid); baseRef.current = b; if (b) { const [t, r, w, s, c] = await Promise.all([loadTasks(), loadRooms(), loadWaiting(), b.me.is_admin || b.role.can_staff ? loadSignups() : [], loadChanges(), reloadDay(b), reloadNotes()]); setTasks(t); setChanges(c); setRooms(r); setWaiting(w); setSignups(s); } setBase(b); setFresh(new Date().toISOString()); }), [uid, guard, reloadDay, reloadNotes]);
  useEffect(() => {
    void reloadAll();
    const bump = (t: Topic) => setTick((x) => ({ ...x, [t]: x[t] + 1 }));
    return watch((t) => { bump(t); setFresh(new Date().toISOString()); if (t === "tasks") void reload(); else if (t === "rooms") void reloadRooms(); else if (t === "spend") void reloadSpend(); else { void reloadNotes(); if (t === "reports" && baseRef.current) void reloadDay(baseRef.current); } },
      () => { void reloadAll(); (["rooms", "reports", "spend", "notes"] as Topic[]).forEach(bump); });
  }, [reloadAll, reload, reloadRooms, reloadSpend, reloadDay, reloadNotes]);
  // 알림이나 링크로 들어온 업무 열기
  useEffect(() => { if (page === "task" && arg && base) { setOpenId(+arg); location.replace("#/"); } }, [page, arg, base]);
  useEffect(() => { setMore(false); }, [page, arg]);
  useEffect(() => { const f = (e: MessageEvent) => { if (typeof e.data?.open === "string") location.hash = `#/${e.data.open}`; }; navigator.serviceWorker?.addEventListener("message", f); return () => navigator.serviceWorker?.removeEventListener("message", f); }, []);
  // 놓는 칸 밖에 파일을 놓아도 화면이 그 파일로 바뀌지 않게
  useEffect(() => { const f = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files") && !e.defaultPrevented) { e.preventDefault(); e.dataTransfer.dropEffect = "none"; } }; addEventListener("dragover", f); addEventListener("drop", f); return () => { removeEventListener("dragover", f); removeEventListener("drop", f); }; }, []);
  const quick = useCallback(async (f: () => Promise<unknown>, done?: string) => {
    let msg = done ?? "", ok = true;
    try { await f(); } catch (e) { msg = say(e); ok = false; }
    if (msg) { setToast(msg); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 3200); }
    return ok;
  }, []);
  const run = useCallback((f: () => Promise<unknown>, done?: string) => quick(async () => { await f(); await reloadAll(); }, done), [quick, reloadAll]);
  const app = useMemo<App | null>(() => {
    if (!base) return null;
    const cos = base.role.side === "hq" ? myCompanies(base) : [], co = cos.length > 1 && cos.some((c) => c.id === picked) ? picked : "";
    return { ...base, tasks: co ? tasks.filter((t) => t.company_id === co) : tasks, rooms, dayRows, waiting, signups, changes, notes, approvals, reloadNotes, tick, co, setCo, reload: reloadAll, reloadRooms, reloadSpend, run, quick, open: setOpenId, create: (t, start) => { setOpenId(null); setForm({ t: co ? { company_id: co, ...t } : t, start }); } };
  }, [base, tasks, rooms, dayRows, waiting, signups, changes, notes, approvals, reloadNotes, tick, picked, setCo, reloadAll, reloadRooms, reloadSpend, run, quick]);
  if (base === undefined) return <p className="empty center">{err ? <>{err} <button onClick={() => void reloadAll()}>다시 시도</button></> : "불러오는 중"}</p>;
  if (!app) return <WaitingPage again={reloadAll} />;
  const r = app.role, cos = r.side === "hq" ? myCompanies(app) : [], unread = tasks.reduce((n, t) => n + t.unread, 0) + rooms.reduce((n, x) => n + (x.muted ? 0 : x.unread), 0), stuck = r.see_paid ? waiting.filter((w) => w.status === 0 && inCo(app, w.company_id)).length : waiting.filter((w) => w.status === 2 && w.created_by === app.me.id).length;
  // 마케터와 디자이너는 업무와 디자인을 앞에 둔다
  const first = r.side === "hq" && !r.see_all && !r.see_paid;
  // 휴대폰에서는 앞의 네 개가 아래에 보이고 나머지는 ‘더보기’에 들어간다
  const nav = [["", "홈"], ["today", "오늘"], r.side === "store" && ["shops", r.visits_only ? "예약" : "예약·리뷰"], ["chat", "대화"], first && ["tasks", "업무"], (r.see_design || (first && r.can_art)) && ["design", "디자인"], (r.can_report || r.see_report || r.side === "hq") && ["reports", "보고"], (r.can_report || r.see_report) && ["sales", "매출"], (r.see_all || r.see_company) && ["shops", "지점"], (r.can_report || r.can_cost || r.see_paid) && r.side === "store" && ["pay", "지출"], r.see_paid && ["pay", "정산"], !r.see_paid && !r.visits_only && !first && ["tasks", r.side === "hq" ? "업무" : "우리 매장"], r.can_art && !r.see_design && !first && ["design", "디자인"], ["calendar", "일정"], ["leave", "휴가·출퇴근"], ["mine", "내 메모장"], r.side === "hq" && r.can_cost && !r.see_paid && ["pay", "정산"], (app.me.is_admin || r.can_staff || r.see_all || r.see_paid) && ["people", "직원"]].filter(Boolean) as [string, string][];
  const want = page === "spend" ? "pay" : page === "me" ? "settings" : page, at = want === "settings" || nav.some(([k]) => k === want) ? want : "", cur = tasks.find((t) => t.id === openId);
  return (
    <AppCtx.Provider value={app}>
      <div className="shell">
        <nav aria-label="메뉴" className={more ? "open" : ""}><b className="brand"><img src="./icon.svg" alt="" width="34" height="34" />정호커<br />업무 어플</b>{nav.map(([k, n], i) => <a key={k} href={`#/${k}`} className={i > 3 && nav.length > 5 ? "extra" : ""} aria-current={at === k ? "page" : undefined} onClick={() => setMore(false)}>{n}{k === "chat" && unread > 0 && <em className="count">{unread > 99 ? "99+" : unread}</em>}{k === "pay" && stuck > 0 && <em className="count">{stuck}</em>}{k === "people" && signups.length > 0 && <em className="count">{signups.length}</em>}</a>)}{nav.length > 5 && <button className="morebtn" aria-expanded={more} aria-current={nav.findIndex(([k]) => k === at) > 3 ? "page" : undefined} onClick={() => setMore(!more)}>{more ? "접기" : "더보기"}</button>}<span className="myself"><small>{app.me.name} · {r.name}</small><a href="#/settings" aria-current={at === "settings" ? "page" : undefined}><span><Gear /> 설정</span></a></span></nav>
        <Main fresh={fresh} again={async () => { await reloadAll(); (["tasks", "rooms", "reports", "spend", "notes"] as Topic[]).forEach((t) => setTick((x) => ({ ...x, [t]: x[t] + 1 }))); }}>{err && <p className="alert" role="alert">{err}</p>}
          {cos.length > 1 && at !== "people" && at !== "settings" && at !== "mine" && <div className="cobar" role="group" aria-label="회사 고르기">{[{ id: "", name: "전체" }, ...cos].map((c) => {
            const n = c.id ? tasks.filter((t) => t.company_id === c.id && t.unread > 0).length : 0;
            return <button key={c.id} aria-pressed={app.co === c.id} onClick={() => setCo(c.id)}>{c.name}{n > 0 && <em className="count" aria-label={`새 대화 있는 업무 ${n}건`}>{n}</em>}</button>;
          })}</div>}
          {at === "" ? <Home /> : at === "today" ? <Today key={app.co} arg={arg} /> : at === "tasks" ? <Tasks key={app.co} /> : at === "design" ? <Design arg={arg} /> : at === "calendar" ? <Calendar key={app.co} arg={arg} /> : at === "chat" ? <Chat roomId={arg} /> : at === "reports" ? <Reports key={app.co} reportId={arg} /> : at === "sales" ? <Sales key={app.co} arg={arg} /> : at === "shops" ? <Shops key={app.co} arg={arg} /> : at === "pay" ? <Spend spendId={page === "spend" ? arg : undefined} /> : at === "leave" ? <Leave arg={arg} /> : at === "mine" ? <Mine /> : at === "settings" ? <Settings /> : <People arg={arg} />}
          </Main>
      </div>
      {cur && !form && <TaskSheet key={cur.id} t={cur} onClose={() => setOpenId(null)} onEdit={(d) => setForm({ t: cur, d })} />}
      {form && <TaskForm {...form} onClose={() => setForm(null)} />}
      {toast && <Toast text={toast} />}
    </AppCtx.Provider>
  );
}
/** 어느 화면에서나 다시 불러오는 단추와 마지막으로 불러온 시각. 휴대폰에서는 맨 위에서 아래로 당겨도 된다 */
function Main({ fresh, again, children }: { fresh: string; again: () => Promise<void>; children: ReactNode }) {
  const [busy, setBusy] = useState(false), [pull, setPull] = useState(0), from = useRef<number | null>(null), box = useRef<HTMLElement>(null), go = async () => { if (busy) return; setBusy(true); await again(); setBusy(false); };
  const end = () => { if (pull > 70) void go(); from.current = null; setPull(0); };
  return <main ref={box} onTouchStart={(e) => { from.current = box.current!.scrollTop <= 0 && e.touches.length === 1 && box.current!.contains(e.target as Node) && !(e.target as Element).closest("dialog,textarea,.msgs") ? e.touches[0].clientY : null; }} onTouchMove={(e) => { if (from.current === null) return; const d = e.touches[0].clientY - from.current; if (box.current!.scrollTop > 0 || d < 0) { from.current = null; setPull(0); } else setPull(Math.min(90, d * 0.5)); }} onTouchEnd={end} onTouchCancel={() => { from.current = null; setPull(0); }}>
    {pull > 8 && <div className="pull" style={{ height: pull }}>{pull > 70 ? "놓으면 새로고침해요" : "아래로 당기면 새로고침해요"}</div>}
    <div className="fresh"><span role="status">{busy ? "불러오는 중" : `${new Date(fresh).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" })} 기준`}</span><button disabled={busy} onClick={() => void go()}>새로고침</button></div>{children}</main>;
}
/** 열린 창 위에도 보이도록 popover로 띄운다 */
function Toast({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const e = ref.current!; if (e.matches(":popover-open")) e.hidePopover(); e.showPopover(); }, [text]);
  return <div ref={ref} popover="manual" className="toast" role="status">{text}</div>;
}
/** 정식으로 열 때 false로 바꾸면 맨 위 띠가 사라진다 */
const TESTING = true;
function Band() {
  if (DEMO) return <div className="band demo" role="region" aria-label="예시 화면"><span>예시 화면<small> · 모두 지어낸 내용이에요</small></span><select aria-label="누구의 화면으로 볼지" value={DEMO} onChange={(e) => showDemo(e.target.value)}>{DEMO_ROLES.map(([k, n]) => <option key={k} value={k}>{n} 화면</option>)}</select><button onClick={leaveDemo}>예시 끄기</button></div>;
  return <p className="band">{TESTING && "테스트 중입니다 · "}<a href="#/demo">예시 보기</a></p>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Band /><Root /></StrictMode>);

import { createClient } from "@supabase/supabase-js";
import { DEMO, demoFetch, DEMO_NO, leaveDemo } from "./demoMode";

export const APP_URL: string = import.meta.env.VITE_SUPABASE_URL, APP_KEY: string = import.meta.env.VITE_SUPABASE_KEY;
/** 예시 화면에서는 어떤 요청도 서버로 가지 않고, 로그인 정보도 읽거나 바꾸지 않는다 */
const net: typeof fetch = DEMO ? demoFetch : (input, init) => fetch(input, init);
export const db = createClient(APP_URL, APP_KEY, DEMO ? { global: { fetch: net }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "work-app-demo-auth" } } : {});
export const ID_DOMAIN = "@id.jeonghoker.invalid";

export type Role = {
  id: string; name: string; side: "hq" | "store"; rank: number; see_all: boolean; see_company: boolean; see_design: boolean; see_paid: boolean; visits_only: boolean;
  can_memo: boolean; can_art: boolean; can_cost: boolean; can_pay: boolean; can_draw: boolean; can_create: boolean;
  chat_in: boolean; chat_st: boolean; chat_pay: boolean; can_invite_store: boolean; can_report: boolean; see_report: boolean; /** 매장 직원 관리(점장) */ can_staff: boolean; /** 승인·반려(대표) */ can_approve: boolean; /** 병가·특이사항·남은 휴가 */ see_sick: boolean; /** 직원 개인정보와 서류(담당 경리) */ see_private: boolean;
};
export type Member = { id: string; name: string; role_id: string; is_admin: boolean; active: boolean };
export type Company = { id: string; name: string; sort: number };
export type Store = { id: string; company_id: string; name: string; sort: number; active: boolean };
export type Channel = "in" | "st" | "pay";
/** 목록 한 줄에 필요한 요약. 권한 밖의 칸은 서버가 비워서 보낸다. */
export type Task = {
  id: number; company_id: string; store_id: string | null; client: string; kind: string; title: string; status: number; priority: number;
  assignee: string | null; created_by: string; due: string | null; visit_at: string | null; shared: boolean;
  amount: number | null; payee: string | null; cost_status: number | null; versions: number; last_path: string | null;
  last_body: string | null; last_author: string | null; last_at: string | null; last_channel: Channel | null; unread: number;
  /** @·#으로 보낸 지시·요청과 가장 최근 진행 상황 */ ordered: boolean; step: string | null; step_by: string | null;
  created_at: string; /** 내용을 고친 시각 */ edited_at: string | null; /** 마지막 시안 */ version_at: string | null; /** 취소된 일. 완료와 같은 자리에 "취소됨"으로 남는다 */ cancelled?: boolean; /** 붙인 사진·파일과 링크 수 */ pics?: number; links?: number;
};
export type Version = { id: number; no: number; path: string; uploaded_by: string; created_at: string };
export type Message = { id: number; channel: Channel; author: string; body: string; created_at: string };
export type Brief = { used_for: string; size: string; copy: string; form: Record<string, string>; items: MenuItem[] };
/** 메뉴 변경을 메뉴별로 나눠 적은 것. 사진은 설명(caption)에 적은 메뉴 이름으로 이어진다 */
export type Lang = "en" | "zh" | "ja";
export type MenuItem = { name: string; price: number | null; /** 들어가는 재료 */ ing: string; /** 한국어 설명 */ desc: string } & Partial<Record<Lang, { name: string; desc: string }>>;
export type Photo = { id: number; slot: "food" | "ref"; path: string; caption: string; added_by: string; created_at: string };
export type Detail = { memo: string; brief: Brief | null; versions: Version[]; photos: Photo[]; messages: Message[]; steps: Step[]; shoot: ShootPlan | null };
/** 촬영 요청의 날짜: ask 요청한 쪽이 냄, offer 찍는 쪽이 다른 날짜를 냄, set 정해짐, shot 촬영 끝 */
export type ShootPlan = { task_id: number; at: string; state: "ask" | "offer" | "set" | "shot"; by_member: string; note: string; updated_at: string };
/** 지시·요청의 진행 상황. status가 비어 있으면 처음 보낸 글이다 */
export type Step = { id: number; author: string; status: number | null; body: string; created_at: string };
export type Base = {
  me: Member; role: Role; roles: Role[]; members: Member[]; companies: Company[]; stores: Store[];
  memberCompanies: { member_id: string; company_id: string }[]; memberStores: { member_id: string; store_id: string }[];
};

/** 서버 답에서 내용만 꺼내고, 잘못됐으면 오류로 던진다 */
export function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}
/** 서버 오류를 사람이 읽을 말로 */
export function say(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (DEMO) return DEMO_NO;
  if (/row-level security|permission denied/.test(m)) return "이 작업을 할 권한이 없어요.";
  if (/fetch|network/i.test(m)) return "인터넷 연결을 확인하고 다시 시도해 주세요.";
  return /[가-힣]/.test(m) ? m : "처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
}

/** 초대받지 않았거나 정지된 계정이면 null */
export async function loadBase(uid: string): Promise<Base | null> {
  const [members, roles, companies, stores, mc, ms] = await Promise.all([
    db.from("members").select("id,name,role_id,is_admin,active").order("created_at"), db.from("roles").select("*").order("rank"),
    db.from("companies").select("*").order("sort"), db.from("stores").select("id,company_id,name,sort,active").order("sort"),
    db.from("member_companies").select("*"), db.from("member_stores").select("*"),
  ]);
  const list = ok(members) as Member[], me = list.find((m) => m.id === uid), rs = ok(roles) as Role[], role = rs.find((r) => r.id === me?.role_id);
  if (!me || !role) return null;
  return { me, role, roles: rs, members: list, companies: ok(companies), stores: ok(stores), memberCompanies: ok(mc), memberStores: ok(ms) } as Base;
}
/** 데이터베이스가 취소·변경·시험 알림을 받을 준비가 됐는지. 어플이 먼저 올라간 동안에는 그 단추를 감춘다 */
export const server = { cancel: false, /** 업무에 사진·링크 붙이기 */ clip: false };
export async function loadTasks() {
  const [l, k, c] = await Promise.all([db.rpc("task_summaries"), db.rpc("task_clip_counts"), db.from("tasks").select("id").not("cancelled_at", "is", null).order("id", { ascending: false }).limit(500)]);
  server.cancel = !!DEMO || !c.error; server.clip = !!DEMO || !k.error;
  const clips = new Map(((k.data ?? []) as { task_id: number; pics: number; links: number }[]).map((x) => [x.task_id, x]));
  const off = new Set((c.data ?? []).map((x) => x.id as number));   // 취소 표시는 못 읽어도 업무는 보인다
  return (ok(l) as Task[]).map((t) => { const x = clips.get(t.id); return { ...t, ...(off.has(t.id) && { cancelled: true }), ...(x && { pics: x.pics, links: x.links }) }; });
}
const toBrief = (b: (Omit<Brief, "items"> & { form: { items?: MenuItem[] } }) | null): Brief | null => { if (!b) return null; const { items = [], ...form } = b.form as Record<string, string> & { items?: MenuItem[] }; return { ...b, form: form as Record<string, string>, items }; };
export async function loadDetail(id: number): Promise<Detail> {
  const [n, b, v, m, p, s, h] = await Promise.all([
    db.from("task_notes").select("memo").eq("task_id", id).maybeSingle(), db.from("design_briefs").select("used_for,size,copy,form").eq("task_id", id).maybeSingle(),
    db.from("design_versions").select("id,no,path,uploaded_by,created_at").eq("task_id", id).order("no", { ascending: false }),
    db.from("messages").select("id,channel,author,body,created_at").eq("task_id", id).order("id"),
    db.from("design_photos").select("id,slot,path,caption,added_by,created_at").eq("task_id", id).order("id"),
    db.from("task_steps").select("id,author,status,body,created_at").eq("task_id", id).order("id"),
    db.from("shoot_plans").select("*").eq("task_id", id).maybeSingle(),
  ]);
  return { memo: (ok(n) as { memo: string } | null)?.memo ?? "", brief: toBrief(ok(b) as (Omit<Brief, "items"> & { form: { items?: MenuItem[] } }) | null), versions: ok(v) as Version[], photos: ok(p) as Photo[], messages: ok(m) as Message[], steps: ok(s) as Step[], shoot: ok(h) as ShootPlan | null };
}
export async function markRead(id: number) { ok(await db.rpc("read_task", { p_task: id })); }
export const saveTask = async (p: object) => ok(await db.rpc("save_task", { p })) as number;
async function touch(q: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  if (!ok(await q).length) throw new Error("이 작업을 할 권한이 없어요.");
}
export const patchTask = (id: number, p: Partial<Pick<Task, "status" | "shared" | "assignee">>) => touch(db.from("tasks").update(p).eq("id", id).select("id"));
export async function cancelTask(p_id: number) { ok(await db.rpc("cancel_task", { p_id })); }
export async function restoreTask(p_id: number) { ok(await db.rpc("restore_task", { p_id })); }
/** 마감, 촬영·방문 시각, 담당만 바꾼다 */
export async function moveTask(p_id: number, p_due: string | null, p_visit: string | null, p_assignee: string | null) { ok(await db.rpc("move_task", { p_id, p_due, p_visit, p_assignee })); }
/** 업무에 붙인 사진·파일(path)이나 링크(url) */
export type Clip = { id: number; path: string | null; name: string; img: boolean; url: string | null; added_by: string; created_at: string };
export const loadClips = async (id: number) => ok(await db.from("task_clips").select("id,path,name,img,url,added_by,created_at").eq("task_id", id).order("id")) as Clip[];
export async function clipFile(task: number, uid: string, file: File) {
  const f = await uploadFile(`task/${task}`, uid, file), r = await db.from("task_clips").insert({ task_id: task, ...f });
  if (r.error) { await removeFile(f.path); ok(r); } return f;
}
export async function clipLink(task_id: number, url: string) { const r = await db.from("task_clips").insert({ task_id, url }); if (r.error?.code !== "23505") ok(r); }
export async function unclip(c: Pick<Clip, "id" | "path">) { await touch(db.from("task_clips").delete().eq("id", c.id).select("id")); if (c.path) await removeFile(c.path); }
export const removeTask = (id: number) => touch(db.from("tasks").delete().eq("id", id).select("id"));
/** 업무·보고·비용의 대표 승인. status 0 대기, 1 승인, 2 반려. 이유는 요청한 사람과 담당자, 대표에게만 온다 */
export type Approval = { kind: "task" | "report" | "cost"; ref: number; status: number; asked_by: string; asked_at: string; decided_at: string | null; reason: string; store_id: string | null; company_id: string | null; title: string };
export const loadApprovals = async () => ok(await db.rpc("approval_list")) as Approval[];
export async function askApproval(p_kind: Approval["kind"], p_ref: number) { ok(await db.rpc("ask_approval", { p_kind, p_ref })); }
export async function decideApproval(p_kind: Approval["kind"], p_ref: number, p_ok: boolean | null, p_reason = "") { ok(await db.rpc("decide_approval", { p_kind, p_ref, p_ok, p_reason })); }
/** 답이 오기 전의 승인 요청을 거둔다. 비용은 적은 금액도 함께 빠진다 */
export async function cancelApproval(p_kind: Approval["kind"], p_ref: number) { ok(await db.rpc("cancel_approval", { p_kind, p_ref })); }
/** 업무를 맡길 수 있는 본사 사람과 담당 회사. 매장에는 자기 회사를 맡은 디자이너만 온다 */
export type Doer = { member_id: string; companies: string[] };
export const taskDoers = async () => ok(await db.rpc("task_doers")) as Doer[];
export const setCost = (id: number, status: number) => touch(db.from("task_costs").update({ status }).eq("task_id", id).select("task_id"));
/** 내가 지시·요청을 보낼 수 있는 사람과 그 사람의 매장·회사 */
export type Target = { member_id: string; role_id: string; stores: string[]; companies: string[] };
export const orderTargets = async () => ok(await db.rpc("order_targets")) as Target[];
export type To = { store_id: string | null; company_id: string | null; assignee: string | null };
export const sendOrder = async (p: { title: string; due: string | null; body: string; to: To[] }) => ok(await db.rpc("send_order", { p })) as number[];
export async function stepTask(p_task: number, p_status: number, p_body: string) { ok(await db.rpc("step_task", { p_task, p_status, p_body })); }
export async function send(task_id: number, channel: Channel, body: string) { ok(await db.from("messages").insert({ task_id, channel, body })); }

/** 휴대폰 사진도 가볍게 JPEG로 줄인다 */
export async function shrink(file: File, side: number, quality: number) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("이미지 파일만 올릴 수 있어요. (JPG, PNG)"); });
  const s = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("이미지를 읽지 못했어요."))), "image/jpeg", quality));
}
export async function uploadDesign(task: number, file: File) {
  const blob = await shrink(file, 2000, 0.88);
  const path = `${task}/${crypto.randomUUID()}.jpg`;
  ok(await db.storage.from("designs").upload(path, blob, { contentType: "image/jpeg" }));
  ok(await db.from("design_versions").insert({ task_id: task, path }));
}
/** 아직 열어보지 않은 메뉴 변경·특이사항 업무 번호 (디자인과 마케터) */
/** 디자인 업무마다 고른 제작물 종류 */
export const loadMakes = async () => Object.fromEntries((ok(await db.from("design_briefs").select("task_id,make:form->>make").not("form->>make", "is", null).order("task_id", { ascending: false })) as { task_id: number; make: string }[]).map((x) => [x.task_id, x.make])) as Record<number, string>;
export const loadChanges = async () => ok(await db.rpc("unseen_changes")) as number[];
/** 업무·보고·리뷰에 붙는 확인·이모티콘·중요 표시 요약. ref는 번호나 '매장:날짜' */
export type Note = { kind: "task" | "report" | "voc"; ref: string; store_id: string | null; day: string | null; part: Part | null; seen: number; emojis: string[]; fresh: boolean; star: boolean };
export const loadNotes = async () => new Map((ok(await db.rpc("item_notes").limit(3000)) as Note[]).map((n) => [`${n.kind}:${n.ref}`, n]));
/** 볼 수 있는 사람마다 본 때. 아직 안 봤으면 seen_at이 비어 있다 */
export type Person = { member_id: string; seen_at: string | null; emoji: string };
export const itemPeople = async (p_kind: Note["kind"], p_ref: string) => ok(await db.rpc("item_people", { p_kind, p_ref })) as Person[];
export async function markItem(p_kind: Note["kind"], p_ref: string) { ok(await db.rpc("mark_item", { p_kind, p_ref })); }
export async function cheerItem(p_kind: Note["kind"], p_ref: string, p_emoji: string) { ok(await db.rpc("cheer_item", { p_kind, p_ref, p_emoji })); }
export async function starItem(p_kind: Note["kind"], p_ref: string, p_on: boolean) { ok(await db.rpc("star_item", { p_kind, p_ref, p_on })); }
export const saveMenu = async (p_task: number, p_items: MenuItem[]) => { ok(await db.rpc("save_menu", { p_task, p_items })); };
/** 매장이 화면에서 본 내용 그대로일 때만 확인으로 남는다 */
export const checkMenu = async (p_task: number, p_items: MenuItem[]) => { ok(await db.rpc("check_menu", { p_task, p_items })); };
export type MenuCheck = { member_id: string | null; checked_at: string | null; may: boolean; fix: boolean };
export const loadCheck = async (p_task: number) => (ok(await db.rpc("menu_check", { p_task })) as MenuCheck[])[0] ?? null;
const describeUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/describe`;
/** AI 설명이 켜져 있는지. 준비되지 않았으면 false */
export const aiOn = () => net(describeUrl, { headers: { apikey: import.meta.env.VITE_SUPABASE_KEY } }).then(async (r) => r.ok && ((await r.json()) as { on: boolean }).on, () => false);
export async function describe(task: number, name: string, ing: string): Promise<Pick<MenuItem, "desc" | Lang>> {
  const token = (await db.auth.getSession()).data.session?.access_token ?? "";
  const r = await net(describeUrl, { method: "POST", headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ task, name, ing }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "설명을 만들지 못했어요.");
  return j;
}
/** 나만 보는 메모 */
export const saveMemo = async (task_id: number, memo: string) => { ok(await db.from("task_notes").upsert({ task_id, memo }, { onConflict: "task_id,member_id" })); };
export const saveForm = (task: number, form: Record<string, string>, items: MenuItem[]) => touch(db.from("design_briefs").update({ form: { ...form, ...(items.length && { items }) } }).eq("task_id", task).select("task_id"));
/** 인쇄물에도 쓰므로 대화 사진보다 크게 남긴다 */
export async function addPhoto(task: number, uid: string, file: File, slot: "food" | "ref", caption = "") {
  const blob = await shrink(file, 2400, 0.88), path = `${task}/p-${uid}-${crypto.randomUUID()}.jpg`;
  ok(await db.storage.from("designs").upload(path, blob, { contentType: "image/jpeg" }));
  const r = await db.from("design_photos").insert({ task_id: task, path, slot, caption });
  if (r.error) { await db.storage.from("designs").remove([path]); ok(r); }
}
export const captionPhoto = (id: number, caption: string) => touch(db.from("design_photos").update({ caption }).eq("id", id).select("id"));
export async function removePhoto(id: number, path: string) { await db.storage.from("designs").remove([path]); await touch(db.from("design_photos").delete().eq("id", id).select("id")); }
const urls = new Map<string, { url: string; till: number }>();
export async function imageUrl(path: string, bucket = "designs") {
  if (path.startsWith("data:")) return path;
  const hit = urls.get(path);
  if (hit && hit.till > Date.now()) return hit.url;
  const { signedUrl } = ok(await db.storage.from(bucket).createSignedUrl(path, 3600)) as { signedUrl: string };
  urls.set(path, { url: signedUrl, till: Date.now() + 50 * 60e3 });
  return signedUrl;
}

async function account(body: object, token?: string) {
  const r = await net(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/join`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_KEY, ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "처리하지 못했어요.");
  return j;
}
export const join = (body: { code: string; email?: string; phone?: string; password?: string }): Promise<{ name?: string; role?: string; reset?: boolean; email?: string }> => account(body);
export type SignupOptions = { companies: { id: string; name: string }[]; stores: { id: string; name: string; company_id: string }[]; roles: { id: string; name: string; side: "hq" | "store" }[] };
export const signupOptions = (): Promise<SignupOptions> => account({ action: "options" });
export const signUp = (p: { name: string; phone: string; email: string; password: string; company: string; store: string; role: string; title: string }): Promise<{ email: string }> => account({ action: "signup", ...p });
export async function changeEmail(email: string, password: string) {
  await account({ action: "email", email, password }, (await db.auth.getSession()).data.session?.access_token);
  await db.auth.refreshSession();
}
export type Signup = { user_id: string; name: string; email: string; phone: string; company_id: string; store_id: string | null; role_id: string; title: string; created_at: string };
export const mySignup = async () => ok(await db.rpc("my_signup")) as { name: string; place: string; role: string } | null;
export const loadSignups = async () => ok(await db.rpc("signups_waiting")) as Signup[];
export const approve = async (p: { p_user: string; p_name: string; p_role: string; p_companies: string[]; p_stores: string[]; p_admin: boolean }) => { ok(await db.rpc("approve_signup", p)); };
export const reject = async (p_user: string) => { ok(await db.rpc("reject_signup", { p_user })); };
export type Card = { member_id: string; email: string; phone: string; title: string };
export const loadCards = async () => ok(await db.rpc("member_cards")) as Card[];
export const saveMyInfo = async (p_phone: string, p_title: string) => { ok(await db.rpc("save_my_info", { p_phone, p_title })); };
export const invite = async (p: { p_name: string; p_role: string; p_companies: string[]; p_stores: string[]; p_admin: boolean }) => ok(await db.rpc("create_invite", p)) as string;
export const resetCode = async (p_member: string) => ok(await db.rpc("create_reset", { p_member })) as string;
export async function setActive(p_member: string, p_active: boolean) { ok(await db.rpc("set_member_active", { p_member, p_active })); }
export async function updateMember(p: { p_member: string; p_name: string; p_role: string; p_companies: string[]; p_stores: string[] }) { ok(await db.rpc("update_member", p)); }


// ── 파일 ─────────────────────────────────────────────
export type Attached = { path: string; name: string; img: boolean };
/** 사진은 줄이고 나머지는 그대로 올린다. dir는 room/<방>, store/<매장>, work/<나>, task/<업무> */
export async function uploadFile(dir: string, uid: string, file: File): Promise<Attached> {
  const small = /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) ? await shrink(file, 1600, 0.8).catch(() => null) : null;
  if (!small && file.size > 20 * 1024 * 1024) throw new Error("파일은 20MB까지 보낼 수 있어요.");
  if (DEMO && small) return { path: await new Promise<string>((go) => { const x = new FileReader(); x.onload = () => go(String(x.result)); x.readAsDataURL(small); }), name: file.name, img: true };   // 예시에서는 이 창에만 남는다
  const ext = small ? "jpg" : (/\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1] ?? "bin").toLowerCase(), path = `${dir}/${uid}/${crypto.randomUUID()}.${ext}`;
  ok(await db.storage.from("files").upload(path, small ?? file, { contentType: small ? "image/jpeg" : file.type || "application/octet-stream" }));
  return { path, name: file.name.slice(-200), img: !!small };
}
export const removeFile = async (path: string) => { if (!DEMO) await db.storage.from("files").remove([path]); };
export async function downloadUrl(f: Attached) { return (ok(await db.storage.from("files").createSignedUrl(f.path, 300, { download: f.name })) as { signedUrl: string }).signedUrl; }

// ── 대화방 ───────────────────────────────────────────
export type Room = {
  id: string; kind: "notice" | "hq" | "company" | "store" | "group" | "dm"; name: string; company_id: string | null; store_id: string | null; created_by: string | null; peer: string | null; muted: boolean;
  last_body: string | null; last_author: string | null; last_at: string | null; last_file: boolean; last_image: boolean; last_deleted: boolean; unread: number; pinned: boolean; hidden: boolean; /** 내가 마지막으로 읽은 때 */ read_at: string | null;
};
export type Quote = { id: number; author: string; body: string; file_name: string | null; is_image: boolean; deleted: boolean };
export type Post = Quote & { file_path: string | null; created_at: string; edited_at: string | null; reply_to: number | null; reply: Quote | null; reactions: { member_id: string; emoji: string }[] };
/** since: 이 방의 글이 보이기 시작한 때 */
export type Seat = { member_id: string; read_at: string | null; since: string };
export async function loadRooms() {
  const [l, p] = await Promise.all([db.rpc("room_summaries"), db.from("room_reads").select("room_id,read_at,pinned,hidden_at")]);
  const pref = new Map((ok(p) as { room_id: string; read_at: string | null; pinned: boolean; hidden_at: string | null }[]).map((x) => [x.room_id, x]));
  return (ok(l) as Room[]).map((r) => { const x = pref.get(r.id); return { ...r, read_at: x?.read_at ?? null, pinned: !!x?.pinned, hidden: !!x?.hidden_at && (r.last_at ?? "") <= x.hidden_at }; });
}
const POST = "id,author,body,file_path,file_name,is_image,deleted,created_at,edited_at,reply_to,reply:reply_to(id,author,body,file_name,is_image,deleted),reactions:post_reactions(member_id,emoji)";
const posts = () => db.from("room_posts").select(POST);
/** 최근 것부터 한 묶음. before를 주면 그 앞의 대화 */
export async function loadPosts(room: string, before?: number, n = 50) {
  let q = posts().eq("room_id", room).order("id", { ascending: false }).limit(n);
  if (before) q = q.lt("id", before);
  return (ok(await q) as unknown as Post[]).reverse();
}
/** 찾은 메시지로 갈 때: 그 글부터 before 앞까지 모두 */
export async function loadBetween(room: string, from: number, before: number) {
  const out: Post[] = [];
  for (let at = from; ;) {
    const l = ok(await posts().eq("room_id", room).gte("id", at).lt("id", before).order("id").limit(500)) as unknown as Post[];
    out.push(...l); if (l.length < 500) return out;
    at = l[l.length - 1].id + 1;
  }
}
export async function findPosts(room: string, word: string) {
  const w = `"%${word.replace(/[\\%_]/g, "\\$&").replace(/[\\"]/g, "\\$&")}%"`;
  return ok(await posts().eq("room_id", room).eq("deleted", false).or(`body.ilike.${w},file_name.ilike.${w}`).order("id", { ascending: false }).limit(50)) as unknown as Post[];
}
/** 누군가를 부른 글(@·#). 볼 수 있는 방에서 최근 60일, 나를 불렀는지는 화면이 가린다 */
export const loadCalls = async (since: string) => ok(await db.from("room_posts").select("id,room_id,author,body,created_at").eq("deleted", false).gte("created_at", since).or("body.ilike.%@%,body.ilike.%#%").order("id", { ascending: false }).limit(1000)) as Call[];
export type Call = { id: number; room_id: string; author: string; body: string; created_at: string };
export const roomFiles = async (room: string) => ok(await posts().eq("room_id", room).eq("deleted", false).not("file_path", "is", null).order("id", { ascending: false }).limit(200)) as unknown as Post[];
export const loadSeats = async (p_room: string) => ok(await db.rpc("room_seats", { p_room })) as Seat[];
export async function sendPost(room_id: string, body: string, f?: Attached, reply_to?: number) { ok(await db.from("room_posts").insert({ room_id, body, ...(reply_to && { reply_to }), ...(f && { file_path: f.path, file_name: f.name, is_image: f.img }) })); }
export async function editPost(p_post: number, p_body: string) { ok(await db.rpc("edit_post", { p_post, p_body })); }
export async function react(p_post: number, p_emoji: string) { ok(await db.rpc("react", { p_post, p_emoji })); }
export async function unsend(p: Post) { ok(await db.rpc("unsend", { p_post: p.id })); if (p.file_path) await removeFile(p.file_path); }
export async function renameRoom(p_room: string, p_name: string) { ok(await db.rpc("rename_room", { p_room, p_name })); }
export async function removeRoom(p_room: string) { ok(await db.rpc("remove_room", { p_room })); }
export const removedRooms = async () => ok(await db.rpc("removed_rooms")) as Pick<Room, "id" | "kind" | "name" | "company_id" | "store_id">[];
export async function restoreRoom(p_room: string) { ok(await db.rpc("restore_room", { p_room })); }
export async function setRoomPref(r: Room, p: { pinned?: boolean; hidden?: boolean }) { ok(await db.rpc("set_room_pref", { p_room: r.id, p_pinned: p.pinned ?? r.pinned, p_hidden: p.hidden ?? false })); }
export type Folder = { id: string; name: string; rooms: string[] };
export const loadFolders = async () => (ok(await db.from("room_folders").select("id,name,items:room_folder_items(room_id)").order("created_at")) as { id: string; name: string; items: { room_id: string }[] }[]).map((f) => ({ id: f.id, name: f.name, rooms: f.items.map((x) => x.room_id) }));
export async function saveFolder(p_id: string | null, p_name: string, p_rooms: string[]) { return ok(await db.rpc("save_folder", { p_id, p_name, p_rooms })) as string; }
export async function dropFolder(p_id: string) { ok(await db.rpc("drop_folder", { p_id })); }
export async function readRoom(p_room: string) { ok(await db.rpc("read_room", { p_room })); }
export async function muteRoom(p_room: string, p_muted: boolean) { ok(await db.rpc("mute_room", { p_room, p_muted })); }
export async function leaveRoom(p_room: string) { ok(await db.rpc("leave_room", { p_room })); }
export async function addToRoom(p_room: string, p_members: string[]) { ok(await db.rpc("add_to_room", { p_room, p_members })); }
export const startDm = async (p_member: string) => ok(await db.rpc("start_dm", { p_member })) as string;
export const createRoom = async (p_name: string, p_members: string[]) => ok(await db.rpc("create_room", { p_name, p_members })) as string;

// ── 보고 ─────────────────────────────────────────────
export type Part = "hall" | "kitchen" | "work";
export type Item = { t: string; done?: boolean; /** 어떻게 됐는지 */ n?: string; /** 붙인 사진·파일. 파일은 그날 보고의 files에 있고 여기에는 path만 */ f?: string[]; /** 붙인 링크 */ l?: string[] };
export type ReportDetail = { [k: string]: unknown; items?: Item[]; /** 매장 보고 글 전체. 이것이 있으면 voc에는 목록에 보일 한 줄만 있다 */ text?: string; /** 붙인 링크 주소 */ links?: string[]; /** 본사 보고: 어느 회사 보고인지 */ co?: string; foreign?: Record<string, number> };
export type ReportRow = {
  id: number; part: Part; store_id: string | null; day: string; author: string; sales: number | null; teams: number | null; foreign_teams: number | null; purchase: number | null; last_week: number | null; month_sales: number | null; month_purchase: number | null;
  line: string; items: number | null; done: number | null; files: number; comments: number; last_comment: string | null; checked: boolean; checks: number; created_at: string;
};
export type Report = { id: number; part: Part; store_id: string | null; day: string; author: string; sales: number | null; teams: number | null; foreign_teams: number | null; purchase: number | null; detail: ReportDetail; files: Attached[]; created_at: string; updated_at: string };
export type Comment = { id: number; author: string; body: string; created_at: string };
const REPORT = "id,part,store_id,day,author,sales,teams,foreign_teams,purchase,detail,files,created_at,updated_at";
export const loadDay = async (p_day: string) => ok(await db.rpc("report_day", { p_day })) as ReportRow[];
/** 매출과 예약 숫자. 홀 보고에 적은 값이고, 매출이 비어 있으면 아직 쓰는 중인 보고다 */
export type Numbers = { id: number; store_id: string; day: string; sales: number | null; teams: number | null; detail: ReportDetail; updated_at: string };
export const loadNumbers = async (days: string[]) => ok(await db.from("reports").select("id,store_id,day,sales,teams,detail,updated_at").eq("part", "hall").in("day", days)) as Numbers[];
/** 주방 보고에 적은 하루 사입비 */
export type Buy = { store_id: string; day: string; purchase: number };
export const loadBuys = async (days: string[]) => ok(await db.from("reports").select("store_id,day,purchase").eq("part", "kitchen").in("day", days).not("purchase", "is", null)) as Buy[];
/** 매장의 달 목표. 데이터베이스가 준비되기 전에는 비어 있다 */
export type Goal = { store_id: string; month: string; sales: number; buy_pct: number | null };
export const loadGoals = async (month: string) => ((await db.from("store_goals").select("store_id,month,sales,buy_pct").eq("month", month)).data ?? []) as Goal[];
export async function saveGoal(p_store: string, p_month: string, p_sales: number | null, p_buy: number | null) { ok(await db.rpc("save_goal", { p_store, p_month, p_sales, p_buy })); }
export async function loadReport(id: number) {
  const [r, c, k] = await Promise.all([db.from("reports").select(REPORT).eq("id", id).maybeSingle(), db.from("report_comments").select("id,author,body,created_at").eq("report_id", id).order("id"), db.from("report_checks").select("member_id").eq("report_id", id)]);
  const report = ok(r) as Report | null;
  return report && { report, comments: ok(c) as Comment[], checks: (ok(k) as { member_id: string }[]).map((x) => x.member_id) };
}
export const findReport = async (part: Part, day: string, store: string) => ok(await db.from("reports").select(REPORT).eq("part", part).eq("day", day).eq("store_id", store).maybeSingle()) as Report | null;
/** 내 하루 본사 보고들. 회사마다 하나까지 있을 수 있다 */
export const myWorks = async (uid: string, day: string) => ok(await db.from("reports").select(REPORT).eq("part", "work").eq("author", uid).eq("day", day).order("id")) as Report[];
const holder = (l: Report[]) => l.find((x) => x.detail.items?.length) ?? l.find((x) => !x.detail.co) ?? l[0] ?? null;
/** 할 일이 담긴 보고. before면 그 날보다 앞의 가장 최근 것 */
export async function myWork(uid: string, day: string, before = false) {
  if (!before) return holder(await myWorks(uid, day));
  const l = ok(await db.from("reports").select(REPORT).eq("part", "work").eq("author", uid).lt("day", day).order("day", { ascending: false }).limit(4)) as Report[]; return holder(l.filter((x) => x.day === l[0].day));
}
/** 이 회사 보고. 아직 회사를 안 적은 것(할 일만 적은 것)이 있으면 그것을 잇는다. 데이터베이스가 준비되기 전에는 하루에 하나뿐이다 */
export async function workFor(uid: string, day: string, co: string) { const l = await myWorks(uid, day); return { mine: l.find((x) => (x.detail.co ?? "") === co) ?? l.find((x) => !x.detail.co) ?? (server.clip ? null : l[0] ?? null), items: holder(l)?.detail.items ?? [] }; }
/** 한 사람이 쓴 보고, 최근 것부터 */
export const loadBy = async (uid: string, n: number) => ok(await db.from("reports").select(REPORT).eq("author", uid).order("day", { ascending: false }).order("id", { ascending: false }).limit(n)) as Report[];
export async function saveReport(id: number | null, key: { part: Part; day: string; store_id?: string }, v: Partial<Pick<Report, "sales" | "teams" | "foreign_teams" | "purchase" | "detail" | "files">>) {
  if (id) { await touch(db.from("reports").update(v).eq("id", id).select("id")); return id; }
  const r = await db.from("reports").insert({ ...key, ...v }).select("id").single();
  if (r.error?.code === "23505") throw new Error("이 날 보고가 이미 있어요. 창을 닫고 다시 열어주세요.");
  return (ok(r) as { id: number }).id;
}
/** 쓰다 만 보고. 이 기기에는 바로, 서버에는 잠깐 쉴 때 저장해서 다른 기기에서도 이어 쓴다. own은 사람이 직접 고친 숫자라 글에서 다시 읽지 않는다 */
export type Draft = { key: string; at: string; body: { text: string; n: Record<string, string>; own: string[]; files: Attached[]; links?: string[] } };
type Local = Draft & { /** 서버에도 올라간 것. 서버에서 사라졌으면 다른 기기에서 올렸거나 버린 것이다 */ sent?: boolean };
const draftHome = (uid: string) => `draft|${uid}|`;
const localDrafts = (uid: string): Local[] => { try { return Object.keys(localStorage).filter((k) => k.startsWith(draftHome(uid))).map((k) => JSON.parse(localStorage.getItem(k)!) as Local); } catch { return []; } };
const putLocal = (uid: string, d: Local) => { try { localStorage.setItem(draftHome(uid) + d.key, JSON.stringify(d)); } catch { /* 저장이 막혀도 이번 화면에서는 쓸 수 있다 */ } };
const dropLocal = (uid: string, key: string) => { try { localStorage.removeItem(draftHome(uid) + key); } catch { /* 없어도 된다 */ } };
/** 예전 방식으로 이 기기에 남아 있던 초안을 새 이름으로 옮긴다 */
const moveOld = (uid: string) => { try { Object.keys(localStorage).filter((k) => k.startsWith(`report2|${uid}|`)).forEach((k) => { const [, , store, part, day] = k.split("|"), v = JSON.parse(localStorage.getItem(k)!) as Draft["body"]; localStorage.removeItem(k); if (v.text?.trim() || v.files?.length) putLocal(uid, { key: `${part}|${store}|${day}`, at: new Date().toISOString(), body: { ...v, files: v.files ?? [], n: v.n ?? {}, own: v.own ?? [] } }); }); } catch { /* 옮기지 못하면 새로 쓴다 */ } };
export async function loadDrafts(uid: string): Promise<Draft[]> {
  moveOld(uid); const r = await db.from("report_drafts").select("key,body,at"), far = (r.data ?? []) as Draft[], out = new Map(far.map((d) => [d.key, d]));
  for (const d of localDrafts(uid)) { if (d.sent && !r.error && !out.has(d.key)) dropLocal(uid, d.key); else if (!out.has(d.key) || +new Date(d.at) > +new Date(out.get(d.key)!.at)) out.set(d.key, d); }
  return [...out.values()].sort((x, y) => +new Date(y.at) - +new Date(x.at));
}
/** far가 참이면 서버에도 저장하고, 서버에 남았는지 돌려준다 */
export async function keepDraft(uid: string, key: string, body: Draft["body"], far: boolean) {
  const at = new Date().toISOString(); putLocal(uid, { key, at, body }); if (!far) return false;
  const r = await db.rpc("save_draft", { p_key: key, p_body: body, p_at: at }); if (r.error) return false;
  const now = localDrafts(uid).find((d) => d.key === key); if (now?.at === at) putLocal(uid, { ...now, sent: true });
  return true;
}
export async function dropDraft(uid: string, key: string) { dropLocal(uid, key); await db.rpc("save_draft", { p_key: key, p_body: null, p_at: new Date().toISOString() }); }
/** 여러 날의 보고를 내용까지 한꺼번에 */
export const loadReports = async (days: string[]) => ok(await db.from("reports").select(REPORT).in("day", days)) as Report[];
export async function commentReport(report_id: number, body: string) { ok(await db.from("report_comments").insert({ report_id, body })); }

// ── 지출 ─────────────────────────────────────────────
export type Expense = {
  id: number; company_id: string; store_id: string | null; day: string; part: string; pay_by: "card" | "easy" | "transfer"; category: string; payee: string; memo: string; amount: number; account: string; files: Attached[];
  status: number; reply: string; created_by: string; created_at: string; paid_by: string | null; paid_at: string | null;
};
/** 그 달의 지출. 입금이 안 끝난 요청은 달이 지나도 함께 온다 */
export const loadExpenses = async (month: string, next: string) => ok(await db.from("expenses").select("*").or(`and(day.gte.${month}-01,day.lt.${next}-01),and(pay_by.eq.transfer,status.neq.1)`).order("day", { ascending: false }).order("id", { ascending: false }).limit(1000)) as Expense[];
export const loadExpense = async (id: number) => ok(await db.from("expenses").select("*").eq("id", id).maybeSingle()) as Expense | null;
export type Waiting = Pick<Expense, "id" | "company_id" | "store_id" | "amount" | "status" | "created_by" | "payee">;
export const loadWaiting = async () => ok(await db.from("expenses").select("id,company_id,store_id,amount,status,created_by,payee").eq("pay_by", "transfer").neq("status", 1).order("id").limit(1000)) as Waiting[];
export type ExpenseInput = Pick<Expense, "company_id" | "store_id" | "day" | "part" | "pay_by" | "category" | "payee" | "memo" | "amount" | "account" | "files">;
export async function saveExpense(id: number | null, v: ExpenseInput) {
  const { company_id, store_id, ...rest } = v;
  if (id) await touch(db.from("expenses").update(rest).eq("id", id).select("id")); else ok(await db.from("expenses").insert({ company_id, store_id, ...rest }));
}
export const settle = (id: number, status: number, reply = "") => touch(db.from("expenses").update({ status, reply }).eq("id", id).select("id"));
export const removeExpense = (id: number) => touch(db.from("expenses").delete().eq("id", id).select("id"));

// ── 휴대폰 알림 ───────────────────────────────────────
export const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** 이 기기를 로그인한 사람의 알림 기기로 등록한다. 허용한 뒤에 부른다 */
export async function registerPush() {
  const reg = await navigator.serviceWorker.register("./sw.js"); await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const r = await net(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/push`, { headers: { apikey: import.meta.env.VITE_SUPABASE_KEY } });
    if (!r.ok) throw new Error("알림을 켜지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: ((await r.json()) as { key: string }).key });
  }
  const j = sub.toJSON();
  ok(await db.rpc("save_push", { p_endpoint: sub.endpoint, p_p256dh: j.keys!.p256dh, p_auth: j.keys!.auth }));
}
/** 내 기기들로 시험 알림을 보낸다. 보낸 기기 수를 돌려준다 */
export async function pingMe() { return ok(await db.rpc("ping_me")) as number; }
/** 로그아웃하면 이 기기로 더는 알림이 오지 않게 한다 */
/** 이 기기의 알림을 끈다. 다른 기기는 그대로 온다 */
export async function stopPush() {
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (!sub) return;
  ok(await db.rpc("stop_push", { p_endpoint: sub.endpoint })); await sub.unsubscribe();
}
/** 지금 비밀번호가 맞는지 다시 로그인해서 확인한 뒤 바꾼다 */
export async function changePassword(now: string, next: string) {
  if (DEMO) throw new Error(DEMO_NO);
  const email = (await db.auth.getUser()).data.user?.email ?? "", r = await db.auth.signInWithPassword({ email, password: now });
  if (r.error) throw new Error(/invalid/i.test(r.error.message) ? "지금 비밀번호가 맞지 않아요." : r.error.message);
  const s = await db.auth.updateUser({ password: next });
  if (s.error) throw new Error(/different/i.test(s.error.message) ? "지금과 다른 비밀번호를 적어주세요." : s.error.message);
}
export async function signOut() {
  if (DEMO) return leaveDemo();
  try {
    const sub = canPush() && Notification.permission === "granted" ? await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null;
    if (sub) { await db.rpc("stop_push", { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
  } catch { /* 알림 정리에 실패해도 로그아웃은 한다 */ }
  await db.auth.signOut({ scope: "local" });
}

export type Topic = "tasks" | "rooms" | "reports" | "spend" | "notes";
const TOPICS: Record<Topic, string[]> = { tasks: ["tasks", "messages", "task_costs", "design_versions", "design_briefs", "task_steps", "approvals", "shoot_plans"], rooms: ["room_posts", "post_reactions", "rooms"], reports: ["reports", "report_comments"], spend: ["expenses"], notes: ["item_marks", "voc_posts", "events", "my_notes", "finals", "final_notes", "final_people"] };
export function watch(onChange: (t: Topic) => void, onBack: () => void) {
  if (DEMO) return () => {};
  const timers = new Map<Topic, ReturnType<typeof setTimeout>>(), ch = db.channel("work");
  for (const topic of Object.keys(TOPICS) as Topic[]) for (const table of TOPICS[topic])
    ch.on("postgres_changes", { event: "*", schema: "public", table }, () => { clearTimeout(timers.get(topic)); timers.set(topic, setTimeout(() => onChange(topic), 400)); });
  ch.subscribe();
  const back = () => document.visibilityState === "visible" && onBack();
  document.addEventListener("visibilitychange", back);
  return () => { timers.forEach(clearTimeout); document.removeEventListener("visibilitychange", back); void db.removeChannel(ch); };
}

// ── 지점 현황: 예약·리뷰·본사가 적은 매출·날씨 ─────────────────
export type BoardKind = "book" | "voc" | "sales" | "weather";
export type Board<T = Record<string, unknown>> = { store_id: string | null; day: string; kind: BoardKind; data: T; updated_by: string; updated_at: string };
/** 직원·알바는 예약을 연락처 없이 따로 받는다 (서버가 원본을 막는다) */
export const loadBoards = async (days: string[], kinds: BoardKind[]) => {
  const [l, mine] = await Promise.all([db.from("boards").select("store_id,day,kind,data,updated_by,updated_at").in("day", days).in("kind", kinds), kinds.includes("book") ? db.rpc("my_books", { p_days: days }) : null]);
  return [...(ok(l) as Board[]), ...(mine ? (ok(mine) as Board[]) : [])];
};
/** 오전·오후 날씨. w 하늘 상태, t 평균 기온, h 비나 눈이 온 시간 수 */
export type Half = { w: "clear" | "partly" | "cloudy" | "fog" | "rain" | "snow" | "sleet"; t: number; h: number };
export type Sky = Record<string, { am?: Half; pm?: Half }>;
const skies = new Map<string, { sky: Sky; till: number }>();
/** 날짜마다 관측소별 날씨. 곁들이는 정보라 못 읽으면 빈 채로 둔다 */
export async function loadSky(days: string[]): Promise<Record<string, Sky>> {
  const miss = days.filter((d) => !((skies.get(d)?.till ?? 0) > Date.now()));
  if (miss.length) try {
    const token = (await db.auth.getSession()).data.session?.access_token ?? "";
    const r = await net(`${APP_URL}/functions/v1/weather`, { method: "POST", headers: { "Content-Type": "application/json", apikey: APP_KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ days: miss }) });
    if (r.ok) { const j = (await r.json()) as Record<string, Sky>; for (const d of miss) skies.set(d, { sky: j[d] ?? {}, till: Date.now() + 20 * 60e3 }); }
  } catch { /* 다음에 화면을 열 때 다시 묻는다 */ }
  return Object.fromEntries(days.map((d) => [d, skies.get(d)?.sky ?? {}]));
}
export async function saveBoard(p_store: string | null, p_day: string, p_kind: BoardKind, p_data: object) { ok(await db.rpc("save_board", { p_store, p_day, p_kind, p_data })); }
export type VocPost = { id: number; store_id: string; day: string; kind: "voice" | "action" | "reply"; author: string; body: string; created_at: string; edited_at: string | null };
export const loadVocPosts = async (day: string) => ok(await db.from("voc_posts").select("*").eq("day", day).order("created_at")) as VocPost[];
export async function saveVoc(p_id: number | null, p_store: string, p_day: string, p_kind: VocPost["kind"], p_body: string) { ok(await db.rpc("save_voc", { p_id, p_store, p_day, p_kind, p_body })); }
export async function dropVoc(p_id: number) { ok(await db.rpc("drop_voc", { p_id })); }

// ── 체험단: 구글 시트에서 들어온다. 여기서는 보기만 한다 ─────────────
export type Trial = { id: string; name: string; kind: "trial" | "wanghong" | "mukstar"; company_id: string; store_id: string | null; active: boolean; goal: string; offer: string; url: string; synced_at: string | null; booked: number; visited: number; posted: number; noshow: number; next_at: string | null };
export type Visit = { list_id: string; key: string; no: number | null; name: string; followers: string; visit_at: string | null; offer: string; people: string; note: string; state: "wait" | "done" | "noshow" | "cancel"; post_url: string; review_url: string; link: string };
export type DayVisit = Pick<Visit, "list_id" | "key" | "name" | "visit_at" | "people" | "state"> & { list: Pick<Trial, "name" | "kind" | "company_id" | "store_id"> };
export const loadTrials = async () => ok(await db.rpc("trial_summary")) as Trial[];
export const loadVisits = async (list: string) => ok(await db.from("trial_visits").select("*").eq("list_id", list).order("visit_at", { nullsFirst: false })) as Visit[];
/** from일부터 to일 앞까지의 방문. 취소는 빼고 */
export const loadVisitDays = async (from: string, to: string) => ok(await db.from("trial_visits").select("list_id,key,name,visit_at,people,state,list:trial_lists!inner(name,kind,company_id,store_id)").gte("visit_at", `${from}T00:00:00+09:00`).lt("visit_at", `${to}T00:00:00+09:00`).neq("state", "cancel").order("visit_at")) as unknown as DayVisit[];
export type LinkState = { key: boolean; ready: boolean; trials: string | null; lists: number; collect: boolean; boards: string | null; sheets: string[]; sales: string | null; tables: string | null };
export const linkState = async () => ok(await db.rpc("sheet_status")) as LinkState;
export const trialSetup = async (p_master: string, p_bot: string, p_muk: string, p_sales: string, p_dazong: string, p_pay: string) => ok(await db.rpc("trial_setup", { p_master, p_bot, p_muk, p_sales, p_dazong, p_pay })) as { need?: boolean; key: string; master: string; bot: string; muk: string; sales: string; dazong: string; pay: string };
export type Dazong = { store: string; plan: string; from: string; to: string; state: string; round: string; url: string };
export type AgencyPay = { store: string; agency: string; what: string; sum: number; bill: string; state: string; paid: string };
/** 시트에서 표째로 온 것: 따종 입점 기간, 대행사 입금현황 */
export const loadSheet = async <T>(kind: "dazong" | "pay") => ok(await db.from("sheet_lists").select("company_id,rows,synced_at").eq("kind", kind)) as unknown as { company_id: string; rows: T[]; synced_at: string }[];
export type SiteLogin = { store_id: string; site: string; ok: boolean; checked_at: string };
export const loadLogins = async () => ok(await db.from("site_logins").select("*")) as SiteLogin[];
export const collectSetup = async () => ok(await db.rpc("collect_setup")) as string;

// ── 나만 보는 메모장 ───────────────────────────────────
export type MyNote = { id: number; kind: "note" | "todo"; body: string; pinned: boolean; done: boolean; due: string | null; at: string | null; updated_at: string };
export const loadMine = async () => ok(await db.from("my_notes").select("id,kind,body,pinned,done,due,at,updated_at").order("id", { ascending: false }).limit(1000)) as MyNote[];
export const loadMyDays = async (from: string, to: string) => ok(await db.from("my_notes").select("id,kind,body,pinned,done,due,at,updated_at").gte("due", from).lte("due", to)) as MyNote[];
export const addMine = async (x: Partial<MyNote>) => { ok(await db.from("my_notes").insert(x)); };
export const patchMine = (id: number, x: Partial<MyNote>) => touch(db.from("my_notes").update(x).eq("id", id).select("id"));
export const dropMine = async (id: number) => { ok(await db.from("my_notes").delete().eq("id", id)); };

// ── 함께 쓰는 달력 ─────────────────────────────────────
export type PlanEvent = { id: number; kind: "meeting" | "conference" | "pnl" | "mukstar" | "design" | "shoot" | "menu" | "etc"; title: string; day: string; /** 여러 날이면 끝나는 날. 반복이면 비어 있다 */ to_day: string | null; at: string | null; repeat: "" | "week" | "month"; until: string | null; memo: string; everyone: boolean; people: string[]; stores: string[]; companies: string[]; created_by: string; cancelled_at?: string | null; /** 반복 일정에서 취소한 날 */ skips?: string[] };
/** 그 기간에 걸칠 수 있는 일정. 반복은 화면에서 펼친다 */
export const loadEvents = async (from: string, to: string) => ok(await db.from("events").select("*").lte("day", to).or(`and(repeat.eq.,day.gte.${from}),and(repeat.eq.,to_day.gte.${from}),and(repeat.neq.,until.is.null),and(repeat.neq.,until.gte.${from})`)) as PlanEvent[];
export const saveEvent = async (p: Omit<PlanEvent, "id" | "created_by" | "cancelled_at" | "skips"> & { id?: number }) => ok(await db.rpc("save_event", { p })) as number;
/** day를 주면 반복 일정에서 그날만 */
export async function cancelEvent(p_id: number, p_day: string | null, p_undo = false) { ok(await db.rpc("cancel_event", { p_id, p_day, p_undo })); }
export async function dropEvent(p_id: number) { ok(await db.rpc("drop_event", { p_id })); }
/** 아직 날짜를 맞추는 중인 촬영 요청 */
export const loadShootPlans = async () => ok(await db.from("shoot_plans").select("*").in("state", ["ask", "offer"])) as ShootPlan[];
export async function askShoot(p_task: number, p_at: string, p_note = "") { ok(await db.rpc("ask_shoot", { p_task, p_at, p_note })); }
/** 화면에서 본 그 날짜로 정한다 */
export async function takeShoot(p: ShootPlan) { ok(await db.rpc("take_shoot", { p_task: p.task_id, p_at: p.at })); }
export async function endShoot(p_task: number, p_design: boolean) { ok(await db.rpc("end_shoot", { p_task, p_design })); }
/** 메뉴 변경 요청에 적은 적용일(글자 그대로) */
export const loadMenuDays = async () => ok(await db.from("design_briefs").select("task_id,when:form->>when").eq("form->>type", "menu")) as { task_id: number; when: string | null }[];

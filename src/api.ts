import { createClient } from "@supabase/supabase-js";

export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY);
export const ID_DOMAIN = "@id.jeonghoker.invalid";

export type Role = {
  id: string; name: string; side: "hq" | "store"; rank: number; see_all: boolean; see_company: boolean; see_design: boolean; see_paid: boolean; visits_only: boolean;
  can_memo: boolean; can_art: boolean; can_cost: boolean; can_pay: boolean; can_draw: boolean; can_create: boolean;
  chat_in: boolean; chat_st: boolean; chat_pay: boolean; can_invite_store: boolean;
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
};
export type Version = { id: number; no: number; path: string; uploaded_by: string; created_at: string };
export type Message = { id: number; channel: Channel; author: string; body: string; created_at: string };
export type Brief = { used_for: string; size: string; copy: string };
export type Detail = { memo: string; brief: Brief | null; versions: Version[]; messages: Message[] };
export type Base = {
  me: Member; role: Role; roles: Role[]; members: Member[]; companies: Company[]; stores: Store[];
  memberCompanies: { member_id: string; company_id: string }[]; memberStores: { member_id: string; store_id: string }[];
};

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}
/** 서버 오류를 사람이 읽을 말로 */
export function say(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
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
export const loadTasks = async () => ok(await db.rpc("task_summaries")) as Task[];
export async function loadDetail(id: number): Promise<Detail> {
  const [n, b, v, m] = await Promise.all([
    db.from("task_notes").select("memo").eq("task_id", id).maybeSingle(), db.from("design_briefs").select("used_for,size,copy").eq("task_id", id).maybeSingle(),
    db.from("design_versions").select("id,no,path,uploaded_by,created_at").eq("task_id", id).order("no", { ascending: false }),
    db.from("messages").select("id,channel,author,body,created_at").eq("task_id", id).order("id"),
  ]);
  return { memo: (ok(n) as { memo: string } | null)?.memo ?? "", brief: ok(b) as Brief | null, versions: ok(v) as Version[], messages: ok(m) as Message[] };
}
export async function markRead(id: number, uid: string) {
  ok(await db.from("message_reads").upsert({ member_id: uid, task_id: id, read_at: new Date().toISOString() }));
}
export const saveTask = async (p: object) => ok(await db.rpc("save_task", { p })) as number;
async function touch(q: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  if (!ok(await q).length) throw new Error("이 작업을 할 권한이 없어요.");
}
export const patchTask = (id: number, p: Partial<Pick<Task, "status" | "shared" | "assignee">>) => touch(db.from("tasks").update(p).eq("id", id).select("id"));
export const removeTask = (id: number) => touch(db.from("tasks").delete().eq("id", id).select("id"));
export const setCost = (id: number, status: number) => touch(db.from("task_costs").update({ status }).eq("task_id", id).select("task_id"));
export async function send(task_id: number, channel: Channel, body: string) { ok(await db.from("messages").insert({ task_id, channel, body })); }

/** 휴대폰 사진도 가볍게: 긴 변 2000px JPEG로 줄여 올린다 */
export async function uploadDesign(task: number, file: File) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("이미지 파일만 올릴 수 있어요. (JPG, PNG)"); });
  const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("이미지를 읽지 못했어요."))), "image/jpeg", 0.88));
  const path = `${task}/${crypto.randomUUID()}.jpg`;
  ok(await db.storage.from("designs").upload(path, blob, { contentType: "image/jpeg" }));
  ok(await db.from("design_versions").insert({ task_id: task, path }));
}
const urls = new Map<string, { url: string; till: number }>();
export async function imageUrl(path: string) {
  const hit = urls.get(path);
  if (hit && hit.till > Date.now()) return hit.url;
  const { signedUrl } = ok(await db.storage.from("designs").createSignedUrl(path, 3600)) as { signedUrl: string };
  urls.set(path, { url: signedUrl, till: Date.now() + 50 * 60e3 });
  return signedUrl;
}

export async function join(body: { code: string; login?: string; password?: string }) {
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/join`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_KEY }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "처리하지 못했어요.");
  return j as { name?: string; role?: string; reset?: boolean; email?: string };
}
export const invite = async (p: { p_name: string; p_role: string; p_companies: string[]; p_stores: string[]; p_admin: boolean }) => ok(await db.rpc("create_invite", p)) as string;
export const resetCode = async (p_member: string) => ok(await db.rpc("create_reset", { p_member })) as string;
export async function setActive(p_member: string, p_active: boolean) { ok(await db.rpc("set_member_active", { p_member, p_active })); }
export async function updateMember(p: { p_member: string; p_name: string; p_role: string; p_companies: string[]; p_stores: string[] }) { ok(await db.rpc("update_member", p)); }

export function watch(onChange: () => void) {
  let t: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(t); t = setTimeout(onChange, 400); };
  const ch = db.channel("work");
  for (const table of ["tasks", "messages", "task_costs", "design_versions"]) ch.on("postgres_changes", { event: "*", schema: "public", table }, soon);
  ch.subscribe();
  const back = () => document.visibilityState === "visible" && soon();
  document.addEventListener("visibilitychange", back);
  return () => { clearTimeout(t); document.removeEventListener("visibilitychange", back); void db.removeChannel(ch); };
}

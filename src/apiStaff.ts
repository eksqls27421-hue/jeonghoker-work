import { db, imageUrl, ok, type Attached } from "./api";

// ── 직원 관리와 휴가 ──────────────────────────────────────
/** 보이는 만큼만 채워져 온다. 동료는 입사일만, 맡은 사람은 휴가 개수와 서류를 냈는지까지 */
export type Staff = {
  member_id: string; hired: string | null; left_on: string | null; /** law 법 기준, none 연차 없음, fix 직접 정함 */ mode: "law" | "none" | "fix" | null; total: number | null; used: number | null; waiting: number | null; from_day: string | null; till: string | null;
  /** 직접 정한 개수가 지난해 것이라 다시 볼 때 */ recheck: boolean | null; docs: DocKind[] | null; notes: number | null; may_see: boolean; may_write: boolean; may_private: boolean; may_leave: boolean;
};
export const loadStaff = async () => ok(await db.rpc("staff_list")) as Staff[];
export async function saveHired(p_member: string, p_hired: string) { ok(await db.rpc("save_staff", { p_member, p_hired })); }
export async function saveRule(p_member: string, p_mode: Staff["mode"], p_fix: number | null) { ok(await db.rpc("save_leave_rule", { p_member, p_mode, p_fix })); }
export async function setLeft(p_member: string, p_day: string | null) { ok(await db.rpc("set_left", { p_member, p_day })); }

export type LeaveKind = "annual" | "monthly" | "sick" | "absent" | "etc";
export const LEAVE: Record<LeaveKind | "off", string> = { annual: "연차", monthly: "월차", sick: "병가", absent: "결근", etc: "그 밖의 휴가", off: "쉬는 날" };
/** 동료의 휴가는 종류가 off로만 온다. status 0 신청, 1 승인, 2 반려 */
export type Leave = { id: number; member_id: string; kind: LeaveKind | "off"; from_day: string; to_day: string; days: number; reason: string; status: 0 | 1 | 2; answer: string; asked_by: string | null; created_at: string | null; decided_by: string | null; may_decide: boolean; may_drop: boolean };
export const loadLeaves = async (p_from: string, p_to: string, p_member: string | null = null) => ok(await db.rpc("leave_list", { p_from, p_to, p_member })) as Leave[];
export async function saveLeave(p: { p_member: string; p_kind: LeaveKind; p_from: string; p_to: string; p_days: number; p_reason: string }) { ok(await db.rpc("save_leave", p)); }
export async function decideLeave(p_id: number, p_ok: boolean, p_answer = "") { ok(await db.rpc("decide_leave", { p_id, p_ok, p_answer })); }
export async function dropLeave(p_id: number) { ok(await db.rpc("drop_leave", { p_id })); }

export type StaffNote = { id: number; body: string; author: string; created_at: string };
export const loadStaffNotes = async (p_member: string) => ok(await db.rpc("staff_notes", { p_member })) as StaffNote[];
export async function addStaffNote(p_member: string, p_body: string) { ok(await db.rpc("add_staff_note", { p_member, p_body })); }
export async function dropStaffNote(p_id: number) { ok(await db.rpc("drop_staff_note", { p_id })); }

// ── 개인정보와 서류: 담당 경리와 본인만 ─────────────────────────
export type Private = { member_id: string; address: string; birth: string | null; bank: string; account: string; holder: string };
/** 다른 사람 것을 부르면 누가 언제 봤는지 서버에 남는다 */
export const loadPrivate = async (p_members: string[], p_excel = false) => ok(await db.rpc("staff_private", { p_members, p_excel })) as Private[];
export async function savePrivate(p: Private) { ok(await db.rpc("save_staff_private", { p_member: p.member_id, p_address: p.address, p_birth: p.birth || null, p_bank: p.bank, p_account: p.account, p_holder: p.holder })); }
export type DocKind = "contract" | "health" | "bank" | "etc";
export const DOC: Record<DocKind, string> = { contract: "근로계약서", health: "보건증", bank: "통장 사본", etc: "그 밖의 서류" };
export type Doc = { id: number; kind: DocKind; name: string; uploaded_by: string; created_at: string; may_drop: boolean };
export const loadDocs = async (p_member: string) => ok(await db.rpc("staff_docs", { p_member })) as Doc[];
export async function addDoc(member: string, uid: string, kind: DocKind, file: File) {
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" }[file.type];
  if (!ext) throw new Error("JPG, PNG, PDF 파일만 올릴 수 있어요."); if (file.size > 10 * 1024 * 1024) throw new Error("서류는 10MB까지 올릴 수 있어요.");
  const path = `${member}/${uid}/${crypto.randomUUID()}.${ext}`; ok(await db.storage.from("hr").upload(path, file, { contentType: file.type }));
  const r = await db.rpc("add_staff_doc", { p_member: member, p_kind: kind, p_path: path, p_name: file.name.slice(-200) }); if (r.error) { await db.storage.from("hr").remove([path]); ok(r); }
}
/** 연 기록을 남기고 1분짜리 주소를 받는다 */
export async function openDoc(id: number) { const path = ok(await db.rpc("open_staff_doc", { p_id: id, p_drop: false })) as string; return (ok(await db.storage.from("hr").createSignedUrl(path, 60)) as { signedUrl: string }).signedUrl; }
export async function dropDoc(id: number) { const path = ok(await db.rpc("open_staff_doc", { p_id: id, p_drop: true })) as string; ok(await db.storage.from("hr").remove([path])); ok(await db.rpc("drop_staff_doc", { p_id: id })); }
export type HrLog = { by_member: string; act: "info" | "save" | "open" | "add" | "drop" | "excel"; what: string; at: string };
export const loadHrLog = async (p_member: string) => ok(await db.rpc("hr_log", { p_member })) as HrLog[];

// ── 출퇴근: 시각은 모두 서버가 적는다 ────────────────────────────
export type Rest = { f: string; t: string | null };
/** minutes는 쉬는 시간을 뺀 근무 분. 근무 중이면 지금까지, 퇴근을 안 눌러 끝난 기록(lost)이면 비어 있다 */
export type Shift = { id: number; member_id: string; store_id: string | null; day: string; in_at: string; out_at: string | null; rests: Rest[]; lost: boolean; minutes: number | null; edited_by: string | null; edited_at: string | null; waiting: boolean; may_write: boolean };
export type Fix = { id: number; shift_id: number | null; member_id: string; store_id: string | null; day: string; old_in: string | null; old_out: string | null; old_rests: Rest[] | null; new_in: string; new_out: string | null; new_rests: Rest[]; reason: string; status: 0 | 1 | 2; asked_by: string; created_at: string; decided_by: string | null; decided_at: string | null; answer: string; may_decide: boolean };
export async function punch(p_act: "in" | "rest" | "back" | "out", p_store: string | null = null) { ok(await db.rpc("punch", { p_act, p_store })); }
export const loadShifts = async (p_from: string, p_to: string, p_member: string | null = null) => ok(await db.rpc("shift_list", { p_from, p_to, p_member })) as Shift[];
export const loadFixes = async (p_from: string, p_to: string) => ok(await db.rpc("shift_fixes", { p_from, p_to })) as Fix[];
export async function saveFix(p: { p_shift: number | null; p_member: string; p_store: string | null; p_in: string; p_out: string | null; p_rests: Rest[]; p_reason: string }) { ok(await db.rpc("save_fix", p)); }
export async function decideFix(p_id: number, p_ok: boolean, p_answer = "") { ok(await db.rpc("decide_fix", { p_id, p_ok, p_answer })); }

// ── 완성 이미지 공유 ─────────────────────────────────────
export type Final = { id: number; store_id: string; make: string; title: string; memo: string; task_id: number | null; bucket: "designs" | "finals"; path: string; preview: string | null; name: string; size: number | null; link: string; /** 출력이 필요한 것인지 */ print: boolean; created_by: string; created_at: string; printed_by: string | null; printed_at: string | null; applied_by: string | null; applied_at: string | null; photo: string | null; people: FinalPerson[]; notes: FinalNote[] };
export type FinalPerson = { member_id: string; seen_at: string | null; ok_at: string | null };
export type FinalNote = { id: number; author: string; body: string; created_at: string };
export const loadFinals = async () => ok(await db.from("finals").select("*,people:final_people(member_id,seen_at,ok_at),notes:final_notes(id,author,body,created_at)").order("id", { ascending: false }).limit(500)) as Final[];
export const finalTargets = async (p_store: string) => ok(await db.rpc("final_targets", { p_store })) as { member_id: string; store_side: boolean; preset: boolean }[];
/** 원본은 줄이지 않고 그대로 올린다 */
export async function putFinal(uid: string, file: Blob, name: string) {
  if (file.size > 50 * 1024 * 1024) throw new Error("파일은 50MB까지 올릴 수 있어요. 더 크면 드라이브 링크를 붙여주세요.");
  const path = `${uid}/${crypto.randomUUID()}.${(/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? "bin").toLowerCase()}`;
  ok(await db.storage.from("finals").upload(path, file, { contentType: file.type || "application/octet-stream" })); return path;
}
export const eraseFinal = async (paths: string[]) => { if (paths.length) await db.storage.from("finals").remove(paths); };
export const shareFinal = async (p: Pick<Final, "store_id" | "make" | "title" | "memo" | "task_id" | "bucket" | "path" | "preview" | "name" | "size" | "link" | "print">, p_people: string[]) => ok(await db.rpc("share_final", { p, p_people })) as number;
export async function seeFinal(p_id: number, p_ok = false) { ok(await db.rpc("see_final", { p_id, p_ok })); }
export async function sayFinal(p_id: number, p_body: string) { ok(await db.rpc("say_final", { p_id, p_body })); }
export async function stepFinal(p_id: number, p_step: 0 | 1 | 2, p_photo: string | null = null) { ok(await db.rpc("step_final", { p_id, p_step, p_photo })); }
/** 줄을 먼저 지워야 파일도 지울 수 있다. 시안은 그대로 둔다 */
export async function dropFinal(f: Final) { ok(await db.rpc("drop_final", { p_id: f.id })); await eraseFinal([f.bucket === "finals" ? f.path : null, f.preview, f.photo].filter((x): x is string => !!x && x.split("/")[0] === f.created_by)); }
export async function finalUrl(f: Final) { if (f.path.startsWith("data:")) return f.path; return (ok(await db.storage.from(f.bucket).createSignedUrl(f.path, 300, { download: f.name })) as { signedUrl: string }).signedUrl; }
export const finalPic = (f: Final): Attached | null => (f.preview ? { path: f.preview, name: f.name, img: true } : f.bucket === "designs" || /\.(jpe?g|png|webp|gif)$/i.test(f.name) ? { path: f.path, name: f.name, img: true } : null);
export { imageUrl };

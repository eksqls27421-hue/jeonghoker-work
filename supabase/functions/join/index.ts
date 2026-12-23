// 계정 만들기: 가입 신청, 초대 링크, 비밀번호 재설정, 로그인 이메일 바꾸기.
// 로그인 전에 부르므로 초대는 코드가, 이메일 바꾸기는 로그인 정보와 비밀번호가 인증이다. 가입 신청은 관리자가 확인해야 열린다.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fresh = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const LATER = "잠시 뒤 다시 시도해 주세요.";
const mail = (v: unknown) => { const e = String(v ?? "").trim().toLowerCase(); return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) && !e.endsWith(".invalid") ? e : null; };
const badPw = (p: string) => p.length < 8 || p.length > 72;
const taken = (e: { code?: string }) => e.code === "email_exists" ? "이미 가입한 이메일이에요. 로그인해 보거나 다른 이메일을 적어주세요." : null;
/** 우리가 한국어로 적은 안내만 화면에 보낸다 */
const told = (m: string) => /[가-힣]/.test(m) ? m : LATER;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "잘못된 요청이에요." });
  const db = fresh(), body = await req.json().catch(() => ({})), password = String(body.password ?? ""), email = mail(body.email);

  if (body.action === "options") {
    const { data, error } = await db.rpc("signup_options");
    if (error) { console.error("options", error.message); return reply(500, { error: LATER }); }
    return reply(200, data);
  }
  if (body.action === "signup") {
    if (!email) return reply(400, { error: "이메일 주소를 확인해 주세요." });
    if (badPw(password)) return reply(400, { error: "비밀번호는 8자 이상으로 정해주세요." });
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) { console.error("signup", error.message); return reply(400, { error: taken(error) ?? "계정을 만들지 못했어요. 비밀번호를 더 길게 바꿔보세요." }); }
    const made = await db.rpc("start_signup", { p_user: data.user.id, p: { name: body.name, phone: body.phone, role: body.role, company: body.company, store: body.store || null, title: body.title } });
    if (made.error) { console.error("signup", made.error.message); await db.auth.admin.deleteUser(data.user.id); return reply(400, { error: told(made.error.message) }); }
    return reply(200, { email });
  }
  if (body.action === "email") {
    if (!email) return reply(400, { error: "이메일 주소를 확인해 주세요." });
    const { data: { user } } = await db.auth.getUser((req.headers.get("authorization") ?? "").replace(/^Bearer /i, ""));
    if (!user?.email) return reply(401, { error: "다시 로그인해 주세요." });
    const check = await fresh().auth.signInWithPassword({ email: user.email, password });
    if (check.error) return reply(400, { error: "비밀번호가 맞지 않아요." });
    const { error } = await db.auth.admin.updateUserById(user.id, { email, email_confirm: true });
    if (error) { console.error("email", error.message); return reply(400, { error: taken(error) ?? "이메일을 바꾸지 못했어요. " + LATER }); }
    return reply(200, { email });
  }

  const code = String(body.code ?? "");
  const { data: invite, error } = await db.rpc("peek_invite", { p_code: code });
  if (error) { console.error("peek", error.message); return reply(500, { error: LATER }); }
  if (!invite) return reply(400, { error: "코드가 맞지 않거나 기간이 지났어요. 새 코드를 받아주세요." });
  if (!password) return reply(200, { name: invite.name, role: invite.role, reset: !!invite.member_id });
  if (badPw(password)) return reply(400, { error: "비밀번호는 8자 이상으로 정해주세요." });

  if (invite.member_id) {
    const claim = await db.rpc("claim_invite", { p_code: code, p_user: invite.member_id });
    if (claim.error) return reply(400, { error: "이미 쓴 코드예요." });
    const { data, error } = await db.auth.admin.updateUserById(invite.member_id, { password });
    if (error) { console.error("reset", error.message); return reply(400, { error: "비밀번호를 바꾸지 못했어요. 새 코드를 받아주세요." }); }
    return reply(200, { email: data.user.email });
  }
  if (!email) return reply(400, { error: "이메일 주소를 확인해 주세요." });
  const { data, error: made } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (made) { console.error("create", made.message); return reply(400, { error: taken(made) ?? "계정을 만들지 못했어요. 비밀번호를 더 길게 바꿔보세요." }); }
  const claim = await db.rpc("claim_invite", { p_code: code, p_user: data.user.id });
  if (claim.error) { await db.auth.admin.deleteUser(data.user.id); return reply(400, { error: "이미 쓴 코드예요." }); }
  const phone = await db.rpc("note_phone", { p_user: data.user.id, p_phone: String(body.phone ?? "") });
  if (phone.error) console.error("phone", phone.error.message);   // 번호는 가입 뒤 ‘내 정보’에서 고칠 수 있다
  return reply(200, { email: data.user.email });
});

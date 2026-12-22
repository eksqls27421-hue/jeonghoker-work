// 초대 코드로 계정 만들기와 비밀번호 재설정. 로그인 전에 부르므로 코드가 곧 인증이다.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "잘못된 요청이에요." });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  const code = String(body.code ?? ""), login = String(body.login ?? "").trim().toLowerCase(), password = String(body.password ?? "");

  const { data: invite, error } = await db.rpc("peek_invite", { p_code: code });
  if (error) { console.error("peek", error.message); return reply(500, { error: "잠시 뒤 다시 시도해 주세요." }); }
  if (!invite) return reply(400, { error: "코드가 맞지 않거나 기간이 지났어요. 새 코드를 받아주세요." });
  if (!password) return reply(200, { name: invite.name, role: invite.role, reset: !!invite.member_id });
  if (password.length < 8 || password.length > 72) return reply(400, { error: "비밀번호는 8자 이상으로 정해주세요." });

  if (invite.member_id) {
    const claim = await db.rpc("claim_invite", { p_code: code, p_user: invite.member_id });
    if (claim.error) return reply(400, { error: "이미 쓴 코드예요." });
    const { data, error } = await db.auth.admin.updateUserById(invite.member_id, { password });
    if (error) { console.error("reset", error.message); return reply(400, { error: "비밀번호를 바꾸지 못했어요. 새 코드를 받아주세요." }); }
    return reply(200, { email: data.user.email });
  }
  if (!/^[a-z0-9._-]{3,30}$/.test(login)) return reply(400, { error: "아이디는 영문 소문자와 숫자로 3자 이상 적어주세요." });
  const { data, error: made } = await db.auth.admin.createUser({ email: `${login}@id.jeonghoker.invalid`, password, email_confirm: true });
  if (made) {
    console.error("create", made.message);
    return reply(400, { error: made.code === "email_exists" ? "이미 쓰는 아이디예요. 다른 아이디를 적어주세요." : "계정을 만들지 못했어요. 비밀번호를 더 길게 바꿔보세요." });
  }
  const claim = await db.rpc("claim_invite", { p_code: code, p_user: data.user.id });
  if (claim.error) { await db.auth.admin.deleteUser(data.user.id); return reply(400, { error: "이미 쓴 코드예요." }); }
  return reply(200, { email: data.user.email });
});

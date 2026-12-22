// 휴대폰 알림 보내기. GET: 알림 등록에 쓰는 공개 열쇠. POST {id}: 데이터베이스가 새 글마다 부름.
// id는 한 번 꺼내면 사라지는 번호라 따로 인증하지 않는다. 받을 사람과 내용은 데이터베이스가 권한을 확인해 정한다.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

type Keys = { publicKey: string; privateKey: string };
async function keys(): Promise<Keys> {
  let r = await db.rpc("push_keys");
  if (!r.error && !r.data) { const k = webpush.generateVAPIDKeys(); r = await db.rpc("push_keys", { p_public: k.publicKey, p_private: k.privateKey }); }
  if (r.error) throw new Error(r.error.message);
  return r.data as Keys;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method === "GET") return reply(200, { key: (await keys()).publicKey });
    const { id } = await req.json().catch(() => ({}));
    if (!/^[0-9a-f-]{36}$/.test(String(id))) return reply(400, {});
    const { data, error } = await db.rpc("take_push", { p_id: id });
    if (error) throw new Error(error.message);
    if (!data) return reply(200, { sent: 0 });
    const k = await keys(), { subs, ...note } = data as { subs: webpush.PushSubscription[] };
    const vapidDetails = { subject: "https://eksqls27421-hue.github.io/jeonghoker-work/", ...k };
    const done = await Promise.allSettled(subs.map((s) => webpush.sendNotification(s, JSON.stringify(note), { vapidDetails, TTL: 86400, urgency: "high" })));
    await Promise.all(done.map(async (r, i) => {
      if (r.status === "fulfilled") return;
      const code = r.reason?.statusCode;
      if (code === 404 || code === 410) await db.rpc("drop_push", { p_endpoint: subs[i].endpoint });   // 앱을 지웠거나 알림을 끈 기기
      else console.error("push", code, r.reason?.message);
    }));
    return reply(200, { sent: done.filter((r) => r.status === "fulfilled").length });
  } catch (e) { console.error(e instanceof Error ? e.message : e); return reply(500, {}); }
});

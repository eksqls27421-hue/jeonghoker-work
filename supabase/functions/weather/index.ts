// 매장 근처 공항(김포·성남·오산)에서 실제로 잰 날씨를 오전(6~12시)과 오후(12~24시)로 묶는다.
// 미국 기상청 항공기상센터가 공개한 자료(인증키 없음, 최근 30일). 지난 날은 boards의 weather 칸 auto에 남겨 다시 묻지 않는다.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const SPOTS = ["RKSS", "RKSM", "RKSO"], HOUR = 36e5;
type Ob = { icaoId: string; obsTime: number; temp: number | null; wxString?: string; cover?: string };
/** w: 하늘 상태, t: 평균 기온, h: 비나 눈이 관측된 시간 수 */
type Half = { w: string; t: number; h: number };
type Auto = Record<string, { am?: Half; pm?: Half }> & { done?: boolean };

const SKY: Record<string, number> = { CAVOK: 0, CLR: 0, SKC: 0, NSC: 0, FEW: 1, SCT: 2, BKN: 3, OVC: 4, OVX: 4 };
function half(l: Ob[]): Half | undefined {
  const temps = l.map((x) => x.temp).filter((x): x is number => typeof x === "number"); if (!temps.length) return;
  const hours = (re: RegExp) => new Set(l.filter((x) => re.test(x.wxString ?? "")).map((x) => Math.floor(x.obsTime / 3600))).size;
  const rain = hours(/RA|DZ/), snow = hours(/SN|SG|PL/), fog = hours(/FG/), all = new Set(l.map((x) => Math.floor(x.obsTime / 3600))).size, sky = l.reduce((s, x) => s + (SKY[x.cover ?? ""] ?? 2), 0) / l.length;
  const w = rain && snow ? "sleet" : snow ? "snow" : rain ? "rain" : fog * 2 >= all ? "fog" : sky < 1.5 ? "clear" : sky < 3 ? "partly" : "cloudy";
  return { w, t: Math.round(temps.reduce((s, x) => s + x, 0) / temps.length) + 0, h: hours(/RA|DZ|SN|SG|PL/) };
}
async function look(day: string): Promise<Auto | null> {
  const dawn = Date.parse(`${day}T06:00:00+09:00`), end = dawn + 18 * HOUR, now = Date.now(); if (now < dawn || now > end + 28 * 24 * HOUR) return null;
  const till = Math.min(end, now), at = new Date(till).toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 13);
  const r = await fetch(`https://aviationweather.gov/api/data/metar?ids=${SPOTS.join(",")}&format=json&date=${at}&hours=${Math.ceil((till - dawn) / HOUR)}`, { headers: { "User-Agent": "store-weather/1.0" }, signal: AbortSignal.timeout(15e3) });
  if (r.status === 204) return null; if (!r.ok) throw new Error(`metar ${r.status}`);
  const l = await r.json() as Ob[], out: Auto = {};
  for (const s of SPOTS) {
    const mine = l.filter((x) => x.icaoId === s), cut = (a: number, b: number) => half(mine.filter((x) => x.obsTime * 1e3 >= dawn + a * HOUR && x.obsTime * 1e3 < dawn + b * HOUR)), am = cut(0, 6), pm = cut(6, 18);
    if (am || pm) out[s] = { ...(am && { am }), ...(pm && { pm }) };
  }
  if (now > end + 2 * HOUR && SPOTS.every((s) => out[s]?.am && out[s]?.pm)) out.done = true;   // 하루가 다 모인 날
  return Object.keys(out).length ? out : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { data: { user } } = await db.auth.getUser((req.headers.get("authorization") ?? "").replace(/^Bearer /i, ""));
    const me = user && (await db.from("members").select("id").eq("id", user.id).eq("active", true).maybeSingle()).data;
    if (!me) return reply(401, { error: "다시 로그인해 주세요." });
    const { days } = await req.json().catch(() => ({})) as { days?: unknown };
    if (!Array.isArray(days) || !days.length || days.length > 4 || days.some((d) => !/^\d{4}-\d\d-\d\d$/.test(String(d)) || isNaN(Date.parse(String(d))))) return reply(400, { error: "날짜를 확인해 주세요." });
    const { data, error } = await db.from("boards").select("day,data").eq("kind", "weather").in("day", days); if (error) throw new Error(error.message);
    const out: Record<string, Auto> = {};
    await Promise.all([...new Set(days as string[])].map(async (day) => {
      const kept = (data.find((x) => x.day === day)?.data as { auto?: Auto } | undefined)?.auto; if (kept?.done) { out[day] = kept; return; }
      const auto = await look(day).catch((e) => { console.error(day, e instanceof Error ? e.message : e); return null; }); if (!auto) { if (kept) out[day] = kept; return; }
      out[day] = auto; if (!auto.done) return;
      // 손으로 적은 날씨가 있으면 그대로 두고 auto만 더한다
      const now = (await db.from("boards").select("id,data").eq("kind", "weather").eq("day", day).maybeSingle()).data;
      const r = now ? await db.from("boards").update({ data: { ...now.data, auto } }).eq("id", now.id) : await db.from("boards").insert({ store_id: null, day, kind: "weather", data: { auto }, updated_by: me.id });
      if (r.error) console.error(day, r.error.message);
    }));
    return reply(200, out);
  } catch (e) { console.error(e instanceof Error ? e.message : e); return reply(500, { error: "날씨를 불러오지 못했어요." }); }
});

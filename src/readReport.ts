import type { Item } from "./api";
/** 플로우나 카톡에 쓰던 보고 글을 그대로 붙여넣으면 숫자와 할 일을 읽는다 */
const NATION: [string, RegExp][] = [["cn", /중국/], ["jp", /일본/], ["tw", /대만/], ["hk", /홍콩/], ["us", /미국/], ["eu", /유럽/], ["ru", /러시아/], ["au", /호주/], ["sea", /동남아/]];
const digits = (s: string | undefined) => (s ? s.replace(/\D/g, "") : "");
const won = (t: string, name: string) => digits(t.match(new RegExp(`(?:${name})\\s*:\\s*([\\d,]+)\\s*원`))?.[1]);

/** 런치 8건(24명) / 디너 10건(29명)은 더하고, 14건(62명) 뒤의 단체·개별 설명은 더하지 않는다 */
function booking(t: string, name: string) {
  const s = t.match(new RegExp(`(?:${name})\\s*예약\\s*현황\\s*:([\\s\\S]*?)(?=(?:금일|명일|오늘|내일)\\s|\\n\\s*\\n|$)`))?.[1]; if (!s) return null;
  const all = [...s.matchAll(/(런치|디너|나이트)?\s*(\d+)\s*건(?:\s*\(\s*(\d+)\s*명\s*\))?/g)], part = all.filter((m) => m[1]), use = part.length ? part : all.slice(0, 1);
  if (!use.length) return null;
  const sum = (i: number) => String(use.reduce((x, m) => x + Number(m[i] ?? 0), 0)); return { n: sum(2), people: use.some((m) => m[3]) ? sum(3) : "" };
}

/** 글에 있는 숫자만 돌려준다. 이름은 보고 숫자 칸과 같다 */
export function readNumbers(raw: string, part: "hall" | "kitchen") {
  const t = raw.replace(/：/g, ":"), n: Record<string, string> = {}, put = (k: string, v: string | undefined) => { if (v) n[k] = v; };
  if (part === "kitchen") { put("purchase", digits(t.match(/(?:금일|오늘)\s*(?:\([^)\n]*\))?\s*사입(?:\s*금액)?\s*:\s*([\d,]+)\s*원/)?.[1])); return n; }
  const cases = (name: string) => t.match(new RegExp(`${name}\\s*:\\s*[\\d,]+\\s*원\\s*\\((\\d+)\\s*건`))?.[1];
  put("sales", won(t, "총\\s*매출") || won(t, "포스\\s*매출")); put("teams", cases("총\\s*매출") ?? cases("포스\\s*매출"));
  put("card", won(t, "카드(?:\\s*매출)?")); put("cash", won(t, "현금(?:\\s*매출)?")); put("delivery", won(t, "배달(?:\\s*매출)?"));
  put("lunch", won(t, "런치\\s*매출")); put("dinner", won(t, "디너\\s*매출")); put("night", won(t, "나이트\\s*매출"));
  NATION.forEach(([k, r]) => put("f_" + k, t.match(new RegExp(`${r.source}인?\\s*:\\s*(\\d+)\\s*팀`))?.[1]));
  const now = booking(t, "금일|오늘"), next = booking(t, "명일|내일");
  put("bookToday", now?.n); put("bookTodayPeople", now?.people); put("bookNext", next?.n); put("bookNextPeople", next?.people);
  return n;
}

/** "2. VOC"처럼 번호 붙은 제목으로 나눈다. 제목이 둘보다 적으면 나누지 않는다 */
export function sectionsOf(text: string) {
  const out: { name: string; body: string }[] = [];
  for (const line of text.split("\n")) { const h = line.trim().match(/^\d{1,2}[.)]\s*(\S.{0,28})$/)?.[1]; if (h) out.push({ name: h, body: "" }); else if (out.length) out[out.length - 1].body += line + "\n"; else if (line.trim()) out.push({ name: "", body: line + "\n" }); }
  const l = out.map((x) => ({ name: x.name, body: x.body.trim() })), named = l.filter((x) => x.name);
  return named.length > 1 && named.filter((x) => x.body).length * 2 >= named.length ? l.filter((x) => x.body) : null;
}
/** 목록에 한 줄로 보일 글: 고객 의견이 있으면 그 첫 줄 */
export function lineOf(text: string) {
  const s = sectionsOf(text)?.filter((x) => !/매출/.test(x.name)), t = (s ? (s.find((x) => /voc|고객/i.test(x.name)) ?? s[0])?.body : text) ?? text, HEAD = /보고서?\s*(\(.*\))?$|매출|\d\s*팀\s*[,(]|^\d{1,2}[.)]\s/;
  return t.split("\n").map((x) => x.replace(/^[\s\-•■▪️>*=]+/u, "").trim()).find((x, _, l) => x.length > 1 && (!HEAD.test(x) || l.length === 1))?.slice(0, 160) ?? "";
}

const RULE = /^[\s=━─\-_*]{3,}$/, TITLE = /^(\d{2,8}[-./\s\d]*)?\s*(출근|퇴근|일일)\s*(업무\s*)?보고$|to\s*do\s*list$|^완료$/i, DONE = /[✅☑✔]/u;
const MARKS = [/^>\s*/, /^\d{1,2}[.)]\s*/, /^[-•▪]\uFE0F?\s*/u, /^(?=\[[^\]]+\]$)/];
const clean = (s: string) => s.replace(/[✅☑✔]\uFE0F?/gu, "").trim();
/** 출근보고·퇴근보고 글 → 할 일. 앞에 붙은 표시(>, 1., -)가 있는 줄이 할 일이고 그 아래 줄은 설명, ✅가 있으면 끝난 일 */
export function readWork(text: string): Item[] {
  const lines = text.split("\n").map((x) => x.trim()).filter((x) => x && !RULE.test(x) && !TITLE.test(x)), mark = MARKS.find((m) => lines.some((x) => m.test(x))), out: Item[] = [];
  let under = false;
  for (const x of lines) {
    if (!mark || mark.test(x) || !under) { const t = clean(mark ? x.replace(mark, "") : x.replace(/^[\s*]+/, "")); if (t) { out.push({ t: t.slice(0, 300), ...(DONE.test(x) && { done: true }) }); under = !!mark && mark.test(x); } }
    else { const p = out[out.length - 1]; p.n = ((p.n ? p.n + "\n" : "") + x).slice(0, 2000); }
  }
  return out;
}
const same = (s: string) => s.replace(/[\s()[\]~!.,·:-]/g, "");
/** 아침에 적은 일과 같은 일은 새로 더하지 않고 끝난 표시와 설명만 옮긴다 */
export function mergeWork(old: Item[], more: Item[]) {
  const l = old.map((x) => ({ ...x }));
  for (const m of more) { const p = l.find((x) => same(x.t) === same(m.t)); if (!p) l.push(m); else { if (m.done) p.done = true; if (m.n && !p.n?.includes(m.n)) p.n = p.n ? `${p.n}\n${m.n}`.slice(0, 2000) : m.n; } }
  return l;
}

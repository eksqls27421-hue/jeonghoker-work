import type { Half, Sky, Store } from "./api";
import { addDays, fmtDay, today } from "./lib";

/** 예약 한 팀. n 이름, tel 연락처 뒷자리, q 요청 (30일 뒤 서버가 지운다) */
export type Row = { t: string; p: number; n?: string; tel?: string; seat?: string; src?: "naver" | "catch" | "phone" | "etc"; q?: string; /** 손으로 더한 팀. 수집기가 새로 보내도 남는다 */ hand?: boolean };
export type Book = { rows: Row[]; asof?: string; cleared?: boolean };
export const SRC: Record<string, string> = { naver: "네이버", catch: "캐치테이블", phone: "전화", etc: "그 밖" };
export type Review = { src: "naver" | "google" | "catch" | "delivery" | "blog"; star: number | null; text: string; bad?: boolean; good?: boolean; sin?: boolean; /** 단 답글 */ ans?: string };
/** 정리본: 요약 두세 문장과 갈래별 줄 */
export type VocSum = { summary?: string; issues?: string[]; service?: string[]; menu?: string[]; space?: string[] };
export const PARTS: [Exclude<keyof VocSum, "summary">, string][] = [["issues", "개선 포인트"], ["service", "서비스"], ["menu", "메뉴"], ["space", "공간·분위기"]];
export type Voc = { list: Review[]; reply?: [number, number]; sum?: VocSum };
export const FROM: Record<Review["src"], string> = { naver: "네이버", google: "구글", catch: "캐치테이블", delivery: "배달앱", blog: "블로그" };

const PET: Record<string, string> = { "스케줄 성수": "스성", "스케줄 합정": "스합", "스케줄 동탄": "스동", "더기와 합정": "더합", "더기와 압구정": "더압", "샤브인서울 합정": "샤합", "샤브인서울 신용산": "샤용", "우나 용산": "우용", "우나 마곡": "우마", "공감 합정": "공합", "공감 홍대": "공홍", "해정집": "해정", "대목": "대목" };
export const pet = (name: string) => PET[name] ?? name;
const same = (x: string) => x.replace(/\s/g, "");
/** 글 안에서 매장을 찾는다. 줄임말도 알아듣는다 */
export const storeIn = (text: string, stores: Store[]) => stores.find((s) => same(text).includes(same(s.name))) ?? stores.find((s) => new RegExp(`(^|[^가-힣])${pet(s.name)}([^가-힣]|$)`).test(text));
/** "12월 22일"이나 "12/22"를 오늘과 가장 가까운 해의 날짜로 */
export function dayIn(text: string): string | null {
  const m = text.match(/(\d{1,2})월\s*(\d{1,2})일/) ?? text.match(/(\d{1,2})\/(\d{1,2})/); if (!m) return null;
  const now = today(), y = +now.slice(0, 4), l = [y - 1, y, y + 1].map((x) => `${x}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`).filter((d) => !isNaN(+new Date(d + "T00:00:00Z")) && addDays(d, 0) === d);
  return l.sort((a, b) => Math.abs(+new Date(a) - +new Date(now)) - Math.abs(+new Date(b) - +new Date(now)))[0] ?? null;
}

// ── 예약 ─────────────────────────────────────────────
const TAG: [string, string, RegExp][] = [["care", "응대 챙길 것", /유모차|휠체어|알레르기|알러지|임산부|임신|아기\s?의자|유아|비건|allerg|stroller|wheelchair/i], ["party", "생일·기념일", /생일|기념일|케이크|케익|프로포즈|돌잔치|환갑|birthday|anniversary/i], ["tree", "트리 자리", /트리|tree/i], ["view", "창가 자리", /창가|창문|뷰|테라스|window|terrace/i], ["photo", "분수·사진 자리", /분수|사진|포토|fountain|photo/i], ["quiet", "룸·조용한 자리", /조용|한적|룸|프라이빗|quiet|private/i]];
export const TAGS: [string, string][] = [["big", "6인 이상 단체"], ...TAG.map(([k, n]) => [k, n] as [string, string]), ["etc", "그 밖의 요청"]];
export function tagsOf(r: Row) { const l = TAG.filter(([, , x]) => r.q && x.test(r.q)).map(([k]) => k); if (r.p >= 6) l.unshift("big"); if (r.q && !l.some((k) => k !== "big")) l.push("etc"); return l; }
export const heads = (l: Row[]) => l.reduce((s, r) => s + r.p, 0);
export const lunch = (r: Row) => r.t < "16:00";
export const must = (l: Row[]) => l.filter((r) => tagsOf(r).some((k) => k === "big" || k === "care"));
export const hours = (l: Row[]) => { const h = [...new Set(l.map((r) => +r.t.slice(0, 2)))]; return h.length ? Array.from({ length: Math.max(...h) - Math.min(...h) + 1 }, (_, i) => Math.min(...h) + i).map((x) => ({ h: x, l: l.filter((r) => +r.t.slice(0, 2) === x) })) : []; };
const byTime = (a: Row, b: Row) => a.t.localeCompare(b.t);
export const srcSum = (l: Row[]) => Object.keys(SRC).map((k) => ({ k, n: l.filter((r) => (r.src ?? "etc") === k).length })).filter((x) => x.n);

/** 지금 쓰는 예약현황 HTML 파일을 읽는다 */
export function readBookHtml(html: string): { book: Book; head: string } {
  const d = new DOMParser().parseFromString(html, "text/html"), out = new Map<string, Row>(), txt = (e: Element | null) => e?.textContent?.trim() ?? "";
  d.querySelectorAll(".ro").forEach((e) => {
    const b = e.querySelector(".b")?.cloneNode(true) as Element | undefined, c = e.querySelector(".c2")?.cloneNode(true) as Element | undefined; if (!b || !c) return;
    const naver = !!b.querySelector(".nv4"), tel = txt(b.querySelector("small")).replace(/\D/g, ""), seat = txt(c.querySelector("span")); b.querySelectorAll("small,span").forEach((x) => x.remove()); c.querySelectorAll("span").forEach((x) => x.remove());
    const t = txt(e.querySelector(".a")).padStart(5, "0"), n = txt(b), p = parseInt(txt(c)), q = txt(e.querySelector(".q")); if (!/^\d\d:\d\d$/.test(t) || !p) return;
    const inHour = /^\d{1,2}시/.test(txt(e.closest("details")?.querySelector("summary") ?? null)), key = [t, n, tel, p, seat].join("|"), was = out.get(key);
    // 요청 묶음과 시간대 묶음에 같은 팀이 두 번 나온다. 이름이 같은 팀이 여럿이면 시간대 묶음의 수를 따른다
    if (was) { was.q ||= q || undefined; if (inHour) { const x = was as Row & { seen?: number }; x.seen = (x.seen ?? 0) + 1; if (x.seen > 1) out.set(key + "#" + x.seen, { ...x, q: undefined }); } }
    else out.set(key, Object.assign({ t, p, n, ...(tel && { tel }), ...(seat && { seat }), src: naver ? "naver" : "etc", ...(q && { q }) } as Row, inHour ? { seen: 1 } : {}));
  });
  const head = `${txt(d.querySelector("title"))} ${txt(d.querySelector(".st"))} ${txt(d.querySelector(".dt"))}`, asof = txt(d.querySelector(".dt")).match(/(\d{1,2}\/\d{1,2} \d{1,2}:\d{2})\s*기준/)?.[1];
  return { head, book: { rows: [...out.values()].map((r) => { const x = { ...r } as Row & { seen?: number }; delete x.seen; return x; }).sort(byTime), ...(asof && { asof }) } };
}
/** 붙여넣은 글: 한 줄에 한 팀. "11:30 홍길동 4명 창가 자리" */
export function readBookText(text: string): Book {
  const rows = text.split("\n").flatMap((l): Row[] => {
    const t = l.match(/(\d{1,2})[:시]\s*(\d{2})?/), p = l.match(/(\d{1,3})\s*(?:명|인|pax)/i); if (!t || !p || +t[1] > 23) return [];
    const src = /네이버/.test(l) ? "naver" : /캐치/.test(l) ? "catch" : /전화/.test(l) ? "phone" : "etc", rest = l.replace(t[0], " ").replace(p[0], " ").replace(/네이버|캐치테이블|캐치|전화/g, " ").replace(/[|,\t·/]+/g, " ").trim().split(/\s+/);
    return [{ t: `${t[1].padStart(2, "0")}:${t[2] ?? "00"}`, p: +p[1], n: rest[0] ?? "", src, ...(rest.length > 1 && { q: rest.slice(1).join(" ") }) }];
  });
  return { rows: rows.sort(byTime) };
}
export function bookText(store: string, day: string, b: Book) {
  const l = b.rows, half = (n: string, x: Row[]) => `${n} ${x.length}팀 ${heads(x)}명`, asks = TAGS.filter(([k]) => k !== "big").map(([k, n]) => [n, l.filter((r) => tagsOf(r).includes(k)).length] as const).filter(([, n]) => n);
  return [`[${store} 예약현황] ${fmtDay(day)}`, `총 ${l.length}팀 ${heads(l)}명${b.asof ? ` (${b.asof} 기준)` : ""}`, `${half("점심", l.filter(lunch))} / ${half("저녁", l.filter((r) => !lunch(r)))}`, "",
    "■ 시간대", ...hours(l).map((h) => `${h.h}시 ${h.l.length}팀 ${heads(h.l)}명`),
    ...(must(l).length ? ["", "■ 꼭 챙길 손님", ...must(l).map((r) => `${r.t} ${r.n || "이름 없음"} ${r.p}명${r.seat ? ` (${r.seat})` : ""}${r.q ? ` ${r.q}` : ""}`)] : []),
    ...(asks.length ? ["", "■ 요청", ...asks.map(([n, c]) => `${n} ${c}팀`)] : [])].join("\n");
}

// ── 리뷰 ─────────────────────────────────────────────
const KIND_WORDS = /친절|직원.{0,8}(최고|감사|좋)|응대.{0,8}(감사|좋|최고)/;
const mark = (r: Review): Review => { const bad = r.sin || (r.star !== null && r.star <= 3.5) || /⚠/.test(r.text); return { ...r, text: r.text.replace(/⚠️?\s?/g, "").trim(), ...(bad && { bad: true }), ...(!bad && KIND_WORDS.test(r.text) && { good: true }) }; };
const SITE: [Review["src"], RegExp][] = [["delivery", /배달|배민|쿠팡|요기요/], ["naver", /네이버|플레이스/], ["google", /구글|google/i], ["catch", /캐치/], ["blog", /블로그/]];
const site = (t: string) => SITE.find(([, x]) => x.test(t))?.[0] ?? null;
/** 정해진 양식이 아닌 글: 빈 줄로 나뉜 덩어리를 리뷰 하나로 본다. 어디 리뷰인지는 그 글이나 바로 앞 제목에서 찾는다 */
function readLoose(text: string): Voc {
  const list: Review[] = []; let src: Review["src"] = "naver";
  for (const p of text.split(/\n\s*\n/)) {
    let l = p.split("\n").map((x) => x.trim()).filter((x) => x && !/^[-—–_─━=]{3,}$/.test(x)); const s = l.length ? site(l[0]) : null; if (s && l[0].length <= 24) src = s;
    if (l.length && (/VOC|데일리|리뷰입니다|공유|전달드/.test(l[0]) || (s && l[0].length <= 24 && !/[★⭐]|\d점/.test(l[0])))) l = l.slice(1);
    const t = l.join("\n"), star = t.match(/[★⭐]\s*(\d(?:\.\d)?)(?!\d)|(?:별점|평점)\s*:?\s*(\d(?:\.\d)?)\s*점?|(?:^|\s)([1-5](?:\.\d)?)\s*점/), many = t.match(/[★⭐]{2,5}/); if (!t) continue;
    list.push(mark({ src, star: star ? +(star[1] ?? star[2] ?? star[3]) : many ? [...many[0]].length : null, text: t.replace(/^\s*(?:\d{1,2}[.)]|[①-⑳])\s*/, "").replace(star?.[0] ?? many?.[0] ?? "", "").trim() }));
  }
  return { list };
}
/** 붙여넣은 데일리 리뷰 VOC를 읽는다 */
export function readVoc(text: string): Voc {
  const list: Review[] = []; let src: Review["src"] | null = null, cur: Review | null = null; const push = () => { if (cur) list.push(mark(cur)); cur = null; };
  const body = text.split("\n"), start = body.findIndex((l) => /리뷰\s*원문/.test(l)), head = (start < 0 ? body.slice(0, 12) : body.slice(0, start)).join(" ");
  for (const raw of body.slice(Math.max(0, start))) {
    const l = raw.trim(), h = l.match(/^[^가-힣a-z0-9]*((?:네이버|구글|캐치|블로그|배달|배민|쿠팡|요기요)\S*\s*(?:방문자\s*|민족\s*|이츠\s*)?리뷰)\s*\d+\s*건/i), i = l.match(/^(?:[①-⑳㉑-㉟㊱-㊿]|\d{1,2}[.)])\s*(.*)$/);
    if (h) { push(); src = site(h[1]); continue; }
    if (!src || /^[-—–_─━=]{3,}$/.test(l)) continue;
    if (/^댓글(\s|$)/.test(l)) break;
    if (/별점만/.test(l)) { push(); for (const m of l.matchAll(/[★⭐]\s*(\d(?:\.\d)?)\s+(\d+)\s*건/g)) for (let n = 0; n < Math.min(+m[2], 200); n++) list.push(mark({ src, star: +m[1], text: "" })); continue; }
    const s = i?.[1].match(/^[★⭐]\s*(\d(?:\.\d)?)(.*)$/);
    if (i && (s || src === "blog")) { push(); const rest = s ? s[2] : i[1]; cur = { src, star: s ? +s[1] : null, text: rest.replace(/^\s*·?\s*(신고|블로그 후기)\s*/, "").trim(), ...(/신고/.test(s?.[2] ?? "") && { sin: true }) }; continue; }
    if (cur) (cur as Review).text += ((cur as Review).text ? "\n" : "") + l;
  }
  push(); if (!list.length) return readLoose(text); const r = head.match(/(\d+)\s*\/\s*(\d+)/);
  return { list, ...(r && /답글/.test(head) && { reply: [+r[1], +r[2]] as [number, number] }) };
}
export const vocSum = (v: Voc) => { const n = (f: (r: Review) => unknown) => v.list.filter(f).length; return { all: n((r) => r.src !== "blog"), naver: n((r) => r.src === "naver"), google: n((r) => r.src === "google"), catch: n((r) => r.src === "catch"), delivery: n((r) => r.src === "delivery"), blog: n((r) => r.src === "blog"), good: n((r) => r.good), bad: n((r) => r.bad) }; };
const starred = (r: Review) => `[${FROM[r.src]}${r.star !== null ? ` ★${r.star}` : ""}] ${r.text.replace(/\n+/g, " ") || "글 없이 별점만"}${r.sin ? " (신고)" : ""}`;
export function vocText(store: string, day: string, v: Voc, full = false) {
  const s = vocSum(v), bad = v.list.filter((r) => r.bad), txt = v.list.filter((r) => r.text);
  return [`[${store} VOC] ${fmtDay(day)} 데일리 리뷰`, `리뷰 ${s.all}건 (네이버 ${s.naver}, 구글 ${s.google}, 캐치 ${s.catch}, 배달 ${s.delivery}) / 블로그 ${s.blog}건`, `칭찬 ${s.good}건 / 미흡 ${s.bad}건${v.reply ? ` / 답글 ${v.reply[0]}/${v.reply[1]}` : ""}`, ...(v.sum?.summary ? ["", v.sum.summary] : []), ...PARTS.flatMap(([k, n]) => (v.sum?.[k]?.length ? ["", `■ ${n}`, ...v.sum[k].map((x) => `- ${x}`)] : [])),
    ...(bad.length ? ["", `■ 미흡 ${bad.length}건`, ...bad.map((r) => `- ${starred(r)}`)] : []), ...(full && txt.length ? ["", "■ 리뷰 원문", ...txt.map((r, i) => `${i + 1}. ${starred(r)}`)] : [])].join("\n");
}

// ── 전 지점 매출추이 ──────────────────────────────────
export const REGIONS = ["성수", "마포", "압구정", "용산", "마곡", "동탄"];
const SKY: Record<Half["w"], [string, string]> = { clear: ["☀️", "맑음"], partly: ["⛅", "구름 조금"], cloudy: ["☁️", "흐림"], fog: ["🌫️", "안개"], rain: ["🌧️", "비"], snow: ["❄️", "눈"], sleet: ["🌨️", "눈·비"] };
/** 매장에서 가까운 관측소: 동탄은 오산, 성수·압구정은 성남, 나머지는 김포 */
export const spotOf = (name: string) => (/동탄/.test(name) ? "RKSO" : /성수|압구정/.test(name) ? "RKSM" : "RKSS");
export const skyOf = (sky: Sky | undefined, name: string) => { const x = sky?.[spotOf(name)]; return ([["오전", x?.am], ["오후", x?.pm]] as const).flatMap(([n, h]) => (h ? [{ n, icon: SKY[h.w][0], word: SKY[h.w][1], t: h.t, h: h.h, wet: ["rain", "snow", "sleet"].includes(h.w) }] : [])); };
/** 보내는 글에 넣는 한 줄 */
export const skyText = (sky: Sky | undefined, name: string) => skyOf(sky, name).map((x) => `${x.n} ${x.icon}${x.t}℃`).join(" ");
export type Trend = { name: string; now: number | null; was: number | null };
const p2 = (now: number, was: number) => { const d = (now / was - 1) * 100; return `${d < 0 ? "▼" : "▲"} ${Math.abs(d).toFixed(2)}%`; };
export const rate = p2;
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
export function trendOf(l: Trend[]) {
  const sold = l.filter((x) => x.now !== null).sort((a, b) => b.now! - a.now!), both = l.filter((x) => x.now !== null && x.was), t = (x: Trend[], k: "now" | "was") => x.reduce((s, y) => s + (y[k] ?? 0), 0);
  return { sold, both: both.sort((a, b) => b.now! / b.was! - a.now! / a.was!), now: t(both, "now"), was: t(both, "was"), total: t(sold, "now"), miss: l.filter((x) => x.now === null), alone: sold.filter((x) => !x.was) };
}
export function trendText(day: string, l: Trend[], wx: Record<string, string>, wy: Record<string, string>) {
  const r = trendOf(l), prev = addDays(day, -7), w = REGIONS.filter((k) => wx[k] || wy[k]), some = r.both.length !== r.sold.length, c = (n: number) => n.toLocaleString("ko-KR");
  return [`[${fmtDay(day)} 전지점 매출추이 공유드립니다]`, ...(w.length ? ["", `■ 날씨 ${fmtDay(day)} vs ${fmtDay(prev)}`, ...w.map((k) => `${k} ${wx[k] || "-"} | ${wy[k] || "-"}`)] : []),
    "", "■ 매출 순위", ...r.sold.map((x, i) => `${i + 1}위 ${pet(x.name)} ${c(x.now!)}원`), `총매출: ${c(r.total)}원`, ...(r.miss.length ? [`아직 없는 매장: ${r.miss.map((x) => pet(x.name)).join(", ")}`] : []),
    ...(r.both.length ? ["", `■ 증감률 순위 (비교: ${md(prev)} ${"일월화수목금토"[new Date(prev + "T00:00:00Z").getUTCDay()]}요일)`, ...r.both.map((x, i) => `${i + 1}위 ${pet(x.name)} ${p2(x.now!, x.was!)}`),
      "", `전 지점 총 증감률: ${p2(r.now, r.was)}${some ? ` (비교할 수 있는 ${r.both.length}곳)` : ""}`, `${fmtDay(prev)} ${some ? "비교 매장 매출" : "총매출"}: ${c(r.was)}원`, `${fmtDay(day)} ${some ? "비교 매장 매출" : "총매출"}: ${c(r.now)}원`, `증감액: ${r.now >= r.was ? "+" : ""}${c(r.now - r.was)}원`] : [])].join("\n");
}
/** 지금 단체방에 올리는 매출추이 글을 읽는다. 매출과 두 날의 날씨 */
export function readTrend(text: string, stores: Store[]) {
  const sales: Record<string, number> = {}, wx: Record<string, string> = {}, wy: Record<string, string> = {};
  for (const l of text.split("\n")) {
    const m = l.match(/^\s*(?:\d+위\s*)?([가-힣 ]+?)\s+([\d,]{5,})\s*원?/), s = m && stores.find((x) => same(x.name) === same(m[1]) || pet(x.name) === m[1] || (m[1] === "샤신" && pet(x.name) === "샤용")); if (s) sales[s.id] ??= +m![2].replace(/,/g, "");
    const w = l.match(/^\s*(\S+)\s+(.+?)\s*\|\s*(.+?)\s*$/); if (w && REGIONS.includes(w[1])) { wx[w[1]] = w[2]; wy[w[1]] = w[3]; }
  }
  return { day: dayIn(text), sales, wx, wy };
}

// ── 카톡으로 보내기 ───────────────────────────────────
/** 휴대폰은 공유 창(카톡 방 고르기), 컴퓨터는 복사. 돌려주는 말은 화면에 띄울 안내 */
export async function sendOut(text: string, img?: Blob, name = "보고서.png"): Promise<string> {
  const phone = matchMedia("(pointer:coarse)").matches, file = img && new File([img], name, { type: "image/png" }), data: ShareData = file ? { files: [file] } : { text };
  if (phone && navigator.share && (!file || navigator.canShare?.(data))) { try { await navigator.share(data); return ""; } catch (e) { if ((e as Error).name === "AbortError") return ""; } }
  try { if (img) await navigator.clipboard.write([new ClipboardItem({ "image/png": img })]); else await navigator.clipboard.writeText(text); return `${img ? "사진을" : "글을"} 복사했어요. 카톡 방에 붙여넣으세요.`; }
  catch { if (!img) throw new Error("복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요."); const u = URL.createObjectURL(img), l = document.createElement("a"); l.href = u; l.download = name; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1e4); return "사진을 내려받았어요. 카톡 방에 올려주세요."; }
}
export type Card = { title: string; sub: string; tiles: [string, string, string?][]; bars?: [string, number][]; parts: { title: string; rows: [string, string?, ("up" | "down")?][] }[] };
/** 보고서 사진. 휴대폰에서 읽기 좋은 세로 한 장 */
export function draw(c: Card): Promise<Blob> {
  const W = 1080, P = 56, cv = document.createElement("canvas"), g = cv.getContext("2d")!, F = "Pretendard,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif", ink = "#23264a", mute = "#62668c", main = "#5563f0";
  const font = (n: number, w = 400) => { g.font = `${w} ${n}px ${F}`; };
  const wrap = (s: string, w: number) => { const out: string[] = []; let l = ""; for (const ch of s) { if (ch === "\n" || g.measureText(l + ch).width > w) { out.push(l); l = ch === "\n" ? "" : ch; } else l += ch; } out.push(l); return out; };
  const paint = (real: boolean) => {
    let y = P; const put = (s: string, x: number, yy: number, color: string, right = false) => { if (real) { g.fillStyle = color; g.textAlign = right ? "right" : "left"; g.fillText(s, x, yy); } }, box = (x: number, yy: number, w: number, h: number, color: string, r = 22) => { if (real) { g.fillStyle = color; g.beginPath(); g.roundRect(x, yy, w, h, r); g.fill(); } };
    g.textBaseline = "top"; font(50, 800); put(c.title, P, y, ink); y += 66; font(30); put(c.sub, P, y, mute); y += 62;
    const n = c.tiles.length, tw = (W - P * 2 - 20 * (n - 1)) / n, col = ["#e4ddff", "#d5eaff", "#ffe1cc", "#d2f3e3"];
    c.tiles.forEach(([k, v, s], i) => { const x = P + i * (tw + 20); box(x, y, tw, 168, col[i % 4]); font(26, 650); put(k, x + 24, y + 22, ink); let z = 46; font(z, 800); while (g.measureText(v).width > tw - 40 && z > 24) font(--z, 800); put(v, x + 24, y + 58, ink); font(24); put(s ?? "", x + 24, y + 122, mute); }); if (n) y += 196;
    if (c.bars?.length) { const m = Math.max(...c.bars.map((b) => b[1]), 1), bw = (W - P * 2 - 56) / c.bars.length; box(P, y, W - P * 2, 300, "#fff"); c.bars.forEach(([k, v], i) => { const h = 170 * v / m, x = P + 28 + i * bw, mid = x + bw / 2, bb = Math.min(60, bw - 12); box(mid - bb / 2, y + 236 - h, bb, Math.max(h, 2), v === m ? main : "#c7ccfa", 8); font(24, 700); if (real) { g.textAlign = "center"; g.fillStyle = ink; if (v) g.fillText(String(v), mid, y + 206 - h); font(24); g.fillStyle = mute; g.fillText(k, mid, y + 250); } }); y += 328; }
    for (const p of c.parts) { const top = y, inner = (r: boolean) => { y = top + 26; font(30, 800); if (r) put(p.title, P + 28, y, ink); y += 52; for (const [a, b, tone] of p.rows) { font(28, 700); const w = b ? g.measureText(b).width + 24 : 0; if (r && b) put(b, W - P - 28, y, tone === "down" ? "#d02a56" : tone === "up" ? "#0c7a52" : ink, true); font(28); for (const l of wrap(a, W - P * 2 - 56 - w)) { if (r) put(l, P + 28, y, ink); y += 42; } y += 6; } y += 18; }; inner(false); box(P, top, W - P * 2, y - top, "#fff"); if (real) inner(true); y += 24; }
    return y + P - 24;
  };
  cv.width = W; cv.height = 10; const h = Math.min(paint(false), 16000); cv.height = h; g.fillStyle = "#f3f4ff"; g.fillRect(0, 0, W, h); paint(true);
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error("사진을 만들지 못했어요."))), "image/png"));
}

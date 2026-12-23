import type { Brief, MenuItem } from "./api";

/** 요청 양식. 항목 이름과 순서는 회사에서 쓰는 원문 그대로다. used_for, size, copy는 업무 표의 칸에, 나머지는 form에 저장한다 */
export type Field = { k: string; name: string; long?: boolean; pick?: string[]; hint?: string; optional?: boolean };
export type Form = { id: string; name: string; fields: Field[]; photos: { slot: Slot; name: string; optional?: boolean; /** 요청할 때는 묻지 않고 나중에 올린다 */ after?: boolean }[] };
export type Slot = "food" | "ref";
export const FORMS: Form[] = [
  { id: "menu", name: "메뉴 변경·특이사항", photos: [{ slot: "food", name: "변경 후 사진 (플레이팅 변경 시)" }], fields: [
    { k: "sort", name: "구분", pick: ["메뉴 변경", "매장 특이사항"] }, { k: "when", name: "적용일(기간)", hint: "예: 1/5부터, 1/5~1/31" }, { k: "change", name: "변경 내용", long: true }] },
  { id: "design", name: "디자인 요청", photos: [{ slot: "food", name: "음식 사진" }, { slot: "ref", name: "레퍼런스 이미지", optional: true }], fields: [
    { k: "goal", name: "제작 목적" }, { k: "used_for", name: "사용 위치", hint: "예: 입간판, 메뉴판, 인스타그램" }, { k: "size", name: "디자인 사이즈", hint: "예: 600×1800mm" }, { k: "point", name: "가장 강조할 내용 1가지" },
    { k: "copy", name: "필수 문구", long: true }, { k: "tell", name: "전달하고 싶은 내용", long: true }, { k: "mood", name: "원하는 분위기와 방향", long: true }, { k: "ref", name: "레퍼런스에서 참고할 부분", long: true, optional: true }] },
  { id: "shoot", name: "촬영 요청", photos: [{ slot: "ref", name: "참고 사진", optional: true }, { slot: "food", name: "찍은 사진", after: true }], fields: [
    { k: "what", name: "찍을 메뉴나 공간", long: true, hint: "예: 버섯전골, 창가 자리" }, { k: "tell", name: "메모", long: true, optional: true, hint: "준비할 것, 원하는 느낌" }] },
  { id: "hire", name: "공고 요청", photos: [], fields: [
    { k: "part", name: "모집 분야", pick: ["홀", "주방", "홀 / 주방"] }, { k: "rank", name: "직급" }, { k: "job", name: "담당 업무", long: true }, { k: "need", name: "지원 자격", long: true }, { k: "hours", name: "근무 시간" }, { k: "pay", name: "급여" }, { k: "contact", name: "입사 지원 담당자" }] },
];
/** 무엇을 만드는지. 원문 양식에 없는 칸이라 form.make에 따로 담고, 여러 개면 쉼표로 잇는다 */
export const MAKES = ["메뉴판", "POP", "티오더", "배너", "포스터", "SNS 이미지"];
/** 매장에서 꼭 적을 칸. 나머지는 접어 둔다 */
export const SHORT = ["what", "tell", "sort", "when", "change", "part", "rank", "hours", "pay", "contact"];
export const makesOf = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
export type Answers = Record<string, string>;
const COLS = ["used_for", "size", "copy"] as const;
export const formOf = (id?: string) => FORMS.find((f) => f.id === id) ?? FORMS[1];
export const answersOf = (b: Brief | null | undefined): Answers => ({ ...b?.form, ...(b && { used_for: b.used_for, size: b.size, copy: b.copy }) });
/** 저장할 모양으로 나눈다. 다른 양식의 답은 버린다 */
export function split(id: string, v: Answers) {
  const has = (k: string) => (formOf(id).fields.some((f) => f.k === k) ? (v[k] ?? "").trim() : "");
  return { brief: Object.fromEntries(COLS.map((k) => [k, k === "copy" ? has(k) : has(k).slice(0, 200)])), form: { type: id, ...(id !== "hire" && makesOf(v.make).length && { make: makesOf(v.make).join(", ").slice(0, 200) }), ...Object.fromEntries(["by", "tel"].filter((k) => v[k]?.trim()).map((k) => [k, v[k].trim().slice(0, 60)])), ...Object.fromEntries(formOf(id).fields.filter((f) => !COLS.includes(f.k as never) && has(f.k)).map((f) => [f.k, has(f.k)])) } as Answers };
}
/** 제목을 비워두면 양식에서 짧게 만든다 */
export function titleOf(id: string, v: Answers, menu = "") {
  const one = (s?: string) => (s ?? "").trim().split("\n")[0].slice(0, 50);
  if (id === "hire") return [one(v.part), one(v.rank), "채용 공고"].filter(Boolean).join(" ");
  if (id === "shoot") return `촬영: ${one(v.what) || "메뉴"}`;
  if (id === "menu") return [one(v.sort) || "메뉴 변경", one(v.change)].filter(Boolean).join(": ");
  return one(v.point) || one(v.goal) || (one(v.used_for) ? `${one(v.used_for)} 디자인` : [one(menu), makesOf(v.make)[0]].filter(Boolean).join(" ") || "디자인 요청");
}
export const itemText = (m: MenuItem) => [m.name, m.price !== null && `${m.price.toLocaleString("ko-KR")}원`, m.ing && `재료 ${m.ing}`].filter(Boolean).join(" / ");

const flat = (s: string) => s.replace(/\([^)]*\)/g, "").replace(/[\s*·•▶■□\-[\]]/g, "");
// 촬영 요청은 받은 글로 오는 양식이 없어 뺀다. ‘메모:’ 같은 흔한 말이 다른 양식의 글을 끊지 않게
const LABELS = FORMS.filter((f) => f.id !== "shoot").flatMap((f) => [...f.fields.map((x) => ({ f: f.id, k: x.k, key: flat(x.name) })), ...f.photos.map((p) => ({ f: f.id, k: "", key: flat(p.name) }))]);
/** 카톡으로 받은 양식 글을 칸으로 나눈다. ‘항목: 내용’ 줄을 찾고, 항목이 없는 줄은 앞 항목에 붙인다 */
export function readForm(text: string): { id: string; v: Answers; shop: string } | null {
  const v: Record<string, Answers> = {}, hit: Record<string, number> = {}; let at: { f: string; k: string }[] = [], shop = "", make = "";
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim(); if (/^[-=_─]{4,}$/.test(line)) { at = []; continue; }
    // 이름 안에 괄호와 쌍점이 있을 수 있어, 괄호를 건너뛴 첫 쌍점에서 나눈다
    const m = line.match(/^((?:[^:：(]|\([^)]*\))+)[:：]\s*(.*)$/), key = m ? flat(m[1]) : "";
    if (key === "제작물종류") { at = []; make = m![2].trim(); continue; }
    if (key === "매장명" || key === "매장") { shop = m![2]; at = []; continue; }
    const l = key ? LABELS.filter((x) => x.key === key) : [];
    if (l.length) { at = l; for (const x of l) { hit[x.f] = (hit[x.f] ?? 0) + 1; if (x.k) (v[x.f] ??= {})[x.k] = m![2].trim(); } }
    else if (line && !/양식$/.test(line) && !/^\(선택\s*사항\)$/.test(line)) for (const x of at) if (x.k) { const o = v[x.f][x.k]; v[x.f][x.k] = o ? o + "\n" + line : line; }
  }
  // 여러 양식이 함께 붙어 있으면 실제로 채워진 것을 고른다
  const full = (id: string) => Object.values(v[id] ?? {}).filter(Boolean).length, id = Object.keys(hit).sort((a, b) => full(b) - full(a) || hit[b] - hit[a])[0];
  if (!id) return null;
  const a: Answers = { ...v[id], ...(make && { make }) };
  for (const f of formOf(id).fields) if (f.pick && a[f.k]) { const x = a[f.k].replace(/\s/g, ""); a[f.k] = [...f.pick].reverse().find((p) => p.replace(/\s/g, "") === x) ?? f.pick.find((p) => x.includes(p.replace(/\s/g, ""))) ?? ""; }
  // 종류가 안 적혀 있으면 사용 위치에 나온 이름으로 채워 둔다
  if (!a.make && a.used_for) { const x = a.used_for.replace(/\s/g, "").toUpperCase(), l = MAKES.filter((k) => x.includes(k.replace(/\s/g, "").toUpperCase())); if (l.length) a.make = l.join(", "); }
  return { id, v: a, shop };
}

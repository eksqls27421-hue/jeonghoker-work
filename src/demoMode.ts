/** 예시 화면. 켜져 있으면 서버와 전혀 주고받지 않고 demo.ts의 지어낸 내용만 보여준다. 이 창에서만 켜지고 로그인은 그대로 남는다 */
export const DEMO_ROLES = [["ceo", "대표"], ["lead", "팀장"], ["marketer", "마케터"], ["designer", "디자이너"], ["manager", "점장"], ["captain", "캡틴"], ["staff", "직원"], ["parttime", "알바"], ["accountant", "경리"]] as const;
const KEY = "work-app-demo", asked = () => location.hash.match(/^#\/demo(?:\/(\w+))?\/?$/), known = (r?: string | null) => DEMO_ROLES.find(([k]) => k === r)?.[0];
const keep = (r: string | null) => { try { if (r) sessionStorage.setItem(KEY, r); else sessionStorage.removeItem(KEY); return true; } catch { return false; } };
const start = (): string | null => {
  const m = asked(); if (m) { const r = known(m[1]) ?? "ceo"; keep(r); history.replaceState(null, "", "#/"); return r; }
  try { return known(sessionStorage.getItem(KEY)) ?? null; } catch { return null; }
};
export const DEMO = start();
export const DEMO_NO = "예시 화면이라 저장되지 않아요.";
/** 내용을 통째로 바꾸므로 화면을 새로 연다 */
export const showDemo = (role: string) => { location.hash = `#/demo/${role}`; };
export const leaveDemo = () => { keep(null); history.replaceState(null, "", "#/"); location.reload(); };
addEventListener("hashchange", () => { if (asked()) location.reload(); });
export const demoFetch: typeof fetch = async (input, init) => (await import("./demo")).answer(new Request(input, init), DEMO!);
const N: Record<string, number> = { ceo: 1, lead: 2, marketer: 3, designer: 5, accountant: 6, manager: 27, captain: 9, staff: 7, parttime: 8 };
/** 예시에서 나인 사람 */
export const DEMO_ID = DEMO && `00000000-0000-4000-8000-${String(N[DEMO]).padStart(12, "0")}`;

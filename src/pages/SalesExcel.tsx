import { loadBoards, loadNumbers, type Store } from "../api";
import { Excel, type XRow } from "../excel";
import { addDays, fmtDay, fmtRate, today, won } from "../lib";
import { monthDays } from "../month";
import { pickers } from "./Numbers";

/** 서버는 한 번에 1000줄까지 준다: 13곳 × 49일이라 두 번에 나눠 읽는다 */
async function readSales(all: string[]) {
  const half = Math.ceil(all.length / 2), r = await Promise.all([all.slice(0, half), all.slice(half)].filter((l) => l.length).map((l) => Promise.all([loadNumbers(l), loadBoards(l, ["sales"])])));
  return { n: r.flatMap((x) => x[0]), b: r.flatMap((x) => x[1]) };
}
const upto = (from: string, to: string) => { const l: string[] = []; for (let x = from; x <= to && x <= today(); x = addDays(x, 1)) l.push(x); return l; };
/** 그 달 매출을 매장마다 하루 한 줄로 */
export function SalesExcel({ month, stores }: { month: string; stores: Store[] }) {
  const rows = async (): Promise<XRow[]> => { const days = monthDays(month + "-01").filter((d) => d.startsWith(month)), got = await readSales(upto(addDays(days[0], -7), days.at(-1)!)), { cut } = pickers(got.n, got.b);
    return days.flatMap((d) => stores.flatMap((s) => { const c = cut(s.id, d); if (!c || c.wip || c.total === null) return []; const was = cut(s.id, addDays(d, -7))?.total ?? null; return [{ id: `${s.id}${d}`, name: `${s.name} ${fmtDay(d)}`, sub: `${won(c.total)}${was ? ` · ${fmtRate(c.total, was)}` : ""}`, cells: [d, s.name, c.card, c.cash, c.delivery, c.total, was, was === null ? null : c.total - was, was ? fmtRate(c.total, was) : ""] }]; })); };
  return <Excel key={month + stores.length} name={`매출 ${month}`} cols={["날짜", "매장", "카드", "현금", "배달", "합계", "지난주 같은 요일", "차이", "차이(%)"]} rows={rows} />;
}

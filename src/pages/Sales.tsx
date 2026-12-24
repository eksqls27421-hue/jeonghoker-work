import { useEffect, useState } from "react";
import { addDays, today, useApp } from "../lib";
import { Page } from "../ui";
import { MonthView } from "./Month";
import { useStores } from "./Shops";
import { TrendView } from "./Trend";

/** 매출만 모은 곳: 하루의 매출 순위와 지난주 비교, 달의 누적 그래프. 매장은 자기 매장의 누적만 */
export function Sales({ arg }: { arg?: string }) {
  const a = useApp(), stores = useStores(), hq = a.role.side === "hq", link = /^\d{4}-\d\d-\d\d$/.test(arg ?? "") ? arg! : "", [tab, setTab] = useState<"day" | "month">("day"), [day, setDay] = useState(link || addDays(today(), -1));
  useEffect(() => { if (link) { setTab("day"); setDay(link); } }, [link]);
  const month = !hq || tab === "month";
  return <Page title="매출" action={month ? undefined : <div className="btns"><button aria-label="전날" onClick={() => setDay(addDays(day, -1))}>이전</button><input type="date" aria-label="날짜" max={today()} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /><button aria-label="다음 날" disabled={day >= today()} onClick={() => setDay(addDays(day, 1))}>다음</button></div>}>
    {hq && <div className="chips" role="group" aria-label="매출 종류">{([["day", "하루 순위"], ["month", "월 누적"]] as const).map(([k, n]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>}
    {month ? <MonthView stores={stores} /> : <TrendView key={day} day={day} stores={stores} />}</Page>;
}

import { useState } from "react";
import { addDays, today, useApp } from "../lib";
import { Page } from "../ui";
import { Overview, QuickNumbers } from "./Numbers";
import { useStores } from "./Shops";

/** 매출, 예약, 촬영을 한곳에서. 매장은 자기 매장만, 본사는 담당 매장 전체 */
export function Today({ arg }: { arg?: string }) {
  const a = useApp(), stores = useStores(), [day, setDay] = useState(arg?.match(/^\d{4}-\d\d-\d\d$/)?.[0] ?? today()), [quick, setQuick] = useState<string | null>(null), [n, bump] = useState(0), last = addDays(today(), 14);
  return <Page title="오늘" action={<div className="btns"><button aria-label="전날" onClick={() => setDay(addDays(day, -1))}>이전</button><input type="date" aria-label="날짜" max={last} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /><button aria-label="다음 날" disabled={day >= last} onClick={() => setDay(addDays(day, 1))}>다음</button></div>}>
    <Overview day={day} stores={stores} n={n} onQuick={a.role.can_report && day <= today() ? setQuick : undefined} />
    {quick && <QuickNumbers store={quick} day={day} onClose={() => setQuick(null)} onSaved={() => { setQuick(null); bump((x) => x + 1); }} />}
  </Page>;
}

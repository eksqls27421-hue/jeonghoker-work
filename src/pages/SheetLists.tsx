import { useEffect, useState } from "react";
import { loadSheet, type AgencyPay, type Dazong } from "../api";
import { Excel } from "../excel";
import { fmtDay, fmtTime, inCo, today, useApp, won } from "../lib";
import { Fold } from "../ui";

function useSheet<T>(kind: "dazong" | "pay") {
  const a = useApp(), [all, setAll] = useState<Awaited<ReturnType<typeof loadSheet<T>>>>([]);
  // 아직 시트를 잇지 않았거나 못 읽으면 칸을 숨긴다
  useEffect(() => { let on = true; loadSheet<T>(kind).then((x) => on && setAll(x), () => undefined); return () => { on = false; }; }, [kind]);
  const mine = all.filter((x) => inCo(a, x.company_id));
  return { rows: mine.flatMap((x) => x.rows), at: mine.map((x) => x.synced_at).sort().at(-1) };
}
const left = (to: string) => Math.round((+new Date(to) - +new Date(today())) / 864e5);

/** 따종디엔핑 입점 기간. 먼저 끝나는 매장부터 */
export function DazongTerms() {
  const { rows, at } = useSheet<Dazong>("dazong"), on = rows.filter((x) => x.to).sort((x, y) => x.to.localeCompare(y.to)), off = rows.filter((x) => !x.to), live = on.filter((x) => left(x.to) >= 0), soon = live.filter((x) => left(x.to) <= 30);
  if (!rows.length) return null;
  return <section className="panel slim gap"><Fold title="따종 입점 기간" sum={soon.length ? `곧 끝나요 ${soon.length}곳` : live.length ? `${live.length}곳 · 가장 먼저 끝나는 날 ${live[0].to.slice(0, 4)}년 ${fmtDay(live[0].to)}` : "입점 중인 매장 없음"}>
    {on.map((x) => { const d = left(x.to); return <p key={x.store + x.to} className="payrow keep"><span><b>{x.url ? <a className="plain" href={x.url} target="_blank" rel="noreferrer">{x.store}</a> : x.store}</b><br /><small>{[x.from && `${x.from}부터`, `${x.to}까지`, x.plan].filter(Boolean).join(" · ")}</small></span><em className={`tag ${d < 0 ? "" : d <= 30 ? "peach" : "mint"}`}>{d < 0 ? "끝남" : `${d}일 남음`}</em></p>; })}
    {off.map((x) => <p key={x.store} className="payrow keep"><span><b>{x.store}</b><br /><small>{x.plan}</small></span><em className="tag">{x.state || "미등록"}</em></p>)}
    {at && <p className="hint">{fmtTime(at)} 시트 기준이에요. 30일과 7일 남았을 때 알려드려요.</p>}</Fold></section>;
}

/** 대행사 입금현황: 아직 안 나간 것이 먼저, 나간 것은 달마다 */
export function AgencyPays() {
  const { rows, at } = useSheet<AgencyPay>("pay"), done = rows.filter((x) => x.state === "입금완료"), wait = rows.filter((x) => x.state !== "입금완료"), sum = (l: AgencyPay[]) => won(l.reduce((n, x) => n + x.sum, 0)), months = [...new Set(done.map((x) => x.paid.slice(0, 7)))].sort().reverse(), [n, setN] = useState(3);
  if (!rows.length) return <p className="empty">아직 받은 입금현황이 없어요. 관리자가 직원 화면의 ‘자동 연결’에서 시트를 이으면 보여요.</p>;
  const row = (x: AgencyPay, i: number) => <p key={i} className="payrow keep"><span><b>{x.agency}</b> {x.store}<br /><small>{[x.what, x.bill && `계산서 ${x.bill}`, x.state !== "입금완료" ? x.state : x.paid && fmtDay(x.paid)].filter(Boolean).join(" · ")}</small></span><strong className="amt">{won(x.sum)}</strong></p>;
  return <>
    <div className="btns tools"><Excel name="대행사 입금현황" cols={["대행사", "지점", "작업 내용", "합계", "세금계산서", "입금 상태", "입금일"]} rows={() => rows.map((x, i) => ({ id: String(i), name: `${x.agency} ${won(x.sum)}`, sub: [x.store, x.state, x.paid].filter(Boolean).join(" · "), cells: [x.agency, x.store, x.what, x.sum, x.bill, x.state, x.paid] }))} /></div>
    <Fold title="입금 전" sum={wait.length ? `${wait.length}건 · ${sum(wait)}` : "없음"} open={wait.length > 0}>{wait.map(row)}{!wait.length && <p className="empty">남은 입금이 없어요.</p>}</Fold>
    {months.slice(0, n).map((m) => { const l = done.filter((x) => x.paid.startsWith(m) && (m || !x.paid)).sort((x, y) => y.paid.localeCompare(x.paid)); return <Fold key={m} title={m ? `${+m.slice(0, 4)}년 ${+m.slice(5)}월 입금` : "입금일 없음"} sum={`${l.length}건 · ${sum(l)}`}>{l.map(row)}</Fold>; })}
    {months.length > n && <button className="link wide" onClick={() => setN(99)}>지난 달 더 보기</button>}
    {at && <p className="hint">{fmtTime(at)} 시트 기준이에요. 고칠 것은 시트에서 고치면 여기에도 바뀌어요.</p>}
  </>;
}

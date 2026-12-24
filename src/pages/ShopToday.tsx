import { useEffect, useState } from "react";
import { loadBoards, loadNumbers, type Board, type Numbers } from "../api";
import type { Book } from "../boards";
import { BookBoard } from "./BookView";
import { addDays, man, today, useApp } from "../lib";
import { Diff, pickers } from "./Numbers";
import { useStores } from "./Shops";

/** 매장 홈의 요약: 점주·점장·매니저·캡틴은 매출과 예약, 직원·알바는 예약만. 누르면 오늘 화면이 열린다 */
export function ShopToday() {
  const a = useApp(), stores = useStores(), now = today(), last = addDays(now, -1), full = a.role.can_report, [got, setGot] = useState<{ n: Numbers[]; b: Board[] }>(), [bad, setBad] = useState(false);
  useEffect(() => { let on = true; const days = full ? [now, last, addDays(last, -7), addDays(now, -7)] : [now]; Promise.all([full ? loadNumbers(days) : [], loadBoards(days, full ? ["sales", "book"] : ["book"])]).then(([n, b]) => { if (on) { setGot({ n, b }); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [now, last, full, a.tick.reports]);
  const wait = bad ? "불러오지 못했어요" : "불러오는 중", { cut, book } = pickers(got?.n ?? [], got?.b ?? []);
  return <>{stores.map((s) => { const b = got?.b.find((x) => x.kind === "book" && x.day === now && x.store_id === s.id)?.data as unknown as Book | undefined, rows = b?.rows ?? [], told = rows.length ? null : book(s.id, now), t = cut(s.id, now)?.total ?? null, sum = t ?? cut(s.id, last)?.total ?? null;
    return <section key={s.id} className="shoptoday">{stores.length > 1 && <h2>{s.name}</h2>}
      <div className="tiles">{full && <a className="tile lilac" href="#/today/daily"><span>{t !== null ? "오늘 매출" : "어제 매출"}</span><strong className="mid">{sum !== null ? man(sum) : "-"}</strong><small>{!got ? wait : sum === null ? "아직 적은 매출이 없어요" : <Diff now={sum} was={cut(s.id, addDays(t !== null ? now : last, -7))?.total ?? null} />}</small></a>}
        {!rows.length && <a className="tile sky" href={`#/shops/book-${now}`}><span>오늘 예약</span><strong className="mid">{told ? `${Number(told.d[told.b.sum]) || 0}건` : "-"}</strong><small>{!got ? wait : told ? "보고에 적은 숫자예요" : "아직 들어온 예약이 없어요"}</small></a>}</div>{rows.length > 0 && <><BookBoard name={s.name} day={now} b={b!} /><a className="morelink" href={`#/shops/book-${now}`}>오늘 예약 자세히 보기</a></>}</section>; })}</>;
}

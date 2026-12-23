import { useEffect, useState } from "react";
import { APP_KEY, APP_URL, collectSetup, linkState, say, trialSetup, type LinkState } from "../api";
import { fmtTime, useApp } from "../lib";
import { Fold } from "../ui";
import source from "../sheet-sync.js?raw";

const idOf = (s: string) => s.match(/\/d\/([\w-]{20,})/)?.[1] ?? (/^[\w-]{20,}$/.test(s.trim()) ? s.trim() : "");
const MORE = [["sales", "전 지점 매출"], ["dazong", "따종 입점 기간"], ["pay", "대행사 입금현황"]] as const;
/** 관리자만: 구글 시트와 수집 컴퓨터를 어플에 잇는다 */
export function Links() {
  const a = useApp(), [s, setS] = useState<LinkState>(), [code, setCode] = useState(""), [pc, setPc] = useState(""), [m, setM] = useState(""), [b, setB] = useState(""), [k, setK] = useState(""), [more, setMore] = useState<Record<string, string>>({}), [msg, setMsg] = useState("");
  const load = () => { linkState().then(setS, (e) => setMsg(say(e))); };
  useEffect(load, []);
  const make = async () => {
    if (s?.key && !confirm("새로 만들면 지금 돌고 있는 연결은 끊겨요. 구글에 붙인 글을 새것으로 바꿔야 해요. 만들까요?")) return;
    try { const x = await trialSetup(idOf(m), idOf(b), idOf(k), ...MORE.map(([x]) => idOf(more[x] ?? "")) as [string, string, string]); if (x.need) { setMsg("두 시트의 주소를 넣어주세요."); return; } setCode(Object.entries({ __APP__: APP_URL, __APP_KEY__: APP_KEY, __SECRET__: x.key, __MASTER__: x.master, __BOT__: x.bot, __MUK__: x.muk, __SALES__: x.sales, __DAZONG__: x.dazong, __PAY__: x.pay }).reduce((t, [k, v]) => t.replace(`"${k}"`, () => JSON.stringify(v)), source)); setMsg(""); load(); } catch (e) { setMsg(say(e)); }
  };
  const makePc = async () => { if (s?.collect && !confirm("새로 만들면 지금 쓰는 열쇠는 못 써요. 만들까요?")) return; try { setPc(await collectSetup()); load(); } catch (e) { setMsg(say(e)); } };
  const copy = (t: string) => a.quick(() => navigator.clipboard.writeText(t), "복사했어요.");
  if (!s) return msg ? <p className="late">{msg}</p> : null;
  return <section className="panel slim"><h2>자동 연결</h2>
    <Fold title="구글 시트" sum={s.trials || s.sales || s.tables ? [s.trials && `체험단 ${s.lists}개 · ${fmtTime(s.trials)}`, s.sales && `매출 ${fmtTime(s.sales)}`, s.tables && `따종·입금 ${fmtTime(s.tables)}`].filter(Boolean).join(" / ") : s.key ? "아직 받은 내용이 없어요" : "연결 전"}>
      <p className="hint">먹스타·체험단, 전 지점 매출, 따종 입점 기간, 대행사 입금현황을 가져와요. 시트는 비공개 그대로 두고 읽기만 해요. 체험단 예산과 비용은 가져오지 않아요. 매출은 매장 보고가 없는 날을 채우고, 본사가 직접 적은 숫자는 바꾸지 않아요.</p>
      {(!s.ready || MORE.some(([x]) => !s.sheets.includes(x))) && <div className="form">{!s.ready && <><label className="wide">체험단 전체 진행 시트 주소<input value={m} onChange={(e) => setM(e.target.value)} /></label><label className="wide">체험단 알림봇 시트 주소<input value={b} onChange={(e) => setB(e.target.value)} /></label><label className="wide">먹스타 일정 시트 주소 (있으면)<input value={k} onChange={(e) => setK(e.target.value)} /></label></>}{MORE.filter(([x]) => !s.sheets.includes(x)).map(([x, name]) => <label key={x} className="wide">{name} 시트 주소 (있으면)<input value={more[x] ?? ""} onChange={(e) => setMore({ ...more, [x]: e.target.value })} /></label>)}</div>}
      {!code ? <button className="main" onClick={() => void make()} disabled={!s.ready && !(idOf(m) && idOf(b))}>{s.key ? "연결 글 새로 만들기" : "연결 글 만들기"}</button> : <><ol className="steps"><li><button className="main" onClick={() => void copy(code)}>연결 글 복사</button></li><li><a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">구글 스크립트 새로 만들기</a>를 열어요. 시트를 만든 구글 계정이어야 해요.</li><li>있던 글을 모두 지우고 붙여넣은 뒤 저장해요.</li><li>위쪽에서 <b>start</b>를 고르고 <b>실행</b>을 눌러 권한을 허용해요.</li></ol><p className="hint">연결 글에는 열쇠가 들어 있어요. 다른 사람에게 보내지 마세요. 이 화면을 닫으면 다시 볼 수 없어요.</p></>}
    </Fold>
    <Fold title="예약·리뷰 수집 컴퓨터" sum={s.boards ? `${fmtTime(s.boards)}에 받음` : s.collect ? "아직 받은 내용이 없어요" : "연결 전"}>
      <p className="hint">네이버·구글·캐치테이블에서 모은 예약과 리뷰를 어플로 보내는 컴퓨터예요. 열쇠는 그 컴퓨터의 보내기 프로그램에만 넣어요.</p>
      {pc ? <><p className="readout"><b>{pc}</b></p><div className="btns"><button className="main" onClick={() => void copy(pc)}>열쇠 복사</button></div><p className="hint">이 화면을 닫으면 다시 볼 수 없어요.</p></> : <button onClick={() => void makePc()}>{s.collect ? "열쇠 새로 만들기" : "열쇠 만들기"}</button>}
    </Fold>
    {msg && <p className="late" role="alert">{msg}</p>}</section>;
}

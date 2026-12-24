import { useEffect, useState } from "react";
import { canPush, pingMe, registerPush, say, server } from "../api";
import { DEMO } from "../demoMode";
import { useApp } from "../lib";

const LATER = "work-app-push-later", OFF = "work-app-push-off";
/** 설정에서 이 기기 알림을 껐는지 */
export const pushOff = () => { try { return localStorage.getItem(OFF) === "1"; } catch { return false; } };
export const setPushOff = (v: boolean) => { try { if (v) localStorage.setItem(OFF, "1"); else localStorage.removeItem(OFF); } catch { /* 저장이 막히면 다음에 열 때 다시 켜질 뿐이다 */ } };
/** 알림이 정말 뜨는지 스스로 확인하는 단추. 안 뜨면 볼 곳을 알려준다 */
export function PingButton() {
  const a = useApp(), [n, setN] = useState<number | null>(null), [busy, setBusy] = useState(false);
  if (!server.cancel) return null;
  return <div className="ping"><button type="button" disabled={busy || DEMO !== null} onClick={async () => { setBusy(true); await a.quick(async () => { await registerPush(); setN(await pingMe()); }); setBusy(false); }}>{busy ? "보내는 중" : "시험 알림 보내기"}</button>
    {n !== null && <p className="hint" role="status">{n ? `내 기기 ${n}대로 보냈어요. 1분 안에 안 뜨면 휴대폰은 설정의 알림에서, 컴퓨터는 윈도우 설정의 알림에서 이 어플이나 크롬을 켜주세요. 방해 금지도 꺼져 있어야 해요.` : "등록된 기기가 없어요. 알림을 껐다가 다시 켜주세요."}</p>}</div>;
}
/** 알림 켜기 안내. 이미 켠 기기는 조용히 등록만 새로 한다 */
export function Alerts() {
  const a = useApp(), [state, setState] = useState(() => (canPush() ? Notification.permission : "none")), [busy, setBusy] = useState(false), [now, setNow] = useState(false), [hide, setHide] = useState(() => { try { return Date.now() < Number(localStorage.getItem(LATER) ?? 0); } catch { return false; } });
  useEffect(() => { if (state === "granted" && !DEMO && !pushOff()) registerPush().catch((e) => console.warn("push", say(e))); }, [state]);
  const ios = /iP(hone|ad)/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1), later = () => { setHide(true); try { localStorage.setItem(LATER, String(Date.now() + 2 * 864e5)); } catch { /* 다음에 다시 보일 뿐이다 */ } };
  if (DEMO || hide || pushOff() || (state === "granted" && !now)) return null;
  return <section className="panel notice"><p>{state === "granted" ? <><b>알림을 켰어요</b><br />새 소식이 오면 이 기기에 알림창이 떠요.</> : state === "none" ? (ios ? <><b>아이폰 알림 켜기</b><br />사파리에서 공유를 누르고 ‘홈 화면에 추가’를 고른 뒤, 홈 화면의 어플을 열어주세요.</> : <><b>여기서는 알림을 켤 수 없어요</b><br />카톡 안에서 열었다면 크롬으로 다시 열어주세요.</>) : state === "denied" ? <><b>알림이 막혀 있어요</b><br />주소창 왼쪽 단추나 휴대폰 설정에서 이 어플의 알림을 허용해 주세요.</> : <><b>알림창을 켜주세요</b><br />대화, 지시와 요청, 승인 결과, 일정 변경과 취소가 바로 떠요.</>}</p>
    <div className="btns">{state === "granted" ? <PingButton /> : state === "default" && <button className="main" disabled={busy} onClick={async () => { setBusy(true); const p = await Notification.requestPermission(); if (p === "granted" && await a.quick(registerPush)) setNow(true); setState(p); setBusy(false); }}>알림 켜기</button>}<button onClick={() => (state === "granted" ? setNow(false) : later())}>{state === "granted" ? "닫기" : "나중에"}</button></div></section>;
}

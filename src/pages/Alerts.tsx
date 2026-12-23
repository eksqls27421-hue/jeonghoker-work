import { useEffect, useState } from "react";
import { canPush, registerPush, say } from "../api";
import { DEMO } from "../demoMode";
import { useApp } from "../lib";

const LATER = "work-app-push-later", OFF = "work-app-push-off";
/** 설정에서 이 기기 알림을 껐는지 */
export const pushOff = () => { try { return localStorage.getItem(OFF) === "1"; } catch { return false; } };
export const setPushOff = (v: boolean) => { try { if (v) localStorage.setItem(OFF, "1"); else localStorage.removeItem(OFF); } catch { /* 저장이 막히면 다음에 열 때 다시 켜질 뿐이다 */ } };
/** 휴대폰 알림 켜기 안내. 이미 켠 기기는 조용히 등록만 새로 한다 */
export function Alerts() {
  const a = useApp(), [state, setState] = useState(() => (canPush() ? Notification.permission : "none")), [busy, setBusy] = useState(false), [hide, setHide] = useState(() => { try { return Date.now() < Number(localStorage.getItem(LATER) ?? 0); } catch { return false; } });
  useEffect(() => { if (state === "granted" && !DEMO && !pushOff()) registerPush().catch((e) => console.warn("push", say(e))); }, [state]);
  const ios = /iP(hone|ad)/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1), later = () => { setHide(true); try { localStorage.setItem(LATER, String(Date.now() + 7 * 864e5)); } catch { /* 다음에 다시 보일 뿐이다 */ } };
  if (DEMO || hide || pushOff() || state === "granted" || (state === "none" && !ios)) return null;
  return <section className="panel notice"><p>{state === "none" ? <><b>아이폰 알림 켜기</b><br />사파리에서 공유를 누르고 ‘홈 화면에 추가’를 고른 뒤, 홈 화면의 어플을 열어주세요.</> : state === "denied" ? <><b>알림이 막혀 있어요</b><br />휴대폰이나 브라우저 설정에서 이 어플의 알림을 허용해 주세요.</> : <><b>새 글 알림을 받으시겠어요?</b><br />어플을 닫아도 대화와 업무 소식이 와요.</>}</p>
    <div className="btns">{state === "default" && <button className="main" disabled={busy} onClick={async () => { setBusy(true); const p = await Notification.requestPermission(); if (p === "granted") await a.quick(registerPush, "이 기기로 알림을 보내드릴게요."); setState(p); setBusy(false); }}>알림 켜기</button>}<button onClick={later}>나중에</button></div></section>;
}

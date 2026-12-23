import { useEffect, useState } from "react";
import { Sheet } from "../ui";

type Ask = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let ask: Ask | null = null;
const told = new Set<() => void>(), tell = () => told.forEach((f) => f());
// 화면이 그려지기 전에 올 수 있어 파일을 읽을 때부터 듣는다
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e as Ask; tell(); });
addEventListener("appinstalled", () => { ask = null; tell(); });

const ua = navigator.userAgent, mac = ua.includes("Macintosh"), ios = /iP(hone|ad|od)/.test(ua) || (mac && navigator.maxTouchPoints > 1), android = ua.includes("Android"), kakao = /KAKAOTALK/i.test(ua), inApp = kakao || /NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(ua);
const installed = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

function steps(): string[] {
  if (inApp) return [`지금은 ${kakao ? "카카오톡" : "다른 앱"} 안에서 열려 있어 설치할 수 없어요.`, `${ios ? "사파리" : "크롬"}에서 이 주소를 열어주세요.`, "연 다음 ‘앱으로 설치’를 다시 눌러주세요."];
  if (ios) return ["화면 아래나 위의 공유 버튼(네모에서 화살표가 나오는 모양)을 눌러요.", "목록에서 ‘홈 화면에 추가’를 골라요.", "오른쪽 위 ‘추가’를 누르면 홈 화면에 생겨요."];
  if (android) return ["크롬 오른쪽 위 점 세 개를 눌러요.", "‘홈 화면에 추가’나 ‘앱 설치’를 골라요.", "‘설치’를 누르면 홈 화면에 생겨요."];
  if (mac && /Safari\//.test(ua) && !/Chrome\//.test(ua)) return ["사파리 위쪽 메뉴에서 ‘파일’을 눌러요.", "‘Dock에 추가’를 골라요.", "‘추가’를 누르면 Dock에 생겨요."];
  return ["크롬이나 엣지로 이 주소를 열어요.", "주소창 오른쪽 끝의 설치 버튼(모니터에 화살표 모양)을 눌러요. 안 보이면 브라우저 메뉴에서 ‘앱 설치’를 찾아주세요.", "‘설치’를 누르면 바탕화면이나 시작 메뉴에 생겨요."];
}

/** 설치 버튼. 브라우저가 설치 창을 열어 주면 바로 띄우고, 아니면 방법을 보여준다. 이미 앱으로 열었으면 보이지 않는다 */
export function Install({ main }: { main?: boolean }) {
  const [, draw] = useState(0), [show, setShow] = useState(false), [copied, setCopied] = useState(false);
  useEffect(() => { const f = () => draw((n) => n + 1); told.add(f); return () => { told.delete(f); }; }, []);
  if (installed()) return null;
  const go = async () => { if (!ask) return setShow(true); const e = ask; ask = null; await e.prompt(); await e.userChoice; tell(); };
  const here = location.origin + location.pathname;
  return <><button type="button" className={main ? "main" : ""} onClick={() => void go()}>앱으로 설치</button>
    {show && <Sheet label="앱으로 설치" onClose={() => setShow(false)}><header className="head sm"><h1>앱으로 설치</h1><button onClick={() => setShow(false)}>닫기</button></header>
      <ol className="steps">{steps().map((t) => <li key={t}>{t}</li>)}</ol>
      {inApp && <div className="btns">{kakao && <a className="btn main" href={`kakaotalk://web/openExternal?url=${encodeURIComponent(here)}`}>다른 브라우저로 열기</a>}<button onClick={() => navigator.clipboard.writeText(here).then(() => setCopied(true), () => setCopied(false))}>{copied ? "복사했어요" : "주소 복사"}</button></div>}</Sheet>}</>;
}

const LATER = "work-app-install-later";
/** 오늘 화면의 설치 안내. ‘나중에’를 누르면 30일 동안 숨긴다 */
export function InstallCard() {
  const [hide, setHide] = useState(() => { try { return Date.now() < Number(localStorage.getItem(LATER) ?? 0); } catch { return false; } });
  if (hide || installed()) return null;
  return <section className="panel notice"><p><b>앱으로 설치해 두세요</b><br />{ios || android ? "홈 화면에서 바로 열 수 있어요." : "바탕화면에서 바로 열 수 있어요."}</p><div className="btns"><Install main /><button onClick={() => { setHide(true); try { localStorage.setItem(LATER, String(Date.now() + 30 * 864e5)); } catch { /* 다음에 다시 보일 뿐이다 */ } }}>나중에</button></div></section>;
}

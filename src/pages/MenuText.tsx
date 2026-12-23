import { useEffect, useState } from "react";
import { aiOn, checkMenu, describe, loadCheck, saveMenu, type Lang, type MenuCheck, type MenuItem, type Task } from "../api";
import { sendOut } from "../boards";
import { fmtTime, nameOf, useApp } from "../lib";
import { Fold } from "../ui";

const LANGS: [Lang, string][] = [["en", "영어"], ["zh", "중국어"], ["ja", "일본어"]];
const lines = (m: MenuItem) => [`[${m.name}]${m.price !== null ? ` ${m.price.toLocaleString("ko-KR")}원` : ""}`, m.desc && `한국어: ${m.desc}`, ...LANGS.map(([l, n]) => m[l]?.desc && `${n}: ${m[l].name} / ${m[l].desc}`)].filter(Boolean).join("\n");

/** 재료를 적으면 4개 언어 설명을 만들고, 매장이 읽어 보고 확인한다 */
export function MenuText({ t, saved, reload }: { t: Task; saved: MenuItem[]; reload: () => Promise<void> }) {
  const a = useApp(), [l, setL] = useState(saved), [c, setC] = useState<MenuCheck | null>(null), [ai, setAi] = useState(false), [busy, setBusy] = useState<number>();
  // 저장하거나 다른 사람이 고치면 새 내용과 확인 상태를 다시 읽는다
  const key = JSON.stringify(saved);
  useEffect(() => { let on = true; setL(JSON.parse(key) as MenuItem[]); loadCheck(t.id).then((x) => on && setC(x), () => { /* 확인 상태를 못 읽으면 고치기 버튼이 안 보일 뿐이다 */ }); return () => { on = false; }; }, [t.id, key]);
  useEffect(() => { let on = true; void aiOn().then((x) => on && setAi(x)); return () => { on = false; }; }, []);
  const dirty = JSON.stringify(l) !== key, full = saved.length > 0 && saved.every((m) => m.desc && LANGS.every(([k]) => m[k]?.name && m[k]?.desc)), fix = !!c?.fix;
  const put = (i: number, p: Partial<MenuItem>) => setL((x) => x.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const write = async (i: number) => { setBusy(i); await a.quick(async () => put(i, await describe(t.id, l[i].name, l[i].ing)), "설명을 만들었어요. 읽어 보고 고친 뒤 저장해 주세요."); setBusy(undefined); };
  if (!saved.length && !fix) return null;
  return <Fold title="메뉴 설명 (4개 언어)" sum={c?.member_id ? `${nameOf(a, c.member_id)} 확인` : !saved.length ? "아직 없음" : full ? "매장 확인 전" : "작성 전"}>
    {l.map((m, i) => <section key={i} className="menutext">
      {fix ? <><div className="form"><label>메뉴 이름<input maxLength={60} value={m.name} onChange={(e) => put(i, { name: e.target.value })} /></label><label>가격<input inputMode="numeric" maxLength={12} value={m.price?.toLocaleString("ko-KR") ?? ""} onChange={(e) => { const n = e.target.value.replace(/\D/g, ""); put(i, { price: n ? Number(n) : null }); }} /></label>
        <label className="wide">들어가는 재료<input maxLength={400} placeholder="예: 돼지고기, 김치, 두부" value={m.ing} onChange={(e) => put(i, { ing: e.target.value })} /></label></div>
        {ai && <button className="main" disabled={busy !== undefined || !m.name.trim() || !m.ing?.trim()} onClick={() => void write(i)}>{busy === i ? "설명 만드는 중" : m.desc ? "AI로 다시 만들기" : "AI로 4개 언어 만들기"}</button>}
        <div className="form"><label className="wide">한국어 설명<textarea rows={2} maxLength={300} value={m.desc ?? ""} onChange={(e) => put(i, { desc: e.target.value })} /></label>
          {LANGS.map(([k, n]) => <fieldset key={k} className="lang"><legend>{n}</legend><input aria-label={`${n} 이름`} placeholder="메뉴 이름" lang={k} maxLength={100} value={m[k]?.name ?? ""} onChange={(e) => put(i, { [k]: { desc: "", ...m[k], name: e.target.value } })} /><textarea aria-label={`${n} 설명`} placeholder="설명" lang={k} rows={2} maxLength={400} value={m[k]?.desc ?? ""} onChange={(e) => put(i, { [k]: { name: "", ...m[k], desc: e.target.value } })} /></fieldset>)}</div>
        <button onClick={() => setL(l.filter((_, j) => j !== i))}>이 메뉴 빼기</button></> : <p className="pre">{lines(m)}</p>}</section>)}
    {fix && <p className="hint">{ai ? "AI는 적어주신 재료만 써요. " : "AI 작성은 아직 켜지지 않아 직접 적어야 해요. "}알레르기나 원산지는 매장이 직접 확인해 주세요.</p>}
    <div className="btns">{fix && l.length < 40 && <button onClick={() => setL([...l, { name: "", price: null, ing: "", desc: "" }])}>메뉴 더하기</button>}
      {fix && dirty && <button className="main" disabled={busy !== undefined || l.some((m) => !m.name.trim())} onClick={async () => { if (await a.quick(() => saveMenu(t.id, l), "메뉴 설명을 저장했어요.")) await reload(); }}>저장</button>}
      {fix && !dirty && full && c?.may && !c.member_id && <button className="main" onClick={async () => { if (await a.quick(() => checkMenu(t.id, saved), "매장 확인을 마쳤어요.")) setC(await loadCheck(t.id)); }}>내용이 맞아요 (매장 확인)</button>}
      {!dirty && full && <button onClick={async () => { let msg = ""; if (await a.quick(async () => { msg = await sendOut(saved.map(lines).join("\n\n")); }) && msg) await a.quick(async () => {}, msg); }}>복사·보내기</button>}</div>
    {c?.member_id && c.checked_at && <p className="hint">{nameOf(a, c.member_id)}님이 {fmtTime(c.checked_at)}에 확인했어요. 내용을 고치면 다시 확인해야 해요.</p>}
    {full && !c?.member_id && !c?.may && <p className="hint">매장에서 내용을 확인하면 여기에 표시돼요.</p>}</Fold>;
}

/**
 * 먹스타·체험단·매출·따종·입금현황 시트 → 정호커 업무 어플
 * 시트는 읽기만 하고 고치지 않아요. 체험단 예산과 비용, 비고에 적힌 입금 메모는 보내지 않아요.
 * 처음 한 번: 위쪽 함수 목록에서 start를 고르고 실행 → 권한 허용. 그 뒤로는 30분마다 저절로 돌아요.
 * 그만하려면: stop을 실행해요.
 */
const APP = "__APP__", APP_KEY = "__APP_KEY__", SECRET = "__SECRET__", MASTER = "__MASTER__", BOT = "__BOT__", MUK = "__MUK__", SALES = "__SALES__", DAZONG = "__DAZONG__", PAY = "__PAY__";
const TZ = "Asia/Seoul";

function start() {
  stop();
  PropertiesService.getScriptProperties().deleteAllProperties();
  ScriptApp.newTrigger("sync").timeBased().everyMinutes(30).create();
  send();
}
function stop() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === "sync").forEach((t) => ScriptApp.deleteTrigger(t));
}
function sync() {
  const h = +Utilities.formatDate(new Date(), TZ, "H");
  if (h >= 8 && h < 23) send();
}

function send() {
  if (SALES) try { sendSales(new Date()); } catch (e) { console.warn("매출: " + e.message); }
  if (DAZONG) try { call("push_tables", { p_kind: "dazong", p_rows: readDazong(SpreadsheetApp.openById(DAZONG).getSheetByName("작업 기간").getDataRange().getDisplayValues()) }); } catch (e) { console.warn("따종: " + e.message); }
  if (PAY) try {
    const file = SpreadsheetApp.openById(PAY), rows = [["스케줄 대행사 입금현황", "schedule"], ["정호커 대행사 입금현황", "jhk"]].flatMap(([tab, co]) => readPay(file.getSheetByName(tab).getDataRange().getDisplayValues(), co));
    call("push_tables", { p_kind: "pay", p_rows: rows });
  } catch (e) { console.warn("입금현황: " + e.message); }
  sendTrials();
}
function call(name, body) {
  const r = UrlFetchApp.fetch(APP + "/rest/v1/rpc/" + name, { method: "post", contentType: "application/json", headers: { apikey: APP_KEY }, payload: JSON.stringify(Object.assign({ p_key: SECRET }, body)), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error("어플이 받지 못했어요: " + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}

/** 전 지점 일매출. 하루 한 번은 모두, 나머지는 최근 3주만 보낸다 */
function sendSales(now) {
  const props = PropertiesService.getScriptProperties(), day = Utilities.formatDate(now, TZ, "yyyy-MM-dd"), all = props.getProperty("sales_all") !== day, from = all ? "" : Utilities.formatDate(new Date(now - 21 * 864e5), TZ, "yyyy-MM-dd");
  const items = readSales(SpreadsheetApp.openById(SALES).getSheetByName("통합").getDataRange().getDisplayValues()).filter((x) => x.day >= from && x.day <= day);
  if (!items.length) return;
  const bad = call("push_sales", { p_items: items }).bad;
  if (bad.length) console.warn("어플에 없는 매장: " + bad.join(", "));
  if (all) props.setProperty("sales_all", day);
}
/** 첫 칸이 날짜, 나머지 칸이 매장. 빈칸, 휴점, 0원은 건너뛴다 */
function readSales(v) {
  const head = v.findIndex((r) => squash(r[0]) === "날짜"), out = [], two = (x) => String(x).padStart(2, "0");
  if (head < 0) throw new Error("날짜 줄을 찾지 못했어요");
  for (const r of v.slice(head + 1)) {
    const d = String(r[0]).match(/^\s*(?:20)?(\d{2})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/);
    if (!d || +d[2] < 1 || +d[2] > 12 || +d[3] < 1 || +d[3] > new Date(Date.UTC(2000 + +d[1], +d[2], 0)).getUTCDate()) continue;
    v[head].forEach((store, i) => { const n = squash(r[i]).replace(/[₩￦\\,원]/g, ""); if (i && squash(store) && +n > 0) out.push({ store: store.trim(), day: "20" + d[1] + "-" + two(d[2]) + "-" + two(d[3]), sales: +n }); });
  }
  return out;
}

/** 제목 줄을 찾아 줄마다 {제목: 내용}으로 */
function table(v, ...must) {
  const head = v.findIndex((r) => must.every((w) => r.some((x) => squash(x) === w)));
  if (head < 0) throw new Error("제목 줄을 찾지 못했어요");
  const h = v[head].map(squash);
  return v.slice(head + 1).map((r) => (w) => String(r[h.indexOf(w)] ?? "").trim());
}
const isoDay = (s) => { const m = String(s).match(/(\d{2,4})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/); return m ? (m[1].length === 2 ? "20" + m[1] : m[1]) + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0") : ""; };
const readDazong = (v) => table(v, "매장", "입점종료일").filter((g) => g("매장")).map((g) => ({ store: g("매장"), plan: g("상품"), from: isoDay(g("입점일")), to: isoDay(g("입점종료일")), state: g("등록여부"), round: g("차수"), url: (g("링크").match(/^https:\/\/[^\s?]+/) || [""])[0] }));
/** 입금현황: 금액은 합계만. 비고는 계좌가 적힐 수 있어 보내지 않는다 */
const readPay = (v, co) => table(v, "대행사명", "입금상태").filter((g) => g("대행사명") && g("합계")).map((g) => ({ co, store: g("지점"), agency: g("대행사명"), what: g("작업내용").slice(0, 300), sum: +g("합계").replace(/[^\d-]/g, "") || 0, bill: g("세금계산서"), state: g("입금상태") || "미입금", paid: isoDay(g("입금일")) }));

function sendTrials() {
  const props = PropertiesService.getScriptProperties(), ended = [], lists = readMaster();
  if (!lists.length) throw new Error("진행 체크 탭에서 매장 시트를 찾지 못했어요. 표 모양이 바뀌었는지 확인해 주세요.");
  for (const l of lists) {
    // 끝난 매장은 한 번만 읽고 그다음부터는 건너뛴다
    if (!l.active && props.getProperty(l.id)) continue;
    try {
      const file = SpreadsheetApp.openById(l.file), tab = l.gid ? file.getSheets().find((s) => String(s.getSheetId()) === l.gid) : l.tab ? file.getSheetByName(l.tab) : file.getSheets()[0];
      if (!tab) throw new Error("탭을 찾지 못했어요");
      Object.assign(l, readTab(tab.getDataRange().getDisplayValues(), new Date()));
      if (!l.active) ended.push(l.id);
    } catch (e) { console.warn(l.name + ": " + e.message); }   // 못 읽은 목록은 rows 없이 보내 어플의 예전 내용을 그대로 둔다
  }
  if (MUK) try { lists.push(...readMukstar(new Date())); } catch (e) { console.warn("먹스타: " + e.message); }
  const body = lists.map(({ id, name, kind, active, goal, offer, url, rows }) => ({ id, name, kind, active, goal, offer, url, rows }));
  const bad = call("push_trials", { p_lists: body }).bad;
  if (bad.length) console.warn(bad.join("\n"));
  else ended.forEach((id) => props.setProperty(id, "1"));
}

const squash = (s) => String(s || "").replace(/\s/g, "");
const fileId = (s) => (String(s || "").match(/\/spreadsheets\/d\/([\w-]{20,})/) || [])[1];

/** 진행 체크 탭: 왼쪽 표는 체험단, 오른쪽 표는 왕홍 */
function readMaster() {
  const tab = SpreadsheetApp.openById(MASTER).getSheetByName("진행 체크"), range = tab.getDataRange(), text = range.getDisplayValues(), rich = range.getRichTextValues(), formula = range.getFormulas();
  const link = (r, c) => [rich[r][c] && rich[r][c].getLinkUrl(), formula[r][c], text[r][c]].find((x) => fileId(x)) || "";
  const bot = SpreadsheetApp.openById(BOT).getSheetByName("설정").getDataRange().getDisplayValues().map((r) => ({ name: squash(r[1]), file: fileId(r[2]) || String(r[2]).trim(), tab: String(r[3]).trim() }));
  const head = text.findIndex((r) => r.filter((x) => squash(x) === "매장").length >= 1 && r.some((x) => squash(x).includes("진행상황")));
  if (head < 0) return [];
  const starts = text[head].map((x, i) => (squash(x) === "매장" ? i : -1)).filter((i) => i >= 0), out = new Map();
  starts.forEach((from, n) => {
    const to = starts[n + 1] || text[head].length, col = (w) => { for (let i = from; i < to; i++) if (squash(text[head][i]).includes(w)) return i; return -1; };
    const at = { goal: col("모집"), state: col("진행상황"), round: col("차수"), url: col("매장전달") };
    if (at.state < 0 || at.url < 0) return;
    for (let r = head + 1; r < text.length; r++) {
      const store = text[r][from].trim(), url = link(r, at.url), file = fileId(url);
      if (!store || !file) continue;
      const round = at.round < 0 ? "" : text[r][at.round].trim(), name = store + (round && !squash(store).includes(squash(round)) ? " " + round : ""), kind = n > 0 || store.includes("왕홍") ? "wanghong" : "trial";
      const gid = (url.match(/[?#&]gid=(\d+)/) || [])[1] || "", same = bot.filter((b) => b.file === file), hint = same.find((b) => b.name === squash(name)) || same.find((b) => round && (b.name + squash(b.tab)).includes(squash(round))) || (same.length === 1 ? same[0] : null);
      const tabName = hint ? hint.tab : "", id = [file, tabName || gid].join(":"), active = squash(text[r][at.state]) === "진행중";
      if (out.has(id) && (out.get(id).active || !active)) continue;
      out.set(id, { id, file, gid: tabName ? "" : gid, tab: tabName, name, kind, active, goal: at.goal < 0 ? "" : text[r][at.goal].trim(), offer: "", url: "https://docs.google.com/spreadsheets/d/" + file + "/edit" + (gid ? "#gid=" + gid : "") });
    }
  });
  return [...out.values()];
}

/** 매장 시트의 예약 목록. 칸은 제목으로 찾는다 */
function readTab(v, now) {
  const head = v.findIndex((r) => r.some((x) => /^NO\.?$/i.test(squash(x))) && r.some((x) => squash(x).includes("예약명")));
  if (head < 0) throw new Error("예약명 줄을 찾지 못했어요");
  const h = v[head].map(squash), col = (...w) => h.findIndex((x) => w.some((y) => x.includes(y))), c = { no: h.findIndex((x) => /^NO\.?$/i.test(x)), name: col("예약명"), fan: col("팔로워"), day: col("방문날짜"), time: col("방문시간"), offer: col("제공내역"), people: col("인원"), note: col("비고"), done: col("방문완료"), post: col("업로드"), review: col("따종") };
  const get = (r, i) => (i < 0 ? "" : String(r[i] || "").trim()), url = (s) => (s.match(/https?:\/\/[^\s"'<>\u3000-\u9fff]+/) || [""])[0].replace(/^http:/, "https:");
  let offer = "";
  for (const r of v.slice(0, head)) { const i = r.findIndex((x) => squash(x).startsWith("제공내역")); if (i >= 0) { offer = String(r[i]).split(/[:：]/).slice(1).join(":").trim() || r.slice(i + 1).map((x) => String(x).trim()).find(Boolean) || ""; break; } }
  const live = [], gone = [];
  for (const r of v.slice(head + 1)) {
    const name = get(r, c.name), no = get(r, c.no), note = get(r, c.note), done = get(r, c.done);
    if (!name || /기존/.test(no)) continue;
    const raw = c.fan >= 0 && !h[c.fan + 1] ? get(r, c.fan + 1) : "", at = visitAt(raw, now) || visitAt(get(r, c.day) + " " + get(r, c.time), now), cancel = !no && /취소/.test(note + done), people = get(r, c.people);
    if (!at && !no && !cancel) continue;
    (cancel ? gone : live).push({ no: +no || null, name, followers: get(r, c.fan), visit_at: at, offer: get(r, c.offer), people: /^\d+$/.test(people) ? people + "인" : people, note: note.replace(/★\s*추가/g, "").trim(), state: cancel ? "cancel" : /노쇼/.test(done) ? "noshow" : /^[OoㅇVv✓0○]/.test(done) ? "done" : "wait", post_url: url(get(r, c.post)), review_url: url(get(r, c.review)) });
  }
  // 줄 순서가 바뀌어도 같은 예약으로 알아보게 이름으로 짝짓는다. 이름이 같으면 몇 번째인지로 나눈다
  const seen = {};
  return { offer, rows: live.concat(gone).map((x) => { seen[x.name] = (seen[x.name] || 0) + 1; return Object.assign({ key: x.name + "#" + seen[x.name] }, x); }) };
}
/** 먹스타 일정 탭: 지점마다 목록 하나. 날짜가 아직 없는 줄과 비용 칸은 보내지 않는다 */
function readMukstar(now) {
  const file = SpreadsheetApp.openById(MUK), v = file.getSheetByName("먹스타 일정").getDataRange().getDisplayValues(), url = "https://docs.google.com/spreadsheets/d/" + MUK + "/edit";
  const head = v.findIndex((r) => r.some((x) => squash(x) === "방문일") && r.some((x) => squash(x) === "계정명"));
  if (head < 0) throw new Error("제목 줄을 찾지 못했어요");
  const h = v[head].map(squash), col = (w) => h.findIndex((x) => x.includes(w)), c = { day: col("방문일"), time: col("시간"), store: col("지점"), from: col("국가"), name: col("계정명"), link: col("인스타그램URL"), people: col("인원"), what: col("콘텐츠"), post: col("업로드URL"), menu: col("촬영메뉴"), note: col("특이사항"), more: col("타플랫폼") };
  const get = (r, i) => (i < 0 ? "" : String(r[i] || "").trim()), urls = (s) => (s.match(/https?:\/\/[^\s"'<>\u3000-\u9fff]+/g) || []).map((x) => x.replace(/^http:/, "https:").split("?")[0]);
  const lists = new Map(), add = (store) => { if (!lists.has(store)) lists.set(store, { id: "muk:" + store, name: store, kind: "mukstar", active: true, goal: "", offer: "", url, rows: [] }); return lists.get(store).rows; };
  // 설정 탭의 지점은 예약이 없어도 목록을 둔다. 그래야 마지막 예약이 빠졌을 때 취소로 알린다
  const set = file.getSheetByName("설정·월별집계");
  if (set) { const s = set.getDataRange().getDisplayValues(); if (squash(s[0][0]) === "지점") for (const r of s.slice(1)) { if (!r[0].trim() || !r.some((x) => fileId(x))) break; add(r[0].trim()); } }
  for (const r of v.slice(head + 1)) {
    const store = get(r, c.store), name = get(r, c.name), d = get(r, c.day).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/), t = get(r, c.time).match(/(\d{1,2})\s*[:시]\s*(\d{1,2})?/), two = (x) => String(x || 0).padStart(2, "0");
    if (!store || !name || !d) continue;
    const at = d[1] + "-" + two(d[2]) + "-" + two(d[3]) + "T" + (t ? two(t[1]) + ":" + two(t[2]) : "00:00") + ":00+09:00", past = new Date(at) < now - 2 * 36e5, up = urls(get(r, c.post)), people = get(r, c.people), raw = get(r, c.note), note = /금액|비용|VAT|\d\s*만?\s*원/i.test(raw) ? "" : raw;
    if (isNaN(new Date(at))) continue;
    add(store).push({ name, followers: "", visit_at: at, offer: [get(r, c.from), get(r, c.what)].filter(Boolean).join(" · "), people: /^\d+$/.test(people) ? people + "인" : people, note: [get(r, c.menu) && "촬영 메뉴: " + get(r, c.menu), !t && "시간 미정", note].filter(Boolean).join("\n"), state: /취소/.test(raw) ? "cancel" : /노쇼/.test(raw) ? "noshow" : past ? "done" : "wait", post_url: up[0] || "", review_url: up[1] || urls(get(r, c.more))[0] || "", link: urls(get(r, c.link))[0] || "" });
  }
  // 같은 계정이 여러 번 오면 날짜 순서로 짝짓는다
  for (const l of lists.values()) { const seen = {}; l.rows.sort((a, b) => new Date(a.visit_at) - new Date(b.visit_at)).forEach((x, i) => { x.no = i + 1; seen[x.name] = (seen[x.name] || 0) + 1; x.key = x.name + "#" + seen[x.name]; }); }
  return [...lists.values()];
}
/** "12.29 19:30", "12월 29일 19시 30분" → 시각. 해는 오늘과 가장 가까운 쪽 */
function visitAt(s, now) {
  const m = s.match(/(\d{1,2})\s*[.월\/]\s*(\d{1,2})\s*일?[^\d]*(\d{1,2})\s*[:시]\s*(\d{1,2})?/);
  if (!m || +m[1] > 12 || +m[2] > 31 || +m[3] > 23) return null;
  const two = (x) => String(x || 0).padStart(2, "0"), y = now.getUTCFullYear();
  return [y - 1, y, y + 1].map((k) => k + "-" + two(m[1]) + "-" + two(m[2]) + "T" + two(m[3]) + ":" + two(m[4]) + ":00+09:00").filter((k) => !isNaN(new Date(k))).sort((a, b) => Math.abs(new Date(a) - now) - Math.abs(new Date(b) - now))[0] || null;
}

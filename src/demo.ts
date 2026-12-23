// 예시 화면의 내용. 사람 이름, 매출, 예약, 리뷰는 모두 지어낸 것이고 날짜는 오늘에 맞춰 움직인다.
// 서버 대신 이 파일이 답하므로 여기서 보이는 것은 어디에도 저장되지 않고 알림도 나가지 않는다.
import type { Board, Company, Expense, Member, MenuItem, Post, ReportDetail, Role, Room, Sky, Store, Task, Trial, Visit, VocPost } from "./api";
import type { Book, Review, Row, Voc } from "./boards";
import type { AgencyPay, Dazong } from "./api";
import { addDays, today, weekday } from "./lib";
import { DEMO_ID, DEMO_NO } from "./demoMode";
import { staffWorld } from "./demoStaff";

type Any = Record<string, unknown>;
const T0 = today(), at = (d: number, hm: string) => new Date(`${addDays(T0, d)}T${hm}:00+09:00`).toISOString(), ago = (min: number) => new Date(Date.now() - min * 6e4).toISOString();
const evening = Number(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit" }).slice(0, 2)) >= 18;
/** 같은 자리에는 늘 같은 값이 나오는 0~1 */
const rnd = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const pick = <X,>(l: X[], s: string) => l[Math.floor(rnd(s) * l.length)];
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ── 조직 ─────────────────────────────────────────────
const role = (id: string, name: string, side: "hq" | "store", rank: number, on: string) => Object.assign(Object.fromEntries(["see_all", "see_company", "see_design", "see_paid", "visits_only", "can_memo", "can_art", "can_cost", "can_pay", "can_draw", "can_create", "chat_in", "chat_st", "chat_pay", "can_invite_store", "can_report", "see_report", "can_staff", "can_approve", "see_sick", "see_private"].map((k) => [k, on.split(" ").includes(k)])), { id, name, side, rank }) as unknown as Role;
const BOSS = "see_all can_memo can_art can_cost can_pay can_draw can_create chat_in chat_st chat_pay see_report", SHOP = "can_art can_create chat_st can_report";
const roles = [role("ceo", "대표", "hq", 1, BOSS + " can_approve see_sick"), role("lead", "팀장", "hq", 2, BOSS + " see_sick"), role("marketer", "마케터", "hq", 3, "see_company can_memo can_art can_cost can_draw can_create chat_in chat_st chat_pay see_report"), role("designer", "디자인", "hq", 4, "see_design can_memo can_art can_draw can_create chat_in chat_st"), role("accountant", "경리", "hq", 5, "see_paid can_cost can_pay chat_pay see_report see_sick see_private"),
  role("owner", "점주", "store", 1, SHOP + " can_invite_store"), role("manager", "점장", "store", 2, SHOP + " can_invite_store can_staff see_sick"), role("submanager", "매니저", "store", 3, SHOP), role("captain", "캡틴", "store", 4, SHOP), role("staff", "직원", "store", 5, "chat_st"), role("parttime", "알바", "store", 6, "visits_only")];
const companies: Company[] = [["jhk", "정호커"], ["schedule", "스케줄"], ["wefun", "위펀"]].map(([id, name], i) => ({ id, name, sort: i + 1 }));
/** 매장, 회사, 하루 매출 기준(만원) */
const SHOPS: [string, string, number][] = [["스케줄 성수", "schedule", 900], ["스케줄 합정", "schedule", 520], ["스케줄 동탄", "schedule", 610], ["더기와 합정", "jhk", 430], ["더기와 압구정", "jhk", 560], ["샤브인서울 합정", "jhk", 380], ["샤브인서울 신용산", "jhk", 410], ["해정집", "jhk", 350], ["대목", "jhk", 290], ["우나 용산", "jhk", 330], ["우나 마곡", "jhk", 300], ["공감 홍대", "jhk", 240], ["공감 합정", "jhk", 260]];
const stores: Store[] = SHOPS.map(([name, company_id], i) => ({ id: uid(100 + i), company_id, name, sort: i + 1, active: true }));
const S = (name: string) => stores.find((s) => s.name === name)!.id, HOME = S("해정집");
const P = { ceo: uid(1), lead: uid(2), mk: uid(3), mk2: uid(4), ds: uid(5), acc: uid(6), staff: uid(7), part: uid(8), cap: uid(9) }, boss = (store: string) => uid(20 + stores.findIndex((s) => s.id === store));
const BOSSES = ["한가람", "오이든", "문새봄", "배로운", "신해솔", "임다솜", "조아라", "남도담", "권나래", "황시원", "안보람", "송한결", "유가을"];
const person = (id: string, name: string, role_id: string, is_admin = false): Member => ({ id, name, role_id, is_admin, active: true });
const members = [person(P.ceo, "강하늘", "ceo", true), person(P.lead, "윤바다", "lead"), person(P.mk, "이가온", "marketer", true), person(P.mk2, "박라온", "marketer"), person(P.ds, "정다온", "designer"), person(P.acc, "최별하", "accountant"), ...stores.map((s, i) => person(boss(s.id), BOSSES[i], i % 4 === 2 ? "owner" : "manager")), person(P.cap, "하늬솔", "captain"), person(P.staff, "구름이", "staff"), person(P.part, "나무늘", "parttime")];
const memberCompanies = [[P.mk, "jhk"], [P.mk, "schedule"], [P.mk, "wefun"], [P.mk2, "schedule"], [P.ds, "jhk"], [P.acc, "jhk"], [P.acc, "wefun"]].map(([member_id, company_id]) => ({ member_id, company_id }));
const memberStores = [...stores.map((s) => ({ member_id: boss(s.id), store_id: s.id })), { member_id: P.cap, store_id: HOME }, { member_id: P.staff, store_id: HOME }, { member_id: P.part, store_id: HOME }];

// ── 그림 ─────────────────────────────────────────────
const svg = (w: number, h: number, body: string) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="sans-serif" text-anchor="middle">${body}</svg>`);
const dish = (e: string, bg: string) => svg(800, 600, `<rect width="800" height="600" fill="${bg}"/><circle cx="400" cy="300" r="215" fill="#fff"/><circle cx="400" cy="300" r="165" fill="#f4f1ea"/><text x="400" y="375" font-size="210">${e}</text>`);
const poster = (a: string, b: string, e: string, bg: string, ink = "#fff") => svg(600, 800, `<rect width="600" height="800" fill="${bg}"/><circle cx="300" cy="390" r="170" fill="#ffffff" fill-opacity=".9"/><text x="300" y="450" font-size="170">${e}</text><text x="300" y="130" font-size="58" font-weight="700" fill="${ink}">${a}</text><text x="300" y="670" font-size="38" fill="${ink}">${b}</text><text x="300" y="760" font-size="22" fill="${ink}" opacity=".7">예시 시안</text>`);

// ── 업무 ─────────────────────────────────────────────
type Job = Partial<Task> & { id: number; title: string; kind: string; company_id: string; memo?: string; brief?: Any; items?: MenuItem[]; arts?: [string, string][]; photos?: [("food" | "ref"), string, string][]; talk?: [Task["last_channel"], string, string, number][]; /** 지시·요청: 쓴 사람, 상태(처음 글은 null), 글, 몇 분 전 */ steps?: [string, number | null, string, number][] };
const jobs: Job[] = [
  { id: 60, kind: "etc", company_id: "jhk", store_id: HOME, title: "연말 단체 예약 자리 배치표 올리기", status: 1, priority: 1, created_by: P.ceo, due: addDays(T0, 1), shared: true, ordered: true, steps: [[P.ceo, null, "@해정집 #지시 연말 단체 예약 자리 배치표 올리기 내일까지", 260], [boss(HOME), 1, "2층 자리부터 그리고 있어요. 저녁에 올릴게요.", 70]] },
  { id: 61, kind: "etc", company_id: "jhk", store_id: S("대목"), title: "점심 메뉴 사진 새로 고르기", status: 0, priority: 1, assignee: P.mk, created_by: P.ceo, due: addDays(T0, 2), shared: true, ordered: true, steps: [[P.ceo, null, "#지시 @이가온 @대목 점심 메뉴 사진 새로 고르기", 150]] },
  { id: 62, kind: "etc", company_id: "jhk", store_id: HOME, title: "네이버 지도 휴무일 바꾸기", status: 0, assignee: P.mk, created_by: boss(HOME), due: addDays(T0, 3), shared: true, ordered: true, steps: [[boss(HOME), null, "@마케터 #요청 네이버 지도 휴무일 바꾸기, 1월 1일은 쉬어요", 100]] },
  { id: 1, kind: "design", company_id: "jhk", store_id: HOME, title: "겨울 전골 신메뉴 POP", status: 2, priority: 1, assignee: P.ds, created_by: boss(HOME), due: addDays(T0, 1), shared: true, memo: "테이블마다 하나씩, 12장 인쇄 예정.", brief: { used_for: "테이블 POP", size: "A5", copy: "겨울 한정\n얼큰 버섯전골 32,000원", form: { type: "design", make: "POP", goal: "겨울 신메뉴 알리기", point: "겨울 한정이라는 점", tell: "글자는 멀리서도 보이게 크게 부탁드려요.", mood: "따뜻하고 진한 색" } },
    arts: [[poster("겨울 한정", "얼큰 버섯전골 32,000원", "🍲", "#b4512f"), P.ds], [poster("뜨끈한 겨울", "버섯전골 32,000원", "🍲", "#37508a"), P.ds]], photos: [["food", dish("🍲", "#e8d3bf"), "버섯전골"]], talk: [["st", boss(HOME), "가격이 조금 더 크게 보이면 좋겠어요.", 190], ["st", P.ds, "네, 가격을 키운 2번 시안 올렸어요. 확인 부탁드려요.", 45]] },
  { id: 2, kind: "design", company_id: "jhk", store_id: S("우나 용산"), title: "메뉴 변경: 연어덮밥 가격과 구성", status: 0, priority: 2, created_by: boss(S("우나 용산")), due: addDays(T0, 2), shared: true, brief: { used_for: "", size: "", copy: "", form: { type: "menu", make: "메뉴판, 티오더", sort: "메뉴 변경", when: `${+addDays(T0, 5).slice(5, 7)}/${+addDays(T0, 5).slice(8)}부터`, change: "연어덮밥에 구운 채소가 추가되고 가격이 바뀝니다." } },
    items: [{ name: "연어덮밥", price: 16000, ing: "연어, 밥, 구운 채소, 간장 소스", desc: "두툼한 연어와 구운 채소를 올린 덮밥", en: { name: "Salmon rice bowl", desc: "Rice topped with thick-cut salmon and roasted vegetables" }, zh: { name: "三文鱼盖饭", desc: "铺满厚切三文鱼和烤蔬菜的盖饭" }, ja: { name: "サーモン丼", desc: "厚切りサーモンと焼き野菜をのせた丼" } }], photos: [["food", dish("🍣", "#d9e6ea"), "연어덮밥"]] },
  { id: 3, kind: "design", company_id: "jhk", store_id: S("더기와 압구정"), title: "점심 특선 메뉴판", status: 1, assignee: P.ds, created_by: P.mk, due: addDays(T0, 3), shared: true, brief: { used_for: "테이블 메뉴판", size: "A4 양면", copy: "점심 특선 11:30~15:00", form: { type: "design", make: "메뉴판", goal: "점심 손님 늘리기", point: "점심에만 되는 가격" } }, arts: [[poster("점심 특선", "11:30 ~ 15:00", "🍱", "#2f6b57"), P.ds]] },
  { id: 4, kind: "design", company_id: "jhk", store_id: S("샤브인서울 합정"), title: "티오더 첫 화면 이미지", status: 1, assignee: P.ds, created_by: P.mk, due: addDays(T0, 5), brief: { used_for: "티오더 첫 화면", size: "1280×800", copy: "따뜻한 샤브 한 상", form: { type: "design", make: "티오더", goal: "세트 메뉴 추천", point: "2인 세트" } } },
  { id: 5, kind: "design", company_id: "jhk", store_id: S("공감 홍대"), title: "연말 단체 예약 배너", status: 3, assignee: P.ds, created_by: P.mk, due: addDays(T0, -1), shared: true, amount: 88000, payee: "예시인쇄소", cost_status: 1, brief: { used_for: "입간판", size: "600×1800mm", copy: "연말 모임 예약 받아요", form: { type: "design", make: "배너", goal: "단체 예약", point: "10인 이상 룸" } }, arts: [[poster("연말 모임", "10인 이상 룸 예약", "🍻", "#4d3b8f"), P.ds]] },
  { id: 20, kind: "design", company_id: "jhk", store_id: HOME, title: "촬영: 버섯전골, 창가 자리", status: 0, created_by: boss(HOME), shared: true, brief: { used_for: "", size: "", copy: "", form: { type: "shoot", make: "메뉴판, 티오더", what: "버섯전골, 창가 자리", tell: "김이 올라오는 모습이 보이면 좋겠어요." } }, photos: [["ref", dish("🍲", "#d8c4b0"), "이런 느낌"]] },
  { id: 21, kind: "design", company_id: "jhk", store_id: S("우나 용산"), title: "촬영: 연어덮밥", status: 1, assignee: P.ds, created_by: boss(S("우나 용산")), visit_at: at(1, "15:30"), shared: true, brief: { used_for: "", size: "", copy: "", form: { type: "shoot", make: "메뉴판", what: "연어덮밥", tell: "" } }, photos: [["food", dish("🍣", "#d9e6ea"), "연어덮밥"]] },
  { id: 6, kind: "influencer", company_id: "schedule", store_id: S("스케줄 성수"), title: "디저트 먹스타 촬영", status: 1, priority: 1, assignee: P.mk, created_by: P.mk, visit_at: at(0, "15:00"), due: T0, shared: true, amount: 300000, payee: "예시 크리에이터 A", cost_status: 0, memo: "창가 자리, 시그니처 음료 2종 촬영.", talk: [["pay", P.mk, "촬영비 30만원 승인 부탁드려요.", 130], ["st", boss(S("스케줄 성수")), "창가 자리 비워둘게요.", 80]] },
  { id: 7, kind: "influencer", company_id: "jhk", store_id: HOME, title: "국밥 릴스 촬영", status: 1, assignee: P.mk, created_by: P.mk, visit_at: at(1, "14:00"), due: addDays(T0, 1), shared: true, amount: 200000, payee: "예시 크리에이터 B", cost_status: 1 },
  { id: 8, kind: "trial", company_id: "jhk", store_id: S("더기와 합정"), title: "샤오홍슈 체험단 10팀 모집", status: 1, assignee: P.mk, created_by: P.mk, due: addDays(T0, 6), shared: true },
  { id: 9, kind: "content", company_id: "jhk", store_id: S("대목"), title: "숯불 굽는 영상 촬영", status: 0, assignee: P.mk, created_by: P.lead, visit_at: at(2, "16:30"), due: addDays(T0, 2), shared: true },
  { id: 10, kind: "ad", company_id: "schedule", store_id: S("스케줄 동탄"), title: "네이버 플레이스 광고 문구 바꾸기", status: 0, priority: 1, assignee: P.mk, created_by: P.lead, due: T0 },
  { id: 11, kind: "ad", company_id: "wefun", client: "예시카페", title: "인스타 광고 2주 진행", status: 1, assignee: P.mk, created_by: P.mk, due: addDays(T0, 7), amount: 500000, payee: "광고비", cost_status: 0 },
  { id: 12, kind: "content", company_id: "wefun", client: "예시분식", title: "블로그 원고 3건", status: 2, assignee: P.mk, created_by: P.mk, due: addDays(T0, 1) },
  { id: 13, kind: "sales", company_id: "wefun", client: "예시베이커리", title: "제안서 보내고 미팅 잡기", status: 0, assignee: P.mk, created_by: P.mk, due: addDays(T0, 4) },
  { id: 14, kind: "settle", company_id: "wefun", client: "예시카페", title: "지난달 정산서 보내기", status: 0, assignee: P.mk, created_by: P.mk, due: T0, amount: 1100000, payee: "예시카페", cost_status: 2 },
  ...([["해정집", "design", "세트 메뉴 POP 인쇄", P.ds, -2], ["해정집", "content", "버섯전골 소개 글 올리기", P.mk, -1], ["해정집", "etc", "연말 영업시간 안내 붙이기", boss(HOME), -3], ["스케줄 성수", "content", "트리 앞자리 사진 올리기", P.mk2, -1], ["스케줄 성수", "ad", "지도 앱 영업시간 바꾸기", P.mk2, -2], ["스케줄 합정", "trial", "왕홍 방문 자리 확인", P.mk2, 1], ["대목", "ad", "플레이스 대표 사진 교체", P.mk, -4], ["더기와 합정", "etc", "단체 예약 안내문 만들기", P.mk, -2]] as [string, string, string, string, number][]).map(([shop, kind, title, assignee, due], i): Job => ({ id: 30 + i, kind, title, assignee, company_id: stores.find((s) => s.name === shop)!.company_id, store_id: S(shop), status: due < 0 ? 3 : 0, created_by: P.mk, due: addDays(T0, due), shared: true })),
  { id: 40, kind: "ad", company_id: "jhk", store_id: S("대목"), title: "점심 할인 문구 정하기", status: 1, assignee: P.mk, created_by: P.lead, due: addDays(T0, -2), shared: true },
  { id: 41, kind: "etc", company_id: "jhk", store_id: S("샤브인서울 신용산"), title: "간판 조명 수리 업체 정하기", status: 0, priority: 2, assignee: P.lead, created_by: boss(S("샤브인서울 신용산")), due: addDays(T0, -1), shared: true },
  { id: 15, kind: "etc", company_id: "schedule", title: "주간 보고 정리", status: 0, assignee: P.mk, created_by: P.mk, due: addDays(T0, 2) },
];
const tasks = jobs.map((j): Task => { const l = j.talk?.at(-1); return { store_id: null, client: "", status: 0, priority: 0, assignee: null, created_by: P.mk, due: null, visit_at: null, shared: false, amount: null, payee: null, cost_status: null, versions: j.arts?.length ?? 0, last_path: j.arts?.at(-1)?.[0] ?? null, created_at: ago(60 * 5 + j.id * 47), edited_at: j.id % 5 === 1 ? ago(35 + j.id * 3) : null, version_at: j.arts?.length ? ago(90 + j.id) : null, ordered: false, step: j.steps?.at(-1)?.[1] != null ? j.steps.at(-1)![2] : null, step_by: j.steps?.at(-1)?.[1] != null ? j.steps.at(-1)![0] : null, last_body: l?.[2] ?? null, last_author: l?.[1] ?? null, last_at: l ? ago(l[3]) : null, last_channel: l?.[0] ?? null, unread: 0, ...j } as Task; });

// ── 대화 ─────────────────────────────────────────────
const names = (r: Partial<Room> & { id: string; kind: Room["kind"] }) => ({ name: "", company_id: null, store_id: null, created_by: P.lead, peer: null, muted: false, ...r });
const notice = uid(500), hq = uid(501), jhk = uid(502), sch = uid(503), group = uid(504), dm = uid(505), shop = (i: number) => uid(520 + i);
const SAY: Record<string, [string, string, number, Any?][]> = {
  [notice]: [[P.ceo, "연말 영업시간 안내드려요. 12월 31일은 전 매장 밤 10시에 마감합니다.", 1500, { reactions: [{ member_id: P.lead, emoji: "👍" }, { member_id: P.mk, emoji: "👍" }] }], [P.lead, "난방기 주변에 물건을 두지 않았는지 마감 때 꼭 확인해 주세요.", 160]],
  [hq]: [[P.lead, "오늘 매출은 비 때문에 점심이 약했어요.", 300], [P.mk, "저녁 예약은 지난주보다 많아요. 단체가 세 팀 있어요.", 280], [P.ceo, "@이가온 단체 손님 자리 미리 봐주세요. @디자인 메뉴판도 확인 부탁해요.", 60]],
  [jhk]: [[P.mk, "해정집 버섯전골 POP 이번 주 안에 필요해요.", 400], [P.ds, "2번 시안까지 올려뒀어요.", 50, { file_path: poster("뜨끈한 겨울", "버섯전골 32,000원", "🍲", "#37508a"), file_name: "버섯전골 시안.jpg", is_image: true }]],
  [sch]: [[P.mk2, "성수점 트리 앞자리 사진이 반응이 좋아요.", 700]],
  [group]: [[P.mk, "이번 주 촬영 일정이에요. 오늘 성수 15시, 내일 해정집 14시.", 220], [P.ds, "@마케터 내일 우나 용산 촬영은 저도 같이 갈게요.", 200]],
  [dm]: [[P.mk, "메뉴판 문구 확인 부탁드려요.", 95], [P.ds, "네, 오후에 볼게요.", 90]],
};
stores.forEach((s, i) => { SAY[shop(i)] = [[boss(s.id), pick(["오늘 단체 손님이 두 팀 있어요.", "제빙기 점검 받았어요. 이상 없대요.", "신메뉴 찾는 손님이 많아요."], "a" + i), 260 + i * 37], ...(i % 3 ? [] : [[P.mk, "네, 확인했어요. 사진도 부탁드려요.", 120 + i * 11] as [string, string, number]])]; });
SAY[shop(stores.findIndex((s) => s.id === HOME))] = [[boss(HOME), "버섯전골 첫날 반응이 좋아요. 12그릇 나갔어요.", 210], [P.mk, "@점장 좋네요. 사진 몇 장 올려주실 수 있을까요? @해정집 모두 고생하셨어요.", 180], [boss(HOME), "네, 방금 찍은 거예요.", 40, { file_path: dish("🍲", "#e8d3bf"), file_name: "버섯전골.jpg", is_image: true, reactions: [{ member_id: P.mk, emoji: "😍" }] }]];
let postNo = 0;
const posts = Object.entries(SAY).flatMap(([room_id, l]) => l.map(([author, body, m, x]): Post & { room_id: string } => ({ id: ++postNo, room_id, author, body, file_path: null, file_name: null, is_image: false, deleted: false, created_at: ago(m), edited_at: null, reply_to: null, reply: null, reactions: [], ...x })));
const allRooms = [names({ id: notice, kind: "notice", name: "전체 공지" }), names({ id: hq, kind: "hq", name: "본사 전체" }), names({ id: jhk, kind: "company", company_id: "jhk" }), names({ id: sch, kind: "company", company_id: "schedule" }), names({ id: group, kind: "group", name: "촬영팀", created_by: P.mk }), names({ id: dm, kind: "dm" }), ...stores.map((s, i) => names({ id: shop(i), kind: "store", company_id: s.company_id, store_id: s.id }))];

// ── 매출 보고 ─────────────────────────────────────────
const WEEK = [1.28, 0.78, 0.82, 0.88, 0.95, 1.22, 1.42], FORE = ["cn", "jp", "tw", "hk", "us", "eu"];
const saleOf = (i: number, day: string) => Math.round(SHOPS[i][2] * WEEK[weekday(day)] * (0.86 + rnd(day + i) * 0.32) * 10) * 1000;
const VOCS = ["전골 국물이 진하다고 칭찬하신 손님이 계셨어요.", "대기 시간이 길었다는 말씀이 있어 음료를 드렸어요.", "직원이 친절했다고 후기를 남기고 가셨어요.", "아이 의자를 하나 더 두면 좋겠다고 하셨어요."];
const reports: Any[] = [];
for (let back = 0; back < 45; back++) stores.forEach((s, i) => {
  const day = addDays(T0, -back), done = back > 0 || (evening && i < 10 && s.id !== HOME); if (!done) return;
  const sales = saleOf(i, day), cash = Math.round(sales * (0.03 + rnd("c" + day + i) * 0.05) / 1000) * 1000, d1 = i % 3 ? Math.round(sales * 0.08 / 1000) * 1000 : 0, d2 = i % 3 ? Math.round(sales * 0.05 / 1000) * 1000 : 0, teams = Math.round(sales / 62000), n = 6 + Math.floor(rnd("n" + day + i) * 14), nav = Math.round(n * 0.5), cat = Math.round(n * 0.3);
  const foreign = Object.fromEntries(FORE.map((k) => [k, Math.floor(rnd(k + day + i) * (i < 5 ? 5 : 2))]).filter(([, v]) => v)) as Record<string, number>, dinner = Math.round(sales * 0.62 / 1000) * 1000;
  const detail: ReportDetail = { card: sales - cash - d1 - d2, cash, delivery: d1 + d2, ...(d1 && { d_baemin: d1, d_coupang: d2 }), lunch: sales - dinner, dinner, bookToday: n, bookTodayPeople: n * 3, t_naver: nav, t_catch: cat, t_phone: n - nav - cat, bookNext: n + 1, bookNextPeople: n * 3 + 2, foreign, voc: pick(VOCS, day + i), ops: "단체 두 팀, 저녁 7시에 만석이었어요.", menu: "신메뉴 문의가 많았어요.", hr: "홀 3명, 주방 2명" };
  reports.push({ id: 1000 + back * 30 + i, part: "hall", store_id: s.id, day, author: boss(s.id), sales, teams, foreign_teams: Object.values(foreign).reduce((x, y) => x + y, 0), purchase: null, detail, files: [], created_at: at(-back, "23:10"), updated_at: at(-back, "23:10") });
  if (back < 9) reports.push({ id: 5000 + back * 30 + i, part: "kitchen", store_id: s.id, day, author: boss(s.id), sales: null, teams: null, foreign_teams: null, purchase: Math.round(sales * 0.27 / 1000) * 1000, detail: { ops: "점심에 주문이 몰려 10분 정도 밀렸어요.", facility: "냉장고 온도 정상", menu: "전골이 가장 많이 나갔어요.", todo: "육수 미리 준비", hr: "직원 3명, 파출 1명" }, files: [], created_at: at(-back, "23:20"), updated_at: at(-back, "23:20") });
});
for (const back of [0, 1]) [[P.mk, ["해정집 POP 시안 확인", "성수 먹스타 촬영 준비", "플레이스 광고 문구 바꾸기"]], [P.ds, ["버섯전골 POP 2번 시안", "점심 메뉴판 배치"]], [P.mk2, ["트리 사진 고르기", "예약 문의 답하기"]]].forEach(([who, l], i) => reports.push({ id: 9000 + back * 10 + i, part: "work", store_id: null, day: addDays(T0, -back), author: who, sales: null, teams: null, foreign_teams: null, purchase: null, detail: { items: (l as string[]).map((t, k) => ({ t, done: back > 0 || k === 0 })) }, files: [], created_at: at(-back, "09:30"), updated_at: at(-back, "09:30") }));
const last = reports.find((r) => r.part === "hall" && r.store_id === HOME && r.day === addDays(T0, -1))!;
const comments = [{ id: 1, report_id: last.id, author: P.ceo, body: "버섯전골 반응 좋네요. 사진 있으면 올려주세요.", created_at: ago(300) }, { id: 2, report_id: last.id, author: boss(HOME), body: "네, 대화방에 올렸어요.", created_at: ago(40) }], checks = [{ report_id: last.id, member_id: P.ceo }, { report_id: last.id, member_id: P.lead }];
const dayRows = (list: Any[], day: string, me: string) => list.filter((r) => r.day === day).map((r) => {
  const same = list.filter((x) => x.store_id === r.store_id && x.part === r.part), d = r.detail as ReportDetail, sum = (k: string) => same.filter((x) => String(x.day).slice(0, 7) === day.slice(0, 7) && String(x.day) <= day).reduce((t, x) => t + ((x[k] as number) ?? 0), 0) || null, c = comments.filter((x) => x.report_id === r.id), k = checks.filter((x) => x.report_id === r.id);
  return { ...r, last_week: r.part === "work" ? null : same.find((x) => x.day === addDays(day, -7))?.sales ?? null, month_sales: sum("sales"), month_purchase: sum("purchase"), line: String(d.voc || d.ops || d.items?.[0]?.t || ""), items: d.items?.length ?? null, done: d.items?.filter((x) => x.done).length ?? null, files: 0, comments: c.length, last_comment: c.at(-1)?.author ?? null, checked: k.some((x) => x.member_id === me), checks: k.length };
});

// ── 예약과 리뷰 ────────────────────────────────────────
const FAMILY = ["가온", "나래", "다솜", "라온", "마루", "보람", "새봄", "아람", "하람", "Emma", "Yuki", "Chen"], ASK = ["", "", "", "창가 자리 부탁드려요", "생일이라 케이크를 가져가요", "아기 의자 하나 필요해요", "땅콩 알레르기가 있어요", "조용한 자리 부탁드려요", "사진 찍기 좋은 자리면 좋겠어요"], HOURS = ["11:30", "12:00", "12:30", "13:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00"];
const book = (i: number, day: string): Book => ({ asof: `${+day.slice(5, 7)}/${+day.slice(8)} 10:00`, rows: Array.from({ length: 8 + Math.floor(rnd("b" + day + i) * 9) }, (_, k): Row => { const s = `${day}${i}/${k}`, q = pick(ASK, "q" + s); return { t: pick(HOURS, "t" + s), p: rnd("p" + s) > 0.88 ? 8 : 2 + Math.floor(rnd("h" + s) * 3), n: pick(FAMILY, "n" + s), tel: "0000", src: pick(["naver", "naver", "catch", "phone"] as const as unknown as NonNullable<Row["src"]>[], "s" + s), ...(q && { q }) }; }).sort((a, b) => a.t.localeCompare(b.t)) });
const GOOD: [Review["src"], number, string][] = [["naver", 5, "국물이 깊고 직원분이 친절해서 기분 좋게 먹었어요."], ["naver", 5, "부모님 모시고 갔는데 모두 만족했어요. 자리도 넓어요."], ["google", 5, "Great food and very friendly staff. We will come back."], ["catch", 4.5, "예약한 시간에 바로 앉았어요. 분위기가 좋아요."], ["delivery", 5, "포장이 깔끔하고 따뜻하게 왔어요."], ["naver", 4, "맛있어요. 주말에는 조금 붐벼요."]], POOR: [Review["src"], number, string][] = [["naver", 3, "음식은 좋은데 20분 넘게 기다렸어요."], ["delivery", 2, "소스가 빠져서 왔어요. 확인 부탁드려요."], ["google", 3, "The room was a bit cold near the door."]];
const voc = (i: number, day: string): Voc => {
  const l: Review[] = GOOD.filter((_, k) => rnd(`g${day}${i}${k}`) > 0.35).map(([src, star, text]) => ({ src, star, text, ...(/친절|friendly/.test(text) && { good: true }), ...(rnd("a" + day + i + text) > 0.5 && { ans: "소중한 후기 감사합니다. 다음에도 편히 들러주세요." }) })), b = i % 2 === 0 || SHOPS[i][0] === "해정집" ? pick(POOR, "v" + day + i) : null;
  if (b) l.unshift({ src: b[0], star: b[1], text: b[2], bad: true });
  if (!l.length) l.push({ src: "naver", star: 5, text: "깔끔하고 맛있어요." });
  return { list: l, reply: [l.filter((r) => r.ans).length, l.length], sum: { summary: b ? "맛과 친절은 좋은 평가가 이어졌고, 아쉬운 점이 한 건 있었어요." : "전체적으로 만족스러운 하루였어요.", ...(b && { issues: [b[2].startsWith("The") ? "문 옆 자리가 춥다는 의견" : b[2]] }), service: ["직원 응대 칭찬"], menu: ["국물 요리 반응이 좋음"], space: ["넓은 자리와 분위기 언급"] } };
};
const boards: Board<unknown>[] = [];
for (let d = -9; d <= 2; d++) stores.forEach((s, i) => { const day = addDays(T0, d), r = { store_id: s.id, day, updated_by: P.mk, updated_at: d >= 0 ? ago(35) : at(d, "10:00") }; boards.push({ ...r, kind: "book", data: book(i, day) }); if (d <= 0) boards.push({ ...r, kind: "voc", data: voc(i, day) }); });
const vocPosts: VocPost[] = [0, -1].flatMap((d, k) => [{ id: 1 + k * 2, store_id: HOME, day: addDays(T0, d), kind: "voice" as const, author: P.ceo, body: "아쉬운 의견은 그날 안에 답글을 달아주세요.", created_at: ago(240 + k * 1440), edited_at: null }, { id: 2 + k * 2, store_id: HOME, day: addDays(T0, d), kind: "action" as const, author: boss(HOME), body: "손님께 사과드리고 답글을 남겼어요. 바쁜 시간에 홀 인원을 한 명 늘렸어요.", created_at: ago(120 + k * 1440), edited_at: null }]);
const logins = stores.flatMap((s, i) => [["naver", true], ["catch", i !== 4]].map(([site, ok]) => ({ store_id: s.id, site, ok, checked_at: ago(50) })));

// ── 먹스타·체험단 ──────────────────────────────────────
const lists = [["t1", "더기와 합정", "trial", "10팀", "5만원 식사권"], ["t2", "스케줄 성수", "wanghong", "4팀", "15만원 식사권"], ["t3", "스케줄 성수", "mukstar", "", "시그니처 음료와 디저트"], ["t4", "해정집", "mukstar", "", "버섯전골 2인"]].map(([id, name, kind, goal, offer]) => ({ id, name, kind: kind as Trial["kind"], company_id: stores.find((s) => s.name === name)!.company_id, store_id: S(name), active: true, goal, offer, url: "", synced_at: ago(20) }));
const visits: (Visit & { list: Any })[] = lists.flatMap((l, i) => Array.from({ length: i < 2 ? 7 : 4 }, (_, k) => {
  const d = k - (i < 2 ? 4 : 1), state: Visit["state"] = d < 0 ? (i === 0 && k === 1 ? "noshow" : "done") : "wait";
  return { list_id: l.id, key: `${l.id}-${k}`, no: k + 1, name: `예시 계정 ${"가나다라"[i]}${k + 1}`, followers: `${(1.2 + rnd(l.id + k) * 8).toFixed(1)}만`, visit_at: at(d, d === 0 ? ["17:00", "18:30", "15:00", "20:00"][i] : pick(["13:00", "15:00", "18:00", "19:30"], l.id + k)), offer: l.offer, people: `${1 + (k % 3)}명`, note: k === 5 ? "창가 자리 요청" : "", state, post_url: "", review_url: "", link: "", list: { name: l.name, kind: l.kind, company_id: l.company_id, store_id: l.store_id } };
}));

// ── 함께 쓰는 달력 ───────────────────────────────────────
const plan = (id: number, kind: string, title: string, d: number, at: string | null, who: Any, x: Any = {}) => ({ id, kind, title, day: addDays(T0, d), at, repeat: "", until: null, memo: "", everyone: false, people: [] as string[], stores: [] as string[], companies: [] as string[], created_by: P.ceo, ...who, ...x });
const events = [plan(1, "conference", "주간 회의", -14 - ((weekday(T0) + 6) % 7), "10:00:00", { companies: ["jhk", "schedule"] }, { repeat: "week", memo: "지난주 매출과 이번 주 할 일" }), plan(2, "meeting", "해정집 신메뉴 시식", 0, "16:00:00", { stores: [HOME], people: [P.mk, P.ds] }, { created_by: P.mk, memo: "버섯전골 간 맞추기" }), plan(3, "pnl", "손익 보고", 3, null, { everyone: true }, { repeat: "month", memo: "매장마다 손익표 올리기" }), plan(4, "meeting", "예시카페 미팅", 2, "14:00:00", { companies: ["wefun"] }, { created_by: P.mk }), plan(5, "etc", "소방 점검", 5, "11:00:00", { stores: [HOME] }, { created_by: boss(HOME) })];

// ── 지출 ─────────────────────────────────────────────
const spend = (id: number, d: number, store: string | null, company_id: string, part: string, pay_by: Expense["pay_by"], category: string, payee: string, amount: number, status = 0, memo = "", reply = ""): Expense => ({ id, company_id, store_id: store && S(store), day: addDays(T0, d), part, pay_by, category, payee, memo, amount, account: pay_by === "transfer" ? "예시은행 000-000-000000" : "", files: [], status, reply, created_by: store ? boss(S(store)) : P.mk, created_at: at(d, "11:00"), paid_by: status === 1 ? P.acc : null, paid_at: status === 1 ? at(d, "16:00") : null });
const expenses = [spend(12, 0, "해정집", "jhk", "kitchen", "transfer", "food", "예시정육", 640000, 0, "한우 사골과 양지"), spend(11, 0, "우나 용산", "jhk", "hall", "transfer", "repair", "예시설비", 180000, 0, "에어컨 배수 점검"), spend(10, 0, "대목", "jhk", "kitchen", "card", "supply", "예시마트", 47000), spend(9, -1, "해정집", "jhk", "hall", "transfer", "parttime", "파출 1명", 120000, 2, "저녁 파출", "근무 시간을 적어주세요."), spend(8, -1, "더기와 합정", "jhk", "kitchen", "transfer", "food", "예시수산", 380000, 1, "연어와 새우"), spend(7, -1, null, "wefun", "hq", "easy", "ad", "촬영 소품", 56000), spend(6, -2, "해정집", "jhk", "hall", "card", "drink", "예시주류", 230000), spend(5, -2, "공감 홍대", "jhk", "bar", "transfer", "drink", "예시주류", 310000, 1), spend(4, -3, "샤브인서울 합정", "jhk", "kitchen", "easy", "supply", "위생 장갑", 38000), spend(3, -1, "스케줄 성수", "schedule", "hall", "transfer", "fixture", "예시가구", 420000, 0, "의자 6개")];

// ── 날씨 ─────────────────────────────────────────────
const sky = (day: string): Sky => { const near = day >= addDays(T0, -1), t = Math.round(rnd("w" + day) * 6) - 3, w = pick(["clear", "partly", "cloudy"] as const as unknown as ("clear" | "partly" | "cloudy")[], day), h = (w: "clear" | "partly" | "cloudy" | "rain" | "snow", x: number, n = 0) => ({ w, t: x, h: n });
  return near ? { RKSS: { am: h("cloudy", 2), pm: h("rain", 4, 5) }, RKSM: { am: h("snow", -1, 3), pm: h("cloudy", 1) }, RKSO: { am: h("clear", -2), pm: h("partly", 3) } } : Object.fromEntries(["RKSS", "RKSM", "RKSO"].map((k, i) => [k, { am: h(w, t - i), pm: h(i ? w : "clear", t + 4 - i) }])); };

// ── 역할마다 보이는 것만 남긴다 (실제 서버 규칙과 같은 뜻) ────────────────
function world(roleId: string) {
  const me = DEMO_ID!, r = roles.find((x) => x.id === roleId)!, cos = r.see_all ? companies.map((c) => c.id) : memberCompanies.filter((x) => x.member_id === me).map((x) => x.company_id), own = memberStores.filter((x) => x.member_id === me).map((x) => x.store_id);
  const inShop = (id: unknown) => (r.side === "store" ? own.includes(id as string) : cos.includes(stores.find((s) => s.id === id)?.company_id ?? "")), shopMade = (id: string) => memberStores.some((m) => m.member_id === id);
  const hears = (c: Task["last_channel"]) => (c === "in" ? r.chat_in : c === "st" ? r.chat_st : c === "pay" ? r.chat_pay : false);
  const mine = tasks.filter((t) => t.assignee === me || t.created_by === me || (r.side === "store" ? own.includes(t.store_id!) && (!r.visits_only || !!t.visit_at) && (t.shared || shopMade(t.created_by)) : cos.includes(t.company_id) && (!r.see_design || t.kind === "design") && (!r.see_paid || t.amount !== null)));
  const job = (id: number) => jobs.find((j) => j.id === id)!, base = (t: Task) => { const { memo, brief, items, arts, photos, talk, steps, ...x } = t as Task & Job; void steps; void memo; void brief; void items; void arts; void photos; void talk; return x; };
  const shown = mine.map((t) => { const talk = (job(t.id).talk ?? []).filter((x) => hears(x[0])), l = talk.at(-1); return { ...base(t), ...(!r.can_cost && { amount: null, payee: null, cost_status: null }), ...(!r.can_art && { last_path: null }), last_channel: l?.[0] ?? null, last_author: l?.[1] ?? null, last_body: l?.[2] ?? null, last_at: l ? ago(l[3]) : null, unread: l && l[1] !== me ? 1 : 0 }; });
  const seat = (x: (typeof allRooms)[number]): string[] => x.kind === "notice" ? members.map((m) => m.id) : x.kind === "hq" ? members.filter((m) => roles.find((k) => k.id === m.role_id)!.side === "hq").map((m) => m.id) : x.kind === "group" ? [P.mk, P.ds, P.lead] : x.kind === "dm" ? [P.mk, P.ds] : [P.ceo, P.lead, ...memberCompanies.filter((m) => m.company_id === x.company_id && (x.kind === "company" || m.member_id !== P.acc)).map((m) => m.member_id), ...(x.store_id ? memberStores.filter((m) => m.store_id === x.store_id && m.member_id !== P.part).map((m) => m.member_id) : [])];
  const rooms = allRooms.filter((x) => seat(x).includes(me)).map((x) => { const l = posts.filter((p) => p.room_id === x.id), z = l.at(-1)!; return { ...x, peer: x.kind === "dm" ? seat(x).find((m) => m !== me)! : null, last_body: z.body, last_author: z.author, last_at: z.created_at, last_file: !!z.file_path, last_image: z.is_image, last_deleted: false, unread: Date.now() - +new Date(z.created_at) < 200 * 6e4 && z.author !== me ? 1 : 0 }; }).sort((a, b) => b.last_at.localeCompare(a.last_at));
  const roomIds = new Set(rooms.map((x) => x.id)), reads = reports.filter((x) => (x.part === "work" ? r.see_all || x.author === me || (r.see_company && x.author !== P.ds) : r.can_report || r.see_report ? inShop(x.store_id) : false)), trials = r.see_paid || r.see_design ? [] : lists.filter((l) => inShop(l.store_id));
  const crew = staffWorld({ me, r, own, cos, members, roles, stores, memberStores, memberCompanies, tasks: shown as Task[], at, ago, rnd, poster, HOME, ids: P, boss });
  const term = (i: string, left: number): Dazong => ({ store: `${stores.find((x) => x.id === S(i))!.name}점`, plan: "유료 1년", from: addDays(T0, left - 364), to: addDays(T0, left), state: "완료", round: "1차수", url: "" });
  const pay = (agency: string, i: string, what: string, sum: number, d: number | null): AgencyPay => ({ store: i, agency, what, sum, bill: d === null ? "발행요청" : "수취완료", state: d === null ? "미입금" : "입금완료", paid: d === null ? "" : addDays(T0, d) });
  const sheetLists = [
    { kind: "dazong", company_id: "jhk", rows: [term("해정집", 26), term("대목", 190), { store: "공감 합정점", plan: "유료 1년", from: "", to: "", state: "미등록", round: "", url: "" }] }, { kind: "dazong", company_id: "schedule", rows: [term("스케줄 합정", 310)] },
    { kind: "pay", company_id: "jhk", rows: [pay("예시 대행사 A", "해정집", "플레이스 관리 2주", 660000, null), pay("예시 대행사 B", "대목", "먹스타 2팀", 880000, null), pay("예시 대행사 A", "대목", "플레이스 관리 2주", 660000, -8), pay("예시 대행사 C", "우나 용산", "트위터 1회", 330000, -35)] },
    { kind: "pay", company_id: "schedule", rows: [pay("예시 대행사 A", "스케줄 성수", "플레이스 관리 2주", 770000, -2)] },
  ].map((x) => ({ ...x, synced_at: ago(20) }));
  const masked = r.side === "store" && !r.can_report;   // 직원·알바는 손님 연락처 없는 예약만
  const tables: Record<string, Any[]> = {
    members, roles, companies, stores: r.side === "store" ? stores.filter((s) => own.includes(s.id)) : stores, member_companies: memberCompanies, member_stores: memberStores,
    task_notes: r.side === "hq" ? mine.filter((t) => t.created_by === me && job(t.id).memo).map((t) => ({ task_id: t.id, memo: job(t.id).memo ?? "" })) : [],
    design_briefs: r.can_art ? mine.filter((t) => job(t.id).brief).map((t) => { const j = job(t.id), f = (j.brief!.form ?? {}) as Any; return { task_id: t.id, ...j.brief, form: { ...f, ...(j.items && { items: j.items }) }, make: f.make ?? null, type: f.type ?? null, when: f.when ?? null }; }) : [],
    design_versions: r.can_art ? mine.flatMap((t) => (job(t.id).arts ?? []).map(([path, by], i) => ({ id: t.id * 10 + i, task_id: t.id, no: i + 1, path, uploaded_by: by, created_at: ago(300 - i * 250) }))) : [],
    design_photos: r.can_art ? mine.flatMap((t) => (job(t.id).photos ?? []).map(([slot, path, caption], i) => ({ id: t.id * 10 + i, task_id: t.id, slot, path, caption, added_by: t.created_by, created_at: ago(600) }))) : [],
    task_steps: r.visits_only ? [] : mine.flatMap((t) => (job(t.id).steps ?? []).map(([author, status, body, m], i) => ({ id: t.id * 10 + i, task_id: t.id, author, status, body, created_at: ago(m) }))),
    messages: mine.flatMap((t) => (job(t.id).talk ?? []).filter((x) => hears(x[0])).map(([channel, author, body, m], i) => ({ id: t.id * 10 + i, task_id: t.id, channel, author, body, created_at: ago(m) }))),
    reports: reads, report_comments: comments.filter((c) => reads.some((x) => x.id === c.report_id)), report_checks: checks.filter((c) => reads.some((x) => x.id === c.report_id)),
    boards: boards.filter((b) => inShop(b.store_id) && !r.see_paid && !r.see_design && !(b.kind === "book" && masked) && !(b.kind === "voc" && r.visits_only)) as Any[],
    my_notes: [["todo", "인쇄소에 견적 전화하기", 0, "15:00:00", true], ["todo", "회의 때 물어볼 것 정리", 1, null, false], ["note", "이번 달에 기억할 것\n- 연말 영업시간 다시 확인\n- 새 메뉴 사진은 창가 자리에서", null, null, true], ["note", "읽어볼 글\n겨울 메뉴 플레이팅 모음", null, null, false]].map(([kind, body, d, at, pinned], i) => ({ id: i + 1, kind, body, pinned, done: false, due: d === null ? null : addDays(T0, d as number), at, updated_at: ago(i * 60) })),
    events: events.filter((e) => e.created_by === me || r.see_all || e.everyone || e.people.includes(me) || e.stores.some((s) => own.includes(s)) || (r.side === "hq" && e.companies.some((c) => cos.includes(c)))) as Any[], voc_posts: r.see_paid || r.see_design ? [] : (vocPosts.filter((v) => inShop(v.store_id)) as Any[]), site_logins: r.side === "hq" ? logins.filter((l) => inShop(l.store_id)) : [],
    shoot_plans: [], finals: [],
    sheet_lists: sheetLists.filter((x) => r.see_all || members.find((m) => m.id === me)!.is_admin || ((r.see_paid || (x.kind === "dazong" && r.see_company)) && cos.includes(x.company_id))),
    trial_visits: visits.filter((v) => trials.some((l) => l.id === v.list_id)),
    expenses: (r.can_cost || r.can_report ? expenses.filter((e) => (r.side === "store" ? inShop(e.store_id) : cos.includes(e.company_id))) : []) as Any[],
    room_posts: posts.filter((p) => roomIds.has(p.room_id)) as Any[], room_reads: rooms.map((x) => ({ room_id: x.id, read_at: x.unread ? ago(5000) : ago(0), pinned: x.kind === "notice", hidden_at: null })), room_folders: roleId === "marketer" ? [{ id: uid(900), name: "촬영", items: [{ room_id: group }, { room_id: shop(0) }] }] : [],
  };
  const news = r.see_company || r.see_design ? mine.filter((t) => (job(t.id).brief?.form as Any)?.type === "menu").map((t) => t.id) : [];
  const ap = (kind: string, ref: number, status: number, asked_by: string, m: number, reason: string) => { const t = tasks.find((x) => x.id === ref), q = reports.find((x) => x.id === ref); return { kind, ref, status, asked_by, asked_at: ago(m + 90), decided_at: status ? ago(m) : (null as string | null), reason, store_id: (kind === "report" ? q?.store_id : t?.store_id) as string | null, company_id: t?.company_id ?? null, title: kind === "report" ? `${+String(q?.day).slice(5, 7)}/${+String(q?.day).slice(8)} 홀 보고` : t?.title ?? "" }; };
  const approvals = [ap("task", 1, 0, P.ds, 0, ""), ap("task", 3, 2, P.ds, 120, "글씨를 조금 더 크게 해주세요"), ap("report", last.id as number, 0, String(last.author), 0, "")];
  const rpc: Record<string, (p: Any) => unknown> = {
    task_summaries: () => shown, unseen_changes: () => news,
    read_task: (p) => { const t = shown.find((x) => x.id === p.p_task); if (t) t.unread = 0; const i = news.indexOf(p.p_task as number); if (i >= 0) news.splice(i, 1); return null; },
    menu_check: () => [{ member_id: null, checked_at: null, may: r.side === "store", fix: r.side === "store" }],
    room_summaries: () => rooms, read_room: (p) => { const x = rooms.find((y) => y.id === p.p_room); if (x) x.unread = 0; return null; }, removed_rooms: () => [],
    room_seats: (p) => { const x = allRooms.find((y) => y.id === p.p_room); return x ? seat(x).map((member_id) => ({ member_id, read_at: member_id === me || rnd(member_id + x.id) > 0.3 ? ago(1) : ago(5000), since: ago(90000) })) : []; },
    report_day: (p) => dayRows(reads, String(p.p_day), me),
    trial_summary: () => trials.map((l) => { const v = visits.filter((x) => x.list_id === l.id), n = (s: string) => v.filter((x) => x.state === s).length; return { ...l, booked: v.length, visited: n("done"), posted: Math.max(0, n("done") - 1), noshow: n("noshow"), next_at: v.filter((x) => x.state === "wait" && x.visit_at! > new Date().toISOString()).map((x) => x.visit_at!).sort()[0] ?? null }; }),
    signups_waiting: () => (members.find((x) => x.id === me)!.is_admin || (r.can_staff && own.includes(S("해정집"))) ? [{ user_id: uid(950), name: "도도해", email: "sample@example.com", phone: "01000000000", company_id: "jhk", store_id: HOME, role_id: "staff", title: "", created_at: ago(70) }] : []),
    member_cards: () => members.filter((m) => m.id === me || r.see_all || members.find((x) => x.id === me)!.is_admin || (r.can_invite_store && memberStores.some((s) => s.member_id === m.id && own.includes(s.store_id)))).map((m) => ({ member_id: m.id, email: "sample@example.com", phone: "01000000000", title: "" })),
    sheet_status: () => ({ key: true, ready: true, trials: ago(20), lists: lists.length, collect: true, boards: ago(35), sheets: ["sales", "dazong", "pay"], sales: ago(20), tables: ago(20) }), my_signup: () => null,
    item_notes: () => notes().map(({ who, born, ...n }) => { const l = people(n.kind, n.ref), key = n.kind + n.ref; return { ...n, seen: l.filter((x) => x.seen_at && x.member_id !== who).length, emojis: l.map((x) => x.emoji).filter(Boolean), star: starred.has(key), fresh: who !== me && Date.now() - +new Date(born) < 12 * 36e5 && !opened.has(key) }; }),
    item_people: (p) => people(String(p.p_kind), String(p.p_ref)),
    mark_item: (p) => { opened.add(`${p.p_kind}${p.p_ref}`); return p.p_kind === "task" ? rpc.read_task({ p_task: Number(p.p_ref) }) : null; },
    cheer_item: (p) => { cheers.set(`${p.p_kind}${p.p_ref}`, String(p.p_emoji)); return null; },
    star_item: (p) => { const k = `${p.p_kind}${p.p_ref}`; if (p.p_on) starred.add(k); else { starred.delete(k); const t = shown.find((x) => p.p_kind === "task" && String(x.id) === p.p_ref); if (t) t.priority = 0; } return null; },
    react: (p) => { const x = tables.room_posts.find((y) => y.id === p.p_post); if (x) x.reactions = [...(x.reactions as { member_id: string }[]).filter((y) => y.member_id !== me), ...(p.p_emoji ? [{ member_id: me, emoji: p.p_emoji }] : [])]; return null; },
    save_voc: (p) => { const x = tables.voc_posts.find((y) => y.id === p.p_id); if (x) Object.assign(x, { kind: p.p_kind, body: p.p_body, edited_at: ago(0) }); else tables.voc_posts.push({ id: ++no, store_id: p.p_store, day: p.p_day, kind: p.p_kind, author: me, body: p.p_body, created_at: ago(0), edited_at: null }); return null; },
    my_books: (p) => (masked ? boards.filter((b) => b.kind === "book" && inShop(b.store_id) && (p.p_days as string[]).includes(b.day)).map((b) => { const d = b.data as Book; return { ...b, data: { asof: d.asof, rows: d.rows.map(({ tel, ...x }) => (void tel, x)) } }; }) : []),
    approval_list: () => approvals.filter((x) => (x.kind === "report" ? reads.some((y) => y.id === x.ref) : shown.some((t) => t.id === x.ref)) && (x.kind !== "cost" || r.can_cost)).map((x) => ({ ...x, reason: r.can_approve || x.asked_by === me || shown.find((t) => x.kind !== "report" && t.id === x.ref)?.assignee === me ? x.reason : "" })),
    ask_approval: (p) => { const i = approvals.findIndex((x) => x.kind === p.p_kind && x.ref === p.p_ref), t = shown.find((x) => x.id === p.p_ref), q = reads.find((x) => x.id === p.p_ref), x = { kind: p.p_kind as string, ref: p.p_ref as number, status: 0, asked_by: me, asked_at: ago(0), decided_at: null as string | null, reason: "", store_id: (p.p_kind === "report" ? q?.store_id : t?.store_id) as string | null, company_id: t?.company_id ?? null, title: p.p_kind === "report" ? "보고" : t?.title ?? "" }; if (i < 0) approvals.push(x); else approvals[i] = x; return null; },
    decide_approval: (p) => { let x = approvals.find((y) => y.kind === p.p_kind && y.ref === p.p_ref); const t = shown.find((y) => y.id === p.p_ref); if (!x) { x = ap(p.p_kind as string, p.p_ref as number, 0, t!.created_by, 60, ""); approvals.push(x); } Object.assign(x, { status: p.p_ok === null ? 0 : p.p_ok ? 1 : 2, decided_at: p.p_ok === null ? null : ago(0), reason: p.p_reason ?? "" }); if (p.p_kind === "cost" && t) t.cost_status = p.p_ok ? 1 : 0; return null; },
    task_doers: () => (r.can_create ? members.filter((m) => { const k = roles.find((x) => x.id === m.role_id)!; return k.side === "hq" && !k.see_paid && (r.side === "hq" || k.see_design); }).map((m) => ({ member_id: m.id, companies: roles.find((x) => x.id === m.role_id)!.see_all ? cos.length ? cos : [] : memberCompanies.filter((c) => c.member_id === m.id && (r.side === "store" ? own.some((s) => stores.find((x) => x.id === s)!.company_id === c.company_id) : cos.includes(c.company_id))).map((c) => c.company_id) })).filter((x) => x.companies.length) : []),
    order_targets: () => (r.side === "hq" || r.can_report ? members.filter((m) => m.id !== me && !roles.find((k) => k.id === m.role_id)!.visits_only).map((m) => { const k = roles.find((x) => x.id === m.role_id)!, st = memberStores.filter((x) => x.member_id === m.id).map((x) => x.store_id), cs = k.see_all ? companies.map((c) => c.id) : k.side === "hq" ? memberCompanies.filter((x) => x.member_id === m.id).map((x) => x.company_id) : [...new Set(st.map((x) => stores.find((s) => s.id === x)!.company_id))]; return { member_id: m.id, role_id: m.role_id, stores: st, companies: cs, all: k.see_all, side: k.side }; })
      .filter((t) => r.see_all || t.all || (r.side === "store" ? (t.side === "store" ? t.stores.some((s) => own.includes(s)) : t.companies.some((c) => own.some((s) => stores.find((x) => x.id === s)!.company_id === c))) : t.companies.some((c) => cos.includes(c)))) : []),
    send_order: (p) => { const o = p.p as { title: string; due: string | null; body: string; to: { store_id: string | null; company_id: string | null; assignee: string | null }[] }; return o.to.map((x) => { const id = ++no, t: Task = { ...shown[0], id, created_at: ago(0), edited_at: null, version_at: null, client: "", kind: "etc", title: o.title, status: 0, priority: r.see_all ? 1 : 0, company_id: stores.find((s) => s.id === x.store_id)?.company_id ?? x.company_id ?? "jhk", store_id: x.store_id, assignee: x.assignee, created_by: me, due: o.due, visit_at: null, shared: !!x.store_id, amount: null, payee: null, cost_status: null, versions: 0, last_path: null, last_body: null, last_author: null, last_at: null, last_channel: null, unread: 0, ordered: true, step: null, step_by: null }; shown.push(t); tables.task_steps.push({ id: ++no, task_id: id, author: me, status: null, body: o.body, created_at: ago(0) }); return id; }); },
    step_task: (p) => { const t = shown.find((x) => x.id === p.p_task); if (t) Object.assign(t, { status: p.p_status, step: p.p_body || t.step, step_by: me }); tables.task_steps.push({ id: ++no, task_id: p.p_task, author: me, status: p.p_status, body: p.p_body, created_at: ago(0) }); return null; },
    save_event: (p) => { const e = p.p as Any, x = tables.events.find((y) => y.id === e.id); if (x) Object.assign(x, e); else tables.events.push({ created_by: me, ...e, id: e.id ?? ++no }); return e.id ?? no; },
    drop_event: (p) => { tables.events = tables.events.filter((x) => x.id !== p.p_id); return null; },
    drop_voc: (p) => { tables.voc_posts = tables.voc_posts.filter((x) => x.id !== p.p_id); return null; },
  };
  // 확인·이모티콘·중요 표시: 볼 수 있는 사람을 어림잡아 정하고, 누른 것은 이 창에서만 바뀐다
  const opened = new Set<string>(), cheers = new Map<string, string>(), starred = new Set<string>([`voc${HOME}:${T0}`, `report${last.id}`]);
  const notes = () => [...shown.map((t) => ({ kind: "task", ref: String(t.id), store_id: t.store_id, day: null as string | null, part: null as unknown, who: t.created_by, born: rnd("new" + t.id) > 0.8 ? ago(100) : ago(3000) })), ...reads.filter((x) => String(x.day) > addDays(T0, -14)).map((x) => ({ kind: "report", ref: String(x.id), store_id: x.store_id as string | null, day: x.day as string | null, part: x.part, who: x.author as string, born: x.created_at as string })), ...tables.boards.filter((b) => b.kind === "voc").map((b) => ({ kind: "voc", ref: `${b.store_id}:${b.day}`, store_id: b.store_id as string | null, day: b.day as string | null, part: null as unknown, who: b.updated_by as string, born: b.updated_at as string }))];
  const people = (kind: string, ref: string) => { const n = notes().find((x) => x.kind === kind && x.ref === ref); if (!n) return []; const t = shown.find((x) => kind === "task" && String(x.id) === ref), co = t?.company_id ?? stores.find((s) => s.id === n.store_id)?.company_id ?? "jhk", key = kind + ref;
    return members.filter((m) => { const k = roles.find((x) => x.id === m.role_id)!; return k.see_all || m.id === n.who || m.id === t?.assignee || (k.side === "hq" ? memberCompanies.some((c) => c.member_id === m.id && c.company_id === co) && (k.see_design ? t?.kind === "design" : k.see_paid ? kind === "report" || t?.amount != null : true) : m.id !== P.part && (!t || t.shared || shopMade(t.created_by)) && memberStores.some((s) => s.member_id === m.id && s.store_id === n.store_id)); })
      .map((m) => { const saw = m.id === me ? opened.has(key) : m.id === n.who || rnd(m.id + key) > 0.45; return { member_id: m.id, seen_at: saw ? (m.id === me ? ago(0) : ago(5 + Math.round(rnd(key + m.id) * 200))) : null, emoji: m.id === me ? cheers.get(key) ?? "" : saw && m.id !== n.who && rnd("e" + m.id + key) > 0.6 ? pick(["👍", "❤️", "✅"], m.id + key) : "" }; }); };
  // 예시에서 보낸 글과 바꾼 상태. 새로 고치면 사라진다
  let no = 1e6;
  const write = (table: string, method: string, body: Any, q: URLSearchParams): Any[] | null => {
    const row = { id: ++no, author: me, created_at: ago(0), ...body };
    if (method === "POST" && table === "messages") { tables.messages.push(row); const t = shown.find((x) => x.id === body.task_id); if (t) Object.assign(t, { last_body: body.body, last_author: me, last_at: row.created_at, last_channel: body.channel }); return [row]; }
    if (method === "POST" && table === "report_comments") { tables.report_comments.push(row); comments.push(row as unknown as (typeof comments)[number]); return [row]; }
    if (method === "POST" && table === "room_posts" && !body.file_path) { const to = tables.room_posts.find((x) => x.id === body.reply_to); tables.room_posts.push({ file_path: null, file_name: null, is_image: false, deleted: false, edited_at: null, reply_to: null, reactions: [], ...row, reply: to ?? null }); const x = rooms.find((y) => y.id === body.room_id); if (x) Object.assign(x, { last_body: body.body, last_author: me, last_at: row.created_at, last_file: false, last_image: false }); return [row]; }
    if (method === "POST" && table === "my_notes") { tables.my_notes.push({ pinned: false, done: false, due: null, at: null, updated_at: ago(0), ...row }); return [row]; }
    if (table === "my_notes") { const id = q.get("id")?.slice(3), x = tables.my_notes.find((n) => String(n.id) === id); if (!x) return null; if (method === "DELETE") tables.my_notes = tables.my_notes.filter((n) => n !== x); else Object.assign(x, body); return [x]; }
    if (method === "POST" && table === "task_notes") { const x = tables.task_notes.find((n) => n.task_id === body.task_id); if (x) Object.assign(x, body); else tables.task_notes.push(body); return [body]; }
    if (method === "PATCH" && (table === "tasks" || table === "task_costs")) { const t = shown.find((x) => `eq.${x.id}` === q.get(table === "tasks" ? "id" : "task_id")); if (!t) return null; Object.assign(t, table === "tasks" ? body : { cost_status: body.status }); return [{ id: t.id, task_id: t.id }]; }
    return null;
  };
  return { tables, rpc: { ...rpc, ...crew.rpc }, write, lists: crew.lists as Record<string, () => Any[]> };
}

// ── 화면이 보내는 물음에 답하기 ──────────────────────────────
/** 쉼표로 나누되 괄호와 따옴표 안은 건너뛴다 */
const cut = (s: string) => { const out = [""]; let deep = 0, quote = false; for (let i = 0; i < s.length; i++) { const c = s[i]; if (quote && c === "\\") { out[out.length - 1] += c + (s[++i] ?? ""); continue; } if (c === '"') quote = !quote; if (!quote) { if (c === "(") deep++; if (c === ")") deep--; if (c === "," && !deep) { out.push(""); continue; } } out[out.length - 1] += c; } return out; };
const bare = (v: string) => v.replace(/^"([\s\S]*)"$/, "$1").replace(/\\(.)/g, "$1");
const order = (a: unknown, b: unknown) => { if (typeof a === "number") return a - Number(b); const x = String(a), y = String(b); return x.includes("T") && y.includes("T") ? +new Date(x) - +new Date(y) : x < y ? -1 : x > y ? 1 : 0; };
function test(v: unknown, how: string): boolean {
  const i = how.indexOf("."), op = how.slice(0, i), to = how.slice(i + 1);
  if (op === "not") return !test(v, to);
  if (op === "is") return to === "null" ? v == null : String(v) === to;
  if (op === "in") return cut(to.slice(1, -1)).map(bare).includes(String(v));
  if (v == null) return false;
  if (op === "eq") return String(v) === bare(to); if (op === "neq") return String(v) !== bare(to);
  if (op === "ilike") return String(v).toLowerCase().includes(bare(to).replace(/^%|%$/g, "").replace(/\\(.)/g, "$1").toLowerCase());
  const c = order(v, bare(to)); return op === "gte" ? c >= 0 : op === "gt" ? c > 0 : op === "lte" ? c <= 0 : op === "lt" ? c < 0 : false;
}
const either = (row: Any, s: string): boolean => cut(s.slice(1, -1)).some((p) => (p.startsWith("and(") ? cut(p.slice(4, -1)).every((x) => one(row, x)) : one(row, p)));
const one = (row: Any, s: string) => { const i = s.indexOf("."); return test(row[s.slice(0, i)], s.slice(i + 1)); };
function read(rows: Any[], q: URLSearchParams) {
  let l = rows; const sort = q.get("order");
  for (const [k, v] of q) { if (["select", "order", "limit", "offset", "columns"].includes(k)) continue; l = k === "or" ? l.filter((r) => either(r, v)) : l.filter((r) => test(r[k === "form->>make" ? "make" : k === "form->>type" ? "type" : k], v)); }
  if (sort) { const by = sort.split(",").map((x) => x.split(".")); l = [...l].sort((a, b) => { for (const [k, dir] of by) { if (a[k] == null || b[k] == null) { if (a[k] == b[k]) continue; return a[k] == null ? 1 : -1; } const c = order(a[k], b[k]); if (c) return dir === "desc" ? -c : c; } return 0; }); }
  return q.get("limit") ? l.slice(0, Number(q.get("limit"))) : l;
}
let now: ReturnType<typeof world> | undefined;
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
export async function answer(r: Request, roleId: string): Promise<Response> {
  now ??= world(roleId); const u = new URL(r.url), rpc = u.pathname.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1], table = u.pathname.match(/\/rest\/v1\/(\w+)$/)?.[1];
  if (rpc && now.rpc[rpc]) return json(now.rpc[rpc](await r.json().catch(() => ({}))));
  if (table && r.method === "GET" && now.tables[table]) return json(read(now.lists[table]?.() ?? now.tables[table], u.searchParams));
  if (table && r.method !== "GET") { const out = now.write(table, r.method, (await r.json().catch(() => ({}))) as Any, u.searchParams); if (out) return json(out, r.method === "POST" ? 201 : 200); }
  if (u.pathname.endsWith("/functions/v1/weather")) return json(Object.fromEntries(((await r.json()) as { days: string[] }).days.map((d) => [d, sky(d)])));
  if (u.pathname.endsWith("/functions/v1/describe") && r.method === "GET") return json({ on: false });
  return json({ message: DEMO_NO, error: DEMO_NO }, 400);
}

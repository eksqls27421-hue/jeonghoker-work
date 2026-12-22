# 정호커 업무 어플

정호커·스케줄 매장 13곳과 위펀(마케팅 대행)의 업무를 역할별로 나눠 보는 웹 어플.

- 화면: React + Vite (`src/`). 목록은 `task_summaries()` 요약만 받고, 누르면 업무 하나의 전체 내용을 받는다.
- 데이터와 권한: Supabase (`supabase/migrations/`). 누가 무엇을 보는지는 `roles` 표의 칸과 직원별 담당 회사·매장으로 정하고, 데이터베이스 규칙(RLS)이 막는다. 화면의 버튼 숨김은 편의일 뿐이다.
- 가입: 초대 코드로만 가능 (`supabase/functions/join`).

권한 규칙을 바꾸면 로컬 Postgres에서 `supabase/tests/run.sh`로 검사한다. 이미 적용된 마이그레이션은 고치지 말고 새 파일을 추가한다.

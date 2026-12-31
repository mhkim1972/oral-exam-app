# 구술평가 웹앱

학생이 인적 사항을 적고 과제물(PDF, 한글, 워드)을 제출하면 AI가 핵심 질문 3개를 만들고, 학생은 질문마다 카메라로 답변(준비 30초, 최대 3분, 재녹화 1회)을 녹화합니다. 음성은 자동으로 글로 옮겨지고, AI가 과제물(50점)과 구술 답변(50점)을 함께 평가해 점수안을 만듭니다. 최종 학점은 교수가 확정하며, 확정한 성적은 성적표에 자동으로 기재됩니다.

배포 방법은 함께 드린 「배포 안내서」를 따르세요.

## 구성
- 화면: Next.js (Vercel 배포)
- 로그인·데이터·파일 저장: Supabase
- 질문 생성·평가: Claude API
- 음성 전사: OpenAI Whisper API

## 자주 바꾸는 설정
`lib/config.ts` 한 파일에 모여 있습니다: 준비 시간, 답변 시간, 재녹화 횟수, 배점, 기본 평가 기준, 학점 환산표.

## 폴더 안내
- `supabase/schema.sql` — 데이터베이스 설정 (Supabase SQL Editor에 붙여넣기)
- `app/student` — 학생 화면
- `app/professor` — 교수 화면
- `app/api` — 서버 주소 3개 (assignments, submissions, professor)
- `lib/api` — 각 주소가 실행하는 기능 (학생용, 교수용)
- `components/Recorder.tsx` — 카메라 녹화
- `lib/ai.ts` — AI 질문·평가 프롬프트와 음성 전사
- `.env.example` — 필요한 환경변수 목록

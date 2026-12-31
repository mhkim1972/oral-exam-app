-- 구술평가 앱 데이터베이스 설정
-- Supabase 대시보드 → SQL Editor → New query 에 전체를 붙여넣고 Run 을 누르세요.

create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  instructions text not null default '',
  paper_rubric text not null,
  oral_rubric text not null,
  due_at timestamptz,
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_id uuid not null,
  student_email text not null,
  student_name text not null default '',
  student_no text not null default '',
  student_program text not null default '',
  student_phone text not null default '',
  pdf_path text not null,
  questions jsonb not null default '[]'::jsonb,
  attempts jsonb not null default '{}'::jsonb,
  status text not null default 'answering',  -- answering | evaluating | review | graded | error
  ai_eval jsonb,
  ai_error text,
  final_score numeric,
  final_grade text,
  professor_comment text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  graded_at timestamptz,
  unique (assignment_id, student_id)
);

create table if not exists answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references submissions(id) on delete cascade,
  q_index int not null,
  video_path text not null,
  audio_path text not null,
  duration_sec numeric,
  transcript text,
  created_at timestamptz not null default now(),
  unique (submission_id, q_index)
);

-- 이전 버전 설정을 이미 실행한 경우에도 인적 사항 칸이 추가되도록 합니다.
alter table submissions add column if not exists student_no text not null default '';
alter table submissions add column if not exists student_program text not null default '';
alter table submissions add column if not exists student_phone text not null default '';

-- 모든 접근은 서버(service role)를 통해서만 이뤄지도록 잠급니다.
alter table assignments enable row level security;
alter table submissions enable row level security;
alter table answers enable row level security;

-- 과제물 PDF와 답변 영상을 보관할 비공개 저장소
insert into storage.buckets (id, name, public, file_size_limit)
values ('submissions', 'submissions', false, 52428800)
on conflict (id) do nothing;

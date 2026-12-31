import { DEFAULT_ORAL_RUBRIC, DEFAULT_PAPER_RUBRIC } from "@/lib/config";
import { db, handle, HttpError, requireProfessor, requireUser } from "@/lib/server";

/** 로그인한 사람의 역할과 과제 목록 (학생에게는 열린 과제만, 내 제출 상태 포함) */
export const GET = handle(async (req) => {
  const me = await requireUser(req);
  let q = db().from("assignments").select("*").order("created_at", { ascending: false });
  if (!me.isProfessor) q = q.eq("is_open", true);
  const { data, error } = await q;
  if (error) throw error;
  if (me.isProfessor) return { role: "professor", assignments: data };

  const { data: subs } = await db()
    .from("submissions")
    .select("assignment_id, status, final_score, final_grade")
    .eq("student_id", me.id);
  return {
    role: "student",
    assignments: data.map((a) => ({ ...a, mine: subs?.find((s) => s.assignment_id === a.id) ?? null })),
  };
});

/** 과제 만들기 (교수) */
export const POST = handle(async (req) => {
  await requireProfessor(req);
  const b = await req.json();
  if (!b.title?.trim()) throw new HttpError(400, "과제명을 입력해 주세요.");
  const { data, error } = await db()
    .from("assignments")
    .insert({
      title: b.title.trim(),
      instructions: b.instructions || "",
      paper_rubric: b.paper_rubric?.trim() || DEFAULT_PAPER_RUBRIC,
      oral_rubric: b.oral_rubric?.trim() || DEFAULT_ORAL_RUBRIC,
      due_at: b.due_at || null,
    })
    .select()
    .single();
  if (error) throw error;
  return { assignment: data };
});

/** 과제 열기/닫기 (교수) */
export const PATCH = handle(async (req) => {
  await requireProfessor(req);
  const b = await req.json();
  const { error } = await db().from("assignments").update({ is_open: !!b.is_open }).eq("id", b.id);
  if (error) throw error;
  return { ok: true };
});

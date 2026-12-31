import { toGrade } from "@/lib/config";
import { runEvaluation } from "@/lib/runEval";
import { db, HttpError, requireProfessor, signedUrl } from "@/lib/server";

// 교수 화면이 쓰는 기능 모음. 주소 연결은 app/api/professor/[[...path]]/route.ts 에 있습니다.

/** 과제별 제출물 목록 (교수) */
export const listSubmissions = async (req: Request) => {
  await requireProfessor(req);
  const assignmentId = new URL(req.url).searchParams.get("assignmentId");
  const { data, error } = await db()
    .from("submissions")
    .select("id, student_name, student_no, student_program, student_email, status, ai_eval, final_score, final_grade, submitted_at, created_at")
    .eq("assignment_id", assignmentId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return {
    submissions: data.map(({ ai_eval, ...s }) => ({ ...s, ai_total: ai_eval?.total ?? null })),
  };
};

/** 제출물 상세: 과제물·영상 열람 주소, 전사, AI 평가 (교수) */
export const getSubmission = async (req: Request, id: string) => {
  await requireProfessor(req);
  const { data: sub } = await db().from("submissions").select("*, assignments(title)").eq("id", id).single();
  if (!sub) throw new HttpError(404, "제출물을 찾지 못했습니다.");
  const { data: answers } = await db().from("answers").select("*").eq("submission_id", id).order("q_index");
  // PDF는 브라우저에서 열고, 한글·워드는 내려받습니다.
  const ext = String(sub.pdf_path).split(".").pop();
  const name = `${String(sub.student_name || "과제물").replace(/[\\/:*?"<>|]/g, "")}_과제물.${ext}`;
  return {
    submission: { ...sub, paper_ext: ext, pdf_url: await signedUrl(sub.pdf_path, 3600, ext === "pdf" ? undefined : name) },
    answers: await Promise.all(
      (answers || []).map(async (a) => ({ ...a, video_url: await signedUrl(a.video_path) }))
    ),
  };
};

/** 교수 확정: 최종 점수·코멘트 저장 */
export const saveGrade = async (req: Request, id: string) => {
  await requireProfessor(req);
  const { final_score, professor_comment, confirm } = await req.json();
  const score = Math.max(0, Math.min(100, Number(final_score)));
  if (Number.isNaN(score)) throw new HttpError(400, "점수를 숫자로 입력해 주세요.");
  const patch: Record<string, unknown> = {
    final_score: score,
    final_grade: toGrade(score),
    professor_comment: professor_comment || "",
  };
  if (confirm) {
    patch.status = "graded";
    patch.graded_at = new Date().toISOString();
  }
  const { error } = await db().from("submissions").update(patch).eq("id", id);
  if (error) throw error;
  return { ok: true, final_grade: patch.final_grade };
};

/** AI 평가 다시 실행 (교수) */
export const reEvaluate = async (req: Request, id: string) => {
  await requireProfessor(req);
  const evaluation = await runEvaluation(id);
  return { evaluation };
};

/** 성적표: 교수가 확정한 성적만 모읍니다. */
export const getGradebook = async (req: Request) => {
  await requireProfessor(req);
  const { data: assignments, error: e1 } = await db()
    .from("assignments")
    .select("id, title")
    .order("created_at", { ascending: true });
  if (e1) throw e1;
  const { data: grades, error: e2 } = await db()
    .from("submissions")
    .select("assignment_id, student_id, student_name, student_no, student_program, student_email, final_score, final_grade, graded_at")
    .eq("status", "graded")
    .order("created_at", { ascending: true });
  if (e2) throw e2;
  return { assignments, grades };
};

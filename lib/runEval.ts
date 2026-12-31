import { evaluate } from "./ai";
import { readPaper } from "./paper";
import { db, downloadBuffer } from "./server";

/** 제출물 하나를 AI로 평가하고 결과를 저장 */
export async function runEvaluation(submissionId: string) {
  const { data: sub, error } = await db()
    .from("submissions")
    .select("*, assignments(*)")
    .eq("id", submissionId)
    .single();
  if (error || !sub) throw new Error("제출물을 찾지 못했습니다.");

  const { data: answers } = await db()
    .from("answers")
    .select("q_index, transcript")
    .eq("submission_id", submissionId);

  await db().from("submissions").update({ status: "evaluating", ai_error: null }).eq("id", submissionId);

  try {
    const paper = await readPaper(await downloadBuffer(sub.pdf_path));
    const transcripts = [0, 1, 2].map((i) => answers?.find((a) => a.q_index === i)?.transcript ?? null);
    const ev = await evaluate({
      paper,
      title: sub.assignments.title,
      instructions: sub.assignments.instructions,
      paperRubric: sub.assignments.paper_rubric,
      oralRubric: sub.assignments.oral_rubric,
      questions: sub.questions,
      transcripts,
    });
    await db()
      .from("submissions")
      .update({ ai_eval: ev, status: sub.status === "graded" ? "graded" : "review" })
      .eq("id", submissionId);
    return ev;
  } catch (e: any) {
    await db()
      .from("submissions")
      .update({ status: sub.status === "graded" ? "graded" : "error", ai_error: String(e?.message || e) })
      .eq("id", submissionId);
    throw e;
  }
}

import { generateQuestions, transcribe } from "@/lib/ai";
import { BUCKET, MAX_RECORDINGS, PAPER_EXTS } from "@/lib/config";
import { PaperError, readPaper, type Paper } from "@/lib/paper";
import { runEvaluation } from "@/lib/runEval";
import { db, downloadBuffer, HttpError, requireUser } from "@/lib/server";

// 학생 화면이 쓰는 기능 모음. 주소 연결은 app/api/submissions/[[...path]]/route.ts 에 있습니다.

/** 내 제출물 조회 (?assignmentId=) */
export const getMySubmission = async (req: Request) => {
  const me = await requireUser(req);
  const assignmentId = new URL(req.url).searchParams.get("assignmentId");
  const { data: sub } = await db()
    .from("submissions")
    .select("id, assignment_id, questions, attempts, status, final_score, final_grade, professor_comment, ai_eval, submitted_at")
    .eq("assignment_id", assignmentId)
    .eq("student_id", me.id)
    .maybeSingle();
  if (!sub) return { submission: null, answered: [] };
  const { data: answers } = await db().from("answers").select("q_index").eq("submission_id", sub.id);
  const graded = sub.status === "graded";
  return {
    submission: {
      ...sub,
      // 교수 확정 전에는 AI 점수안을 학생에게 보여주지 않습니다.
      ai_eval: graded ? sub.ai_eval : null,
      questions: (sub.questions || []).map((q: any) => ({ q: q.q })),
    },
    answered: (answers || []).map((a) => a.q_index),
  };
};

/** 과제물 제출 → 질문 3개 생성 (실패 시 같은 요청으로 재시도 가능) */
export const createSubmission = async (req: Request) => {
  const me = await requireUser(req);
  const { assignmentId, pdfPath, studentName, studentNo, studentProgram, studentPhone } = await req.json();

  const { data: assignment } = await db().from("assignments").select("*").eq("id", assignmentId).single();
  if (!assignment || !assignment.is_open) throw new HttpError(400, "제출할 수 없는 과제입니다.");

  let { data: sub } = await db()
    .from("submissions")
    .select("*")
    .eq("assignment_id", assignmentId)
    .eq("student_id", me.id)
    .maybeSingle();

  if (sub && sub.questions?.length === 3) {
    throw new HttpError(400, "이미 제출한 과제입니다. 질문 답변을 이어서 진행해 주세요.");
  }

  let paper: Paper | null = null;
  if (!sub) {
    if (!pdfPath?.startsWith(`${assignmentId}/${me.id}/`)) throw new HttpError(400, "과제물을 먼저 올려 주세요.");
    const text = (v: unknown) => String(v ?? "").trim().slice(0, 100);
    if (!text(studentName) || !text(studentNo) || !text(studentProgram)) {
      throw new HttpError(400, "이름, 학번, 과정을 모두 입력해 주세요.");
    }
    paper = await read(pdfPath); // 읽을 수 없는 파일이면 제출로 기록하지 않습니다.
    const { data, error } = await db()
      .from("submissions")
      .insert({
        assignment_id: assignmentId,
        student_id: me.id,
        student_email: me.email,
        student_name: text(studentName),
        student_no: text(studentNo),
        student_program: text(studentProgram),
        student_phone: text(studentPhone),
        pdf_path: pdfPath,
      })
      .select()
      .single();
    if (error) throw error;
    sub = data;
  }

  paper ??= await read(sub.pdf_path);
  const questions = await generateQuestions(paper, assignment);
  await db().from("submissions").update({ questions }).eq("id", sub.id);
  return { submissionId: sub.id, questions: questions.map((q) => ({ q: q.q })) };
};

async function read(path: string): Promise<Paper> {
  try {
    return await readPaper(await downloadBuffer(path));
  } catch (e) {
    if (e instanceof PaperError) throw new HttpError(400, e.message);
    throw e;
  }
}

/**
 * 브라우저가 저장소에 직접 올릴 수 있는 1회용 업로드 주소 발급.
 * (영상이 커서 서버를 거치지 않고 바로 저장소로 보냅니다.)
 */
export const createUploadUrl = async (req: Request) => {
  const me = await requireUser(req);
  const { assignmentId, kind, qIndex, ext } = await req.json();
  if (!assignmentId) throw new HttpError(400, "과제가 지정되지 않았습니다.");
  if (!["pdf", "video", "audio"].includes(kind)) throw new HttpError(400, "잘못된 파일 종류입니다.");
  if (kind === "pdf" && !PAPER_EXTS.includes(ext)) throw new HttpError(400, "PDF, 한글, 워드 파일만 제출할 수 있습니다.");
  const safeExt = kind === "pdf" ? ext : ext === "mp4" ? "mp4" : "webm";
  const name = kind === "pdf" ? `paper-${Date.now()}` : `q${Number(qIndex) + 1}-${kind}-${Date.now()}`;
  const path = `${assignmentId}/${me.id}/${name}.${safeExt}`;
  const { data, error } = await db().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error("업로드 주소를 만들지 못했습니다: " + error?.message);
  return { path: data.path, token: data.token };
};

/** 녹화 시작 직전에 호출: 녹화 횟수를 서버에 기록(새로고침으로 재녹화 횟수를 늘릴 수 없게) */
export const recordAttempt = async (req: Request, id: string) => {
  const me = await requireUser(req);
  const { qIndex, resume } = await req.json();

  const { data: sub } = await db().from("submissions").select("*").eq("id", id).single();
  if (!sub || sub.student_id !== me.id) throw new HttpError(404, "제출물을 찾지 못했습니다.");
  if (sub.status !== "answering") throw new HttpError(400, "이미 답변 제출을 마쳤습니다.");

  const { data: done } = await db()
    .from("answers")
    .select("id")
    .eq("submission_id", id)
    .eq("q_index", qIndex)
    .maybeSingle();
  if (done) throw new HttpError(400, "이 질문은 이미 답변을 제출했습니다.");

  const attempts = { ...(sub.attempts || {}) };
  const used = Number(attempts[qIndex] || 0);
  // 녹화 중 창이 닫혀 제출하지 못한 경우에 한해 1회 더 허용(교수 화면에 횟수 표시)
  const limit = resume ? MAX_RECORDINGS + 1 : MAX_RECORDINGS;
  if (used >= limit) throw new HttpError(400, "녹화 가능 횟수를 모두 사용했습니다.");
  attempts[qIndex] = used + 1;
  await db().from("submissions").update({ attempts }).eq("id", id);
  return { used: used + 1, remaining: Math.max(0, MAX_RECORDINGS - used - 1) };
};

/** 질문 하나의 답변 영상 등록 + 음성 전사 */
export const saveAnswer = async (req: Request, id: string) => {
  const me = await requireUser(req);
  const { qIndex, videoPath, audioPath, durationSec } = await req.json();

  const { data: sub } = await db().from("submissions").select("*").eq("id", id).single();
  if (!sub || sub.student_id !== me.id) throw new HttpError(404, "제출물을 찾지 못했습니다.");
  if (sub.status !== "answering") throw new HttpError(400, "이미 답변 제출을 마쳤습니다.");
  if (![0, 1, 2].includes(qIndex)) throw new HttpError(400, "잘못된 질문 번호입니다.");
  const prefix = `${sub.assignment_id}/${me.id}/`;
  if (!videoPath?.startsWith(prefix) || !audioPath?.startsWith(prefix)) throw new HttpError(400, "잘못된 파일 경로입니다.");

  let transcript: string | null = null;
  try {
    const audio = await downloadBuffer(audioPath);
    transcript = await transcribe(audio, audioPath.split("/").pop()!);
  } catch (e) {
    console.error("전사 실패", e); // 전사가 실패해도 영상은 저장하고, 교수 화면에서 확인하도록 둡니다.
  }

  const { error } = await db().from("answers").insert({
    submission_id: id,
    q_index: qIndex,
    video_path: videoPath,
    audio_path: audioPath,
    duration_sec: durationSec,
    transcript,
  });
  if (error) throw new HttpError(400, "이 질문은 이미 답변을 제출했습니다.");
  return { ok: true };
};

/** 세 답변을 모두 마친 뒤 최종 제출 → AI 평가 */
export const finalize = async (req: Request, id: string) => {
  const me = await requireUser(req);
  const { data: sub } = await db().from("submissions").select("*").eq("id", id).single();
  if (!sub || sub.student_id !== me.id) throw new HttpError(404, "제출물을 찾지 못했습니다.");
  if (sub.status !== "answering") return { ok: true };

  const { count } = await db()
    .from("answers")
    .select("id", { count: "exact", head: true })
    .eq("submission_id", id);
  if ((count || 0) < 3) throw new HttpError(400, "세 질문에 모두 답한 뒤 제출해 주세요.");

  await db().from("submissions").update({ status: "evaluating", submitted_at: new Date().toISOString() }).eq("id", id);
  try {
    await runEvaluation(id);
  } catch {
    // 평가가 실패해도 학생 제출은 완료된 것으로 둡니다. 교수 화면에서 '다시 평가'로 재시도합니다.
  }
  return { ok: true };
};

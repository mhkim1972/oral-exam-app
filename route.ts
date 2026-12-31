import * as student from "@/lib/api/student";
import { handle, HttpError } from "@/lib/server";

export const maxDuration = 60;

/** GET /api/submissions — 내 제출물 조회 */
export const GET = handle(async (req, ctx) => {
  const { path = [] } = await ctx.params;
  if (path.length === 0) return student.getMySubmission(req);
  throw new HttpError(404, "없는 주소입니다.");
});

/**
 * POST /api/submissions               과제물 제출, 질문 생성
 * POST /api/submissions/upload-url    업로드 주소 발급
 * POST /api/submissions/:id/attempt   녹화 횟수 기록
 * POST /api/submissions/:id/answers   답변 영상 등록, 전사
 * POST /api/submissions/:id/finalize  최종 제출, AI 평가
 */
export const POST = handle(async (req, ctx) => {
  const { path = [] } = await ctx.params;
  const [id, action] = path;
  if (path.length === 0) return student.createSubmission(req);
  if (path.length === 1 && id === "upload-url") return student.createUploadUrl(req);
  if (path.length === 2) {
    if (action === "attempt") return student.recordAttempt(req, id);
    if (action === "answers") return student.saveAnswer(req, id);
    if (action === "finalize") return student.finalize(req, id);
  }
  throw new HttpError(404, "없는 주소입니다.");
});

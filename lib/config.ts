// 교수님이 손쉽게 바꿀 수 있는 설정을 한곳에 모았습니다.

export const BUCKET = "submissions";

/** 제출할 수 있는 과제물 형식 */
export const PAPER_EXTS = ["pdf", "hwp", "hwpx", "docx"];

/** 질문마다 답변 녹화 규칙 */
export const PREP_SECONDS = 30; // 질문을 본 뒤 녹화 시작까지 준비 시간
export const MAX_ANSWER_SECONDS = 180; // 답변 최대 길이(3분)
export const MAX_RECORDINGS = 2; // 첫 녹화 + 재녹화 1회

/** 학점 비중: 과제물 50 + 구술 50 = 100 */
export const PAPER_MAX = 50;
export const ORAL_MAX = 50;

export const DEFAULT_PAPER_RUBRIC = `주제 이해와 내용의 깊이 (20점)
논리 구조와 전개 (15점)
자료 활용과 학술적 엄밀성 (15점)`;

export const DEFAULT_ORAL_RUBRIC = `내용 이해도: 과제의 핵심 개념을 정확히 설명하는가 (20점)
논리적 전개: 근거를 들어 일관되게 말하는가 (15점)
삶과 사역 적용: 발견한 내용을 자신의 삶이나 사역에서 어떻게 실천할지 구체적으로 설명하는가 (15점)`;

/** 100점 → 학점 환산표 (학교 기준에 맞게 수정하세요) */
export const GRADE_SCALE: { min: number; grade: string }[] = [
  { min: 95, grade: "A+" },
  { min: 90, grade: "A0" },
  { min: 85, grade: "B+" },
  { min: 80, grade: "B0" },
  { min: 75, grade: "C+" },
  { min: 70, grade: "C0" },
  { min: 65, grade: "D+" },
  { min: 60, grade: "D0" },
  { min: 0, grade: "F" },
];

export function toGrade(score: number): string {
  return GRADE_SCALE.find((g) => score >= g.min)?.grade ?? "F";
}

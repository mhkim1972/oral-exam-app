export type Grade = {
  assignment_id: string;
  student_id: string;
  student_name: string;
  student_no: string;
  student_program: string;
  student_email: string;
  final_score: number;
  final_grade: string;
};
export type Row = Grade & { byAssignment: Record<string, Grade> };

/** 학생별로 한 줄씩 묶습니다. 인적 사항은 가장 최근 제출물 기준입니다. */
export function toRows(grades: Grade[]): Row[] {
  const map = new Map<string, Row>();
  for (const g of grades) {
    const prev = map.get(g.student_id);
    map.set(g.student_id, { ...g, byAssignment: { ...prev?.byAssignment, [g.assignment_id]: g } });
  }
  return [...map.values()].sort((a, b) => a.student_name.localeCompare(b.student_name, "ko"));
}

/** 엑셀에서 한글이 깨지지 않는 CSV. 학생이 입력한 값이 수식으로 실행되지 않게 막습니다. */
export function toCsv(assignments: { id: string; title: string }[], rows: Row[]): string {
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = ["이름", ...assignments.map((a) => (assignments.length > 1 ? `${a.title} 점수` : "점수"))];
  const body = rows.map((r) => [
    r.student_name,
    ...assignments.map((a) => r.byAssignment[a.id]?.final_score),
  ]);
  return "\uFEFF" + [head, ...body].map((line) => line.map(cell).join(",")).join("\r\n");
}

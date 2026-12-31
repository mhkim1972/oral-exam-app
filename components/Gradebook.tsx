"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { toCsv, toRows, type Row } from "@/lib/gradebook";

export default function Gradebook({ onBack }: { onBack: () => void }) {
  const [assignments, setAssignments] = useState<{ id: string; title: string }[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/professor/gradebook")
      .then((r: any) => {
        setAssignments(r.assignments);
        setRows(toRows(r.grades));
      })
      .catch((e) => setError(e.message));
  }, []);

  function download() {
    const url = URL.createObjectURL(new Blob([toCsv(assignments, rows || [])], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "성적표.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <button className="ghost" onClick={onBack}>
        ← 교수 화면
      </button>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>성적표</h1>
        <button onClick={download} disabled={!rows?.length}>
          엑셀용 파일 내려받기
        </button>
      </div>
      <p className="muted">학점을 확정한 과제만 자동으로 기재됩니다.</p>
      {error && <p className="error">{error}</p>}
      {!rows && !error && <p className="muted">불러오는 중…</p>}
      {rows && (
        <div className="card" style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>이름</th>
                {assignments.map((a) => (
                  <th key={a.id}>{a.title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.student_id}>
                  <td>
                    <b>{r.student_name}</b>
                  </td>
                  {assignments.map((a) => {
                    const g = r.byAssignment[a.id];
                    return <td key={a.id}>{g ? g.final_score : "—"}</td>;
                  })}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={1 + assignments.length} className="muted">
                    아직 확정한 성적이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

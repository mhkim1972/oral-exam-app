"use client";
import { useEffect, useState } from "react";
import { api, supabase } from "@/lib/client";
import Gradebook from "@/components/Gradebook";
import { DEFAULT_ORAL_RUBRIC, DEFAULT_PAPER_RUBRIC, ORAL_MAX, PAPER_MAX, toGrade } from "@/lib/config";

const STATUS: Record<string, [string, string]> = {
  answering: ["답변 중", "warn"],
  evaluating: ["AI 평가 중", ""],
  review: ["검토 대기", "warn"],
  error: ["AI 평가 실패", "err"],
  graded: ["확정", "ok"],
};

export default function ProfessorPage() {
  const [assignments, setAssignments] = useState<any[] | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [subs, setSubs] = useState<any[]>([]);
  const [openSub, setOpenSub] = useState<string>("");
  const [showNew, setShowNew] = useState(false);
  const [showBook, setShowBook] = useState(false);
  const [error, setError] = useState("");

  async function loadAssignments(selectId?: string) {
    try {
      const r = await api("/api/assignments");
      setAssignments(r.assignments);
      const id = selectId || selected || r.assignments[0]?.id || "";
      setSelected(id);
    } catch (e: any) {
      if (/로그인/.test(e.message)) location.replace("/");
      setError(e.message);
    }
  }
  async function loadSubs() {
    if (!selected) return setSubs([]);
    const r = await api(`/api/professor/submissions?assignmentId=${selected}`);
    setSubs(r.submissions);
  }
  useEffect(() => {
    loadAssignments();
  }, []);
  useEffect(() => {
    loadSubs().catch((e) => setError(e.message));
  }, [selected]);

  const current = assignments?.find((a) => a.id === selected);

  if (showBook) return <Gradebook onBack={() => setShowBook(false)} />;

  if (openSub) {
    return (
      <SubmissionDetail
        id={openSub}
        onBack={() => {
          setOpenSub("");
          loadSubs();
        }}
      />
    );
  }

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>교수 화면</h1>
        <span className="row">
          <button className="ghost" onClick={() => setShowBook(true)}>
            성적표
          </button>
          <button onClick={() => setShowNew(!showNew)}>{showNew ? "닫기" : "+ 새 과제"}</button>
          <button className="ghost" onClick={() => supabase().auth.signOut().then(() => location.replace("/"))}>
            로그아웃
          </button>
        </span>
      </div>
      {error && <p className="error">{error}</p>}
      {showNew && (
        <NewAssignment
          onCreated={(id) => {
            setShowNew(false);
            loadAssignments(id);
          }}
        />
      )}
      {assignments?.length === 0 && !showNew && <p className="muted">아직 과제가 없습니다. ‘새 과제’를 눌러 만드세요.</p>}
      {!!assignments?.length && (
        <>
          <div className="row" style={{ marginTop: 8 }}>
            {assignments.map((a) => (
              <button key={a.id} className={a.id === selected ? "" : "ghost"} onClick={() => setSelected(a.id)}>
                {a.title}
              </button>
            ))}
          </div>
          {current && (
            <div className="card">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h2 style={{ margin: 0 }}>{current.title}</h2>
                <span className="row">
                  <span className={`pill ${current.is_open ? "ok" : ""}`}>{current.is_open ? "제출 받는 중" : "닫힘"}</span>
                  <button
                    className="ghost"
                    onClick={async () => {
                      await api("/api/assignments", { method: "PATCH", json: { id: current.id, is_open: !current.is_open } });
                      loadAssignments(current.id);
                    }}
                  >
                    {current.is_open ? "제출 닫기" : "제출 열기"}
                  </button>
                </span>
              </div>
              <p className="muted">
                제출 {subs.length}건 · 검토 대기 {subs.filter((s) => s.status === "review" || s.status === "error").length}건 · 확정{" "}
                {subs.filter((s) => s.status === "graded").length}건
              </p>
              <table>
                <thead>
                  <tr>
                    <th>학생</th>
                    <th>상태</th>
                    <th>AI 점수안</th>
                    <th>최종</th>
                  </tr>
                </thead>
                <tbody>
                  {subs.map((s) => (
                    <tr key={s.id} className="click" onClick={() => setOpenSub(s.id)}>
                      <td>
                        <b>{s.student_name || "(이름 없음)"}</b>
                        <div className="muted">{[s.student_no, s.student_program].filter(Boolean).join(" · ") || s.student_email}</div>
                      </td>
                      <td>
                        <span className={`pill ${STATUS[s.status]?.[1] || ""}`}>{STATUS[s.status]?.[0] || s.status}</span>
                      </td>
                      <td>{s.ai_total != null ? `${s.ai_total}점 (${toGrade(s.ai_total)})` : "—"}</td>
                      <td>{s.final_score != null ? `${s.final_score}점 (${s.final_grade})` : "—"}</td>
                    </tr>
                  ))}
                  {subs.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted">
                        아직 제출한 학생이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}

function NewAssignment({ onCreated }: { onCreated: (id: string) => void }) {
  const [f, setF] = useState({
    title: "",
    instructions: "",
    due_at: "",
    paper_rubric: DEFAULT_PAPER_RUBRIC,
    oral_rubric: DEFAULT_ORAL_RUBRIC,
  });
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const r = await api("/api/assignments", {
        method: "POST",
        json: { ...f, due_at: f.due_at ? new Date(f.due_at).toISOString() : null },
      });
      onCreated(r.assignment.id);
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h2 style={{ marginTop: 0 }}>새 과제</h2>
      <label htmlFor="t">과제명</label>
      <input id="t" type="text" value={f.title} onChange={set("title")} required />
      <label htmlFor="i">과제 안내 (학생에게 보이고, AI 질문 생성에도 쓰입니다)</label>
      <textarea id="i" value={f.instructions} onChange={set("instructions")} />
      <label htmlFor="d">마감 (선택)</label>
      <input id="d" type="datetime-local" value={f.due_at} onChange={set("due_at")} />
      <div className="grid2">
        <div>
          <label htmlFor="pr">과제물 평가 기준 ({PAPER_MAX}점)</label>
          <textarea id="pr" value={f.paper_rubric} onChange={set("paper_rubric")} style={{ minHeight: 130 }} />
        </div>
        <div>
          <label htmlFor="or">구술 평가 기준 ({ORAL_MAX}점)</label>
          <textarea id="or" value={f.oral_rubric} onChange={set("oral_rubric")} style={{ minHeight: 130 }} />
        </div>
      </div>
      <p className="muted">각 기준 끝에 배점을 적어 두면 AI가 그 배점 안에서 점수를 매깁니다.</p>
      <button type="submit">과제 만들기</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function CriteriaBlock({ title, block, max }: { title: string; block: any; max: number }) {
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        <b>
          {block.score} / {max}
        </b>
      </div>
      {block.criteria.map((c: any, i: number) => (
        <div key={i} style={{ marginTop: 12 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>{c.name}</span>
            <span>
              {c.score} / {c.max}
            </span>
          </div>
          <div className="bar">
            <i style={{ width: `${c.max ? (c.score / c.max) * 100 : 0}%` }} />
          </div>
          <p className="muted">{c.comment}</p>
        </div>
      ))}
      {block.summary && <p style={{ marginTop: 10 }}>{block.summary}</p>}
    </div>
  );
}

function SubmissionDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<any>(null);
  const [score, setScore] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const r = await api(`/api/professor/submissions/${id}`);
    setD(r);
    const s = r.submission;
    setScore(String(s.final_score ?? s.ai_eval?.total ?? ""));
    setComment(s.professor_comment ?? "");
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [id]);

  async function reEvaluate() {
    setBusy("AI가 다시 평가하는 중… (최대 1분)");
    setError("");
    try {
      await api(`/api/professor/submissions/${id}/evaluate`, { method: "POST" });
      await load();
    } catch (e: any) {
      setError(e.message);
    }
    setBusy("");
  }

  async function save(confirm: boolean) {
    setError("");
    setMsg("");
    try {
      const r = await api(`/api/professor/submissions/${id}`, {
        method: "PATCH",
        json: { final_score: score, professor_comment: comment, confirm },
      });
      setMsg(confirm ? `학점을 확정했습니다 (${r.final_grade}). 성적표에 기재되고 학생 화면에 공개됩니다.` : "임시 저장했습니다.");
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (!d) return <p className="muted">{error || "불러오는 중…"}</p>;
  const s = d.submission;
  const ev = s.ai_eval;
  const num = Number(score);

  return (
    <>
      <button className="ghost" onClick={onBack}>
        ← 제출 목록
      </button>
      <h1>
        {s.student_name || "(이름 없음)"} <span className="muted">{s.student_email}</span>
      </h1>
      <div className="row">
        <span className={`pill ${STATUS[s.status]?.[1] || ""}`}>{STATUS[s.status]?.[0]}</span>
        <span className="muted">{s.assignments?.title}</span>
        <span className="muted">
          {[s.student_no, s.student_program, s.student_phone].filter(Boolean).join(" · ")}
        </span>
        {s.pdf_url && (
          <a className="btn ghost" href={s.pdf_url} target="_blank" rel="noreferrer">
            {s.paper_ext === "pdf" ? "과제물 열기" : "과제물 내려받기"} ({s.paper_ext})
          </a>
        )}
      </div>

      <h2>구술 질문과 답변</h2>
      {s.questions.map((q: any, i: number) => {
        const a = d.answers.find((x: any) => x.q_index === i);
        const tries = Number(s.attempts?.[i] || 0);
        return (
          <div className="card" key={i}>
            <p className="question">
              {i + 1}. {q.q}
            </p>
            <p className="muted">출제 의도: {q.focus}</p>
            {a ? (
              <div className="grid2" style={{ marginTop: 10 }}>
                <video className="video" src={a.video_url} controls playsInline preload="metadata" />
                <div>
                  <div className="row muted">
                    <span>길이 {Math.round(a.duration_sec || 0)}초</span>
                    <span>· 녹화 {tries}회</span>
                    {tries > 2 && <span className="pill warn">재접속 후 추가 녹화</span>}
                  </div>
                  <div className="transcript">{a.transcript || "(전사 없음 — 영상을 직접 확인해 주세요)"}</div>
                  {ev?.oral?.per_question?.find((p: any) => Number(p.index) === i + 1)?.comment && (
                    <p style={{ marginTop: 8 }}>
                      <b>AI:</b> {ev.oral.per_question.find((p: any) => Number(p.index) === i + 1).comment}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="muted">아직 답변하지 않았습니다.</p>
            )}
          </div>
        );
      })}

      <h2>AI 평가안</h2>
      {s.status === "error" && <p className="error">AI 평가 실패: {s.ai_error}</p>}
      {ev ? (
        <>
          {ev.flags?.length > 0 && (
            <div className="card" style={{ borderColor: "#f3c98b" }}>
              <h3 style={{ marginTop: 0 }}>확인이 필요한 점</h3>
              <ul>{ev.flags.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul>
            </div>
          )}
          <div className="grid2">
            <CriteriaBlock title="과제물" block={ev.paper} max={PAPER_MAX} />
            <CriteriaBlock title="구술 답변" block={ev.oral} max={ORAL_MAX} />
          </div>
          <div className="grid2">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>강점</h3>
              <ul>{ev.strengths.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>보완할 점</h3>
              <ul>{ev.improvements.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
            </div>
          </div>
        </>
      ) : (
        <p className="muted">{s.status === "answering" ? "학생이 아직 최종 제출하지 않았습니다." : "AI 평가 결과가 없습니다."}</p>
      )}
      {s.status !== "answering" && (
        <button className="ghost" onClick={reEvaluate} disabled={!!busy}>
          AI 평가 다시 실행
        </button>
      )}
      {busy && <p className="muted">{busy}</p>}

      {s.status !== "answering" && (
        <div className="card" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>교수 확정</h2>
          <div className="row" style={{ gap: 24, alignItems: "flex-end" }}>
            <div style={{ width: 160 }}>
              <label htmlFor="score">최종 점수 (100점)</label>
              <input id="score" type="number" min={0} max={100} step={0.5} value={score} onChange={(e) => setScore(e.target.value)} />
            </div>
            <div>
              <div className="muted">학점</div>
              <div className="score-big">{score !== "" && !Number.isNaN(num) ? toGrade(num) : "—"}</div>
            </div>
            {ev && <div className="muted">AI 점수안: {ev.total}점</div>}
          </div>
          <label htmlFor="cm">학생에게 보낼 코멘트</label>
          <textarea id="cm" value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="row" style={{ marginTop: 12 }}>
            {s.status !== "graded" && (
              <button className="ghost" onClick={() => save(false)}>
                임시 저장
              </button>
            )}
            <button onClick={() => save(true)}>{s.status === "graded" ? "수정해서 다시 확정" : "학점 확정"}</button>
          </div>
          {msg && <p style={{ color: "var(--ok)", fontWeight: 600 }}>{msg}</p>}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </>
  );
}

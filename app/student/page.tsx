"use client";
import { useEffect, useState } from "react";
import Recorder from "@/components/Recorder";
import { PAPER_EXTS } from "@/lib/config";
import { api, supabase, uploadFile } from "@/lib/client";

type Assignment = {
  id: string;
  title: string;
  instructions: string;
  due_at: string | null;
  mine: { status: string; final_score: number | null; final_grade: string | null } | null;
};

const STATUS: Record<string, [string, string]> = {
  answering: ["답변 진행 중", "warn"],
  evaluating: ["제출 완료 · 평가 중", ""],
  review: ["제출 완료 · 교수 검토 중", ""],
  error: ["제출 완료 · 교수 검토 중", ""],
  graded: ["학점 확정", "ok"],
};

export default function StudentPage() {
  const [list, setList] = useState<Assignment[] | null>(null);
  const [current, setCurrent] = useState<Assignment | null>(null);
  const [error, setError] = useState("");

  async function load() {
    try {
      const r = await api<{ assignments: Assignment[] }>("/api/assignments");
      setList(r.assignments);
    } catch (e: any) {
      if (/로그인/.test(e.message)) location.replace("/");
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);

  if (current) {
    return (
      <AssignmentFlow
        a={current}
        onBack={() => {
          setCurrent(null);
          load();
        }}
      />
    );
  }

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>내 과제</h1>
        <button className="ghost" onClick={() => supabase().auth.signOut().then(() => location.replace("/"))}>
          로그아웃
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {!list && !error && <p className="muted">불러오는 중…</p>}
      {list?.length === 0 && <p className="muted">현재 제출할 과제가 없습니다.</p>}
      {list?.map((a) => {
        const st = a.mine ? STATUS[a.mine.status] : null;
        return (
          <div className="card" key={a.id}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h3 style={{ margin: 0 }}>{a.title}</h3>
              {st ? <span className={`pill ${st[1]}`}>{st[0]}</span> : <span className="pill">미제출</span>}
            </div>
            {a.due_at && <p className="muted">마감: {new Date(a.due_at).toLocaleString("ko-KR")}</p>}
            {a.instructions && <p style={{ whiteSpace: "pre-wrap" }}>{a.instructions}</p>}
            <div style={{ marginTop: 10 }}>
              <button onClick={() => setCurrent(a)}>
                {!a.mine ? "과제 제출하기" : a.mine.status === "answering" ? "답변 이어하기" : "결과 보기"}
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}

function AssignmentFlow({ a, onBack }: { a: Assignment; onBack: () => void }) {
  const [sub, setSub] = useState<any>(null);
  const [answered, setAnswered] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");

  async function refresh() {
    const r = await api(`/api/submissions?assignmentId=${a.id}`);
    setSub(r.submission);
    setAnswered(r.answered);
    setLoading(false);
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, []);

  const step = !sub || !sub.questions?.length ? (sub || info ? 2 : 1) : sub.status === "answering" ? 3 : 4;

  return (
    <>
      <button className="ghost" onClick={onBack}>
        ← 과제 목록
      </button>
      <h1>{a.title}</h1>
      <div className="steps">
        {["1. 인적 사항", "2. 과제물 제출", "3. 질문 답변 녹화", "4. 결과"].map((s, i) => (
          <span key={s} className={i + 1 === step ? "on" : i + 1 < step ? "done" : ""}>
            {s}
          </span>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {loading ? (
        <p className="muted">불러오는 중…</p>
      ) : step === 1 ? (
        <InfoStep onNext={setInfo} />
      ) : step === 2 ? (
        <UploadStep assignmentId={a.id} hasSub={!!sub} info={info} onEditInfo={() => setInfo(null)} onDone={refresh} />
      ) : step === 3 ? (
        <AnswerStep sub={sub} assignmentId={a.id} answered={answered} onChange={refresh} />
      ) : (
        <ResultStep sub={sub} />
      )}
    </>
  );
}

type Info = { studentName: string; studentNo: string; studentProgram: string; studentPhone: string };

function InfoStep({ onNext }: { onNext: (i: Info) => void }) {
  const [f, setF] = useState<Info>({ studentName: "", studentNo: "", studentProgram: "", studentPhone: "" });
  const field = (k: keyof Info, label: string, placeholder: string, required = true) => (
    <>
      <label htmlFor={k}>{label}</label>
      <input
        id={k}
        type="text"
        value={f[k]}
        maxLength={100}
        required={required}
        placeholder={placeholder}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      />
    </>
  );
  const ready = f.studentName.trim() && f.studentNo.trim() && f.studentProgram.trim();
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onNext(f);
      }}
    >
      <h2 style={{ marginTop: 0 }}>인적 사항</h2>
      <p className="muted">이름은 성적표에 그대로 기재되니 정확히 입력해 주세요.</p>
      {field("studentName", "이름", "홍길동")}
      {field("studentNo", "학번", "2027001")}
      {field("studentProgram", "과정·학기", "박사과정 3학기")}
      {field("studentPhone", "연락처 (선택)", "010-0000-0000", false)}
      <div style={{ marginTop: 14 }}>
        <button type="submit" disabled={!ready}>
          다음: 과제물 제출
        </button>
      </div>
    </form>
  );
}

function UploadStep(props: {
  assignmentId: string;
  hasSub: boolean;
  info: Info | null;
  onEditInfo: () => void;
  onDone: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    try {
      let pdfPath = "";
      if (!props.hasSub) {
        if (!file) return setError("과제물 파일을 선택해 주세요.");
        const ext = file.name.split(".").pop()?.toLowerCase() || "";
        if (ext === "doc") return setError("예전 워드 형식(.doc)입니다. .docx나 PDF로 저장한 뒤 올려 주세요.");
        if (!PAPER_EXTS.includes(ext)) return setError("PDF, 한글(.hwp, .hwpx), 워드(.docx) 파일만 제출할 수 있습니다.");
        if (file.size > 30 * 1024 * 1024) return setError("30MB 이하의 파일만 제출할 수 있습니다.");
        setBusy("과제물을 올리는 중…");
        pdfPath = await uploadFile(file, { assignmentId: props.assignmentId, kind: "pdf", ext });
      }
      setBusy("AI가 과제물을 읽고 질문을 만들고 있습니다… (30초~1분)");
      await api("/api/submissions", {
        method: "POST",
        json: { assignmentId: props.assignmentId, pdfPath, ...props.info },
      });
      props.onDone();
    } catch (e: any) {
      setError(e.message);
      setBusy("");
    }
  }

  return (
    <div className="card">
      {props.hasSub ? (
        <p>과제물은 제출되었지만 질문 생성이 끝나지 않았습니다. 아래 버튼으로 다시 시도해 주세요.</p>
      ) : (
        <>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>
              <b>{props.info?.studentName}</b>{" "}
              <span className="muted">
                {props.info?.studentNo} · {props.info?.studentProgram}
              </span>
            </span>
            <button className="ghost" onClick={props.onEditInfo}>
              인적 사항 다시 쓰기
            </button>
          </div>
          <label htmlFor="pdf">과제물 파일 (PDF, 한글, 워드)</label>
          <input id="pdf" type="file" accept=".pdf,.hwp,.hwpx,.docx" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <h3>진행 방법</h3>
          <ul>
            <li>제출하면 AI가 과제물의 주장, 근거와 논리, 삶과 사역의 실천을 묻는 질문 3개를 만듭니다.</li>
            <li>질문마다 30초 준비 후 카메라로 최대 3분 답변을 녹화합니다. 재녹화는 1회 가능합니다.</li>
            <li>AI가 과제물과 답변을 함께 검토해 점수안을 만들고, 최종 학점은 교수님이 확정합니다.</li>
          </ul>
          <label className="row" style={{ fontWeight: 400 }}>
            <input id="agree" type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            인적 사항과 답변 영상이 저장되고, 음성이 글로 옮겨져 AI 평가와 교수 채점에 쓰이는 데 동의합니다.
          </label>
        </>
      )}
      <div style={{ marginTop: 14 }}>
        <button onClick={submit} disabled={!!busy || (!props.hasSub && !agree)}>
          {props.hasSub ? "질문 다시 만들기" : "제출하고 질문 받기"}
        </button>
      </div>
      {busy && <p className="muted">{busy}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function AnswerStep(props: { sub: any; assignmentId: string; answered: number[]; onChange: () => void }) {
  const { sub, answered } = props;
  const next = [0, 1, 2].find((i) => !answered.includes(i));
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState("");

  async function finalize() {
    setFinishing(true);
    setError("");
    try {
      await api(`/api/submissions/${sub.id}/finalize`, { method: "POST" });
      props.onChange();
    } catch (e: any) {
      setError(e.message);
      setFinishing(false);
    }
  }

  return (
    <>
      <p className="muted">
        답변 완료 {answered.length} / 3 — 조용하고 밝은 곳에서 카메라를 정면으로 보고 답해 주세요.
      </p>
      {next !== undefined ? (
        <Recorder
          key={next}
          submissionId={sub.id}
          assignmentId={props.assignmentId}
          index={next}
          question={sub.questions[next].q}
          usedAttempts={Number(sub.attempts?.[next] || 0)}
          onDone={props.onChange}
        />
      ) : (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>세 질문에 모두 답했습니다</h2>
          <p>최종 제출을 누르면 더 이상 수정할 수 없습니다.</p>
          <button onClick={finalize} disabled={finishing}>
            {finishing ? "제출하고 평가하는 중… (최대 1분)" : "최종 제출"}
          </button>
          {error && <p className="error">{error}</p>}
        </div>
      )}
    </>
  );
}

function ResultStep({ sub }: { sub: any }) {
  if (sub.status !== "graded") {
    return (
      <div className="card">
        <h2 style={{ marginTop: 0 }}>제출이 완료되었습니다</h2>
        <p>교수님이 검토한 뒤 학점을 확정하면 이 화면에서 결과를 볼 수 있습니다.</p>
      </div>
    );
  }
  const ev = sub.ai_eval;
  return (
    <div className="card">
      <div className="row" style={{ gap: 24 }}>
        <div>
          <div className="muted">최종 점수</div>
          <div className="score-big">{sub.final_score}</div>
        </div>
        <div>
          <div className="muted">학점</div>
          <div className="score-big">{sub.final_grade}</div>
        </div>
      </div>
      {sub.professor_comment && (
        <>
          <h3>교수님 코멘트</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{sub.professor_comment}</p>
        </>
      )}
      {ev && (
        <>
          <h3>강점</h3>
          <ul>{ev.strengths.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
          <h3>보완할 점</h3>
          <ul>{ev.improvements.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
        </>
      )}
    </div>
  );
}

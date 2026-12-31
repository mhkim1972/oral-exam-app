"use client";
import { useEffect, useRef, useState } from "react";
import { api, uploadFile } from "@/lib/client";
import { MAX_ANSWER_SECONDS, MAX_RECORDINGS, PREP_SECONDS } from "@/lib/config";

type Phase = "ready" | "prep" | "recording" | "review" | "uploading" | "done";

function pickMime(list: string[]) {
  if (typeof MediaRecorder === "undefined") return "";
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;

/**
 * 질문 하나에 대한 답변 녹화.
 * 질문 보기 → 준비 30초 → 자동 녹화(최대 3분) → 확인 후 제출 또는 재녹화(1회)
 */
export default function Recorder(props: {
  submissionId: string;
  assignmentId: string;
  index: number;
  question: string;
  usedAttempts: number;
  onDone: () => void;
}) {
  const { submissionId, assignmentId, index, question, onDone } = props;
  const [phase, setPhase] = useState<Phase>("ready");
  const resumed = props.usedAttempts > 0; // 녹화 도중 창을 닫았다가 다시 들어온 경우
  const [used, setUsed] = useState(props.usedAttempts);
  const [left, setLeft] = useState(PREP_SECONDS);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [camReady, setCamReady] = useState(false);
  const [playUrl, setPlayUrl] = useState("");

  const live = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recs = useRef<{ v?: MediaRecorder; a?: MediaRecorder }>({});
  const chunks = useRef<{ v: Blob[]; a: Blob[] }>({ v: [], a: [] });
  const result = useRef<{ video?: Blob; audio?: Blob; vExt: string; aExt: string; dur: number }>({
    vExt: "webm",
    aExt: "webm",
    dur: 0,
  });
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // 카메라 켜기 (질문을 보기 전에 권한을 먼저 받습니다)
  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: 640, height: 360, facingMode: "user" }, audio: true })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (live.current) live.current.srcObject = s;
        setCamReady(true);
      })
      .catch(() => setError("카메라와 마이크 사용을 허용해 주세요. 브라우저 주소창의 카메라 아이콘에서 바꿀 수 있습니다."));
    return () => {
      cancelled = true;
      stopTimer();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // 준비 단계로 진입하면(재접속 포함) 카운트다운 시작
  useEffect(() => {
    if (phase === "prep" && camReady) startPrepCountdown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase === "prep" && camReady]);

  useEffect(() => {
    if (live.current && stream.current && (phase === "prep" || phase === "recording" || phase === "ready")) {
      live.current.srcObject = stream.current;
    }
  }, [phase]);

  function stopTimer() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }

  async function claimAttempt(resume = false) {
    const r = await api<{ used: number }>(`/api/submissions/${submissionId}/attempt`, {
      method: "POST",
      json: { qIndex: index, resume },
    });
    setUsed(r.used);
  }

  async function reveal() {
    setError("");
    try {
      await claimAttempt(resumed && used >= MAX_RECORDINGS);
      setPhase("prep");
    } catch (e: any) {
      setError(e.message);
    }
  }

  function startPrepCountdown() {
    stopTimer();
    let n = PREP_SECONDS;
    setLeft(n);
    timer.current = setInterval(() => {
      n -= 1;
      setLeft(n);
      if (n <= 0) startRecording();
    }, 1000);
  }

  function startRecording() {
    stopTimer();
    const s = stream.current;
    if (!s) return setError("카메라가 준비되지 않았습니다.");
    const vMime = pickMime(["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]);
    const aMime = pickMime(["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]);
    chunks.current = { v: [], a: [] };
    const v = new MediaRecorder(s, { mimeType: vMime || undefined, videoBitsPerSecond: 600_000 });
    const a = new MediaRecorder(new MediaStream(s.getAudioTracks()), {
      mimeType: aMime || undefined,
      audioBitsPerSecond: 64_000,
    });
    v.ondataavailable = (e) => e.data.size && chunks.current.v.push(e.data);
    a.ondataavailable = (e) => e.data.size && chunks.current.a.push(e.data);
    let stopped = 0;
    const finish = () => {
      if (++stopped < 2) return;
      const vType = v.mimeType || "video/webm";
      const aType = a.mimeType || "audio/webm";
      result.current = {
        video: new Blob(chunks.current.v, { type: vType.split(";")[0] }),
        audio: new Blob(chunks.current.a, { type: aType.split(";")[0] }),
        vExt: vType.includes("mp4") ? "mp4" : "webm",
        aExt: aType.includes("mp4") ? "mp4" : "webm",
        dur: Math.round((Date.now() - startedAt.current) / 1000),
      };
      setPlayUrl(URL.createObjectURL(result.current.video!));
      setPhase("review");
    };
    v.onstop = finish;
    a.onstop = finish;
    recs.current = { v, a };
    v.start(1000);
    a.start(1000);
    startedAt.current = Date.now();
    setElapsed(0);
    setPhase("recording");
    timer.current = setInterval(() => {
      const sec = (Date.now() - startedAt.current) / 1000;
      setElapsed(sec);
      if (sec >= MAX_ANSWER_SECONDS) stopRecording();
    }, 250);
  }

  function stopRecording() {
    stopTimer();
    const { v, a } = recs.current;
    if (v?.state === "recording") v.stop();
    if (a?.state === "recording") a.stop();
  }

  async function retake() {
    setError("");
    try {
      await claimAttempt();
      if (playUrl) URL.revokeObjectURL(playUrl);
      setPlayUrl("");
      setPhase("prep");
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function submit() {
    setError("");
    setPhase("uploading");
    try {
      const r = result.current;
      const videoPath = await uploadFile(r.video!, { assignmentId, kind: "video", qIndex: index, ext: r.vExt });
      const audioPath = await uploadFile(r.audio!, { assignmentId, kind: "audio", qIndex: index, ext: r.aExt });
      await api(`/api/submissions/${submissionId}/answers`, {
        method: "POST",
        json: { qIndex: index, videoPath, audioPath, durationSec: r.dur },
      });
      stream.current?.getTracks().forEach((t) => t.stop());
      setPhase("done");
      onDone();
    } catch (e: any) {
      setError(e.message + " — 인터넷 연결을 확인한 뒤 다시 제출해 주세요.");
      setPhase("review");
    }
  }

  const remaining = MAX_RECORDINGS - used;

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>질문 {index + 1}</h2>
        <span className="muted">
          녹화 기회 {MAX_RECORDINGS}회 중 {used}회 사용
        </span>
      </div>

      {phase === "ready" ? (
        <div style={{ margin: "14px 0" }}>
          <p>
            <b>질문 보기</b>를 누르면 질문이 나타나고 <b>{PREP_SECONDS}초</b> 뒤 녹화가 자동으로 시작됩니다. 답변은
            최대 <b>3분</b>이며, 녹화 후 한 번 다시 찍을 수 있습니다.
          </p>
          {resumed && (
            <p className="muted">
              이전에 시작한 녹화가 제출되지 않았습니다. 다시 녹화하면 횟수가 기록되며, 교수님께 함께 표시됩니다.
            </p>
          )}
        </div>
      ) : (
        <p className="question">{question}</p>
      )}

      {phase === "review" || phase === "uploading" ? (
        <video className="video" src={playUrl} controls playsInline />
      ) : phase !== "done" ? (
        <video ref={live} className="video" autoPlay muted playsInline style={{ transform: "scaleX(-1)" }} />
      ) : null}

      <div className="row" style={{ marginTop: 14, justifyContent: "space-between" }}>
        {phase === "ready" && (
          <button onClick={reveal} disabled={!camReady}>
            질문 보기
          </button>
        )}
        {phase === "prep" && (
          <>
            <span>
              녹화 시작까지 <span className="timer">{left}</span>초
            </span>
            <button onClick={startRecording}>바로 녹화 시작</button>
          </>
        )}
        {phase === "recording" && (
          <>
            <span className="row">
              <i className="rec-dot" /> <span className="timer">{fmt(elapsed)}</span>
              <span className="muted">/ {fmt(MAX_ANSWER_SECONDS)}</span>
            </span>
            <button className="danger" onClick={stopRecording} disabled={elapsed < 3}>
              답변 마치기
            </button>
          </>
        )}
        {phase === "review" && (
          <>
            <span className="muted">녹화한 답변을 확인하세요 ({fmt(result.current.dur)})</span>
            <span className="row">
              {remaining > 0 && (
                <button className="ghost" onClick={retake}>
                  다시 녹화 (남은 {remaining}회)
                </button>
              )}
              <button onClick={submit}>이 답변 제출</button>
            </span>
          </>
        )}
        {phase === "uploading" && <span>영상을 올리고 답변을 글로 옮기는 중입니다… 잠시만 기다려 주세요.</span>}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

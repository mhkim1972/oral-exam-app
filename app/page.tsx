"use client";
import { useEffect, useState } from "react";
import { api, supabase } from "@/lib/client";

/** 첫 화면: 이메일 로그인 → 역할에 따라 학생/교수 화면으로 이동 */
export default function Home() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const route = async () => {
      const { data } = await supabase().auth.getSession();
      if (!data.session) return setChecking(false);
      try {
        const me = await api<{ role: string }>("/api/assignments");
        location.replace(me.role === "professor" ? "/professor" : "/student");
      } catch (e: any) {
        setError(e.message);
        setChecking(false);
      }
    };
    route();
    const { data: sub } = supabase().auth.onAuthStateChange((evt) => {
      if (evt === "SIGNED_IN") route();
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: location.origin },
    });
    if (error) setError(error.message);
    else setSent(true);
  }

  if (checking) return <p className="muted">확인 중…</p>;

  return (
    <div className="card" style={{ maxWidth: 520, margin: "40px auto" }}>
      <h1>로그인</h1>
      <p className="muted">
        학교 이메일을 입력하시면 로그인 링크를 보내 드립니다. 비밀번호는 필요 없습니다.
      </p>
      {sent ? (
        <p>
          <b>{email}</b> 으로 로그인 링크를 보냈습니다. 메일함(스팸함 포함)을 확인해 주세요.
        </p>
      ) : (
        <form onSubmit={send}>
          <label htmlFor="email">이메일</label>
          <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <div style={{ marginTop: 14 }}>
            <button type="submit">로그인 링크 받기</button>
          </div>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

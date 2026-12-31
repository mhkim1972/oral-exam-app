"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { BUCKET } from "./config";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder"
    );
  }
  return client;
}

/** 로그인 토큰을 붙여 서버 API 호출 */
export async function api<T = any>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (data.session) headers.authorization = `Bearer ${data.session.access_token}`;
  let body = init.body;
  if (init.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  const res = await fetch(path, { ...init, headers, body });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `요청 실패 (${res.status})`);
  return out as T;
}

/** 서버에서 1회용 주소를 받아 저장소에 직접 업로드 */
export async function uploadFile(
  file: Blob,
  opts: { assignmentId: string; kind: "pdf" | "video" | "audio"; qIndex?: number; ext?: string }
): Promise<string> {
  const { path, token } = await api<{ path: string; token: string }>("/api/submissions/upload-url", {
    method: "POST",
    json: opts,
  });
  const { error } = await supabase()
    .storage.from(BUCKET)
    .uploadToSignedUrl(path, token, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error("업로드 실패: " + error.message);
  return path;
}

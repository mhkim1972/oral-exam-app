import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

let admin: SupabaseClient | null = null;

/** 서버 전용 관리자 클라이언트 (service role) */
export function db(): SupabaseClient {
  if (!admin) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Supabase 환경변수가 설정되지 않았습니다.");
    admin = createClient(url, key, { auth: { persistSession: false } });
  }
  return admin;
}

export type Me = { id: string; email: string; isProfessor: boolean };

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** 요청 헤더의 로그인 토큰으로 사용자 확인 */
export async function requireUser(req: Request): Promise<Me> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "로그인이 필요합니다.");
  const { data, error } = await db().auth.getUser(token);
  if (error || !data.user?.email) throw new HttpError(401, "로그인이 만료되었습니다. 다시 로그인해 주세요.");
  const email = data.user.email.toLowerCase();
  const profs = (process.env.PROFESSOR_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return { id: data.user.id, email, isProfessor: profs.includes(email) };
}

export async function requireProfessor(req: Request): Promise<Me> {
  const me = await requireUser(req);
  if (!me.isProfessor) throw new HttpError(403, "교수 계정만 사용할 수 있습니다.");
  return me;
}

/** 라우트 공통 오류 처리 */
export function handle(fn: (req: Request, ctx: any) => Promise<unknown>) {
  return async (req: Request, ctx: any) => {
    try {
      const out = await fn(req, ctx);
      return NextResponse.json(out ?? { ok: true });
    } catch (e: any) {
      const status = e instanceof HttpError ? e.status : 500;
      console.error(e);
      return NextResponse.json({ error: e?.message || "서버 오류가 발생했습니다." }, { status });
    }
  };
}

export async function downloadBuffer(path: string): Promise<Buffer> {
  const { data, error } = await db().storage.from("submissions").download(path);
  if (error || !data) throw new Error("파일을 불러오지 못했습니다: " + (error?.message || path));
  return Buffer.from(await data.arrayBuffer());
}

export async function signedUrl(path: string | null | undefined, seconds = 3600, downloadName?: string) {
  if (!path) return null;
  const { data } = await db().storage.from("submissions").createSignedUrl(path, seconds, downloadName ? { download: downloadName } : undefined);
  return data?.signedUrl ?? null;
}

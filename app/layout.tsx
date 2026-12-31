import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "구술평가 — 과제물 이해 확인",
  description: "과제물 제출 후 AI 질문에 영상으로 답하는 대학원 구술평가",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css"
        />
      </head>
      <body>
        <header className="top">
          <a href="/" className="brand">
            구술평가
          </a>
          <span className="sub">과제물 이해 확인</span>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}

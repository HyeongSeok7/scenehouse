import type { Metadata } from "next";
import { PublicShell } from "../components/public-shell";
import "@fontsource-variable/noto-sans-kr";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "씬하우스 | 가까이에서 만나는 무대", template: "%s | 씬하우스" },
  description: "무대와 객석이 가까운 작은 공연장. 공연을 둘러보고 원하는 회차와 좌석을 예매하세요.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body><PublicShell>{children}</PublicShell></body>
    </html>
  );
}

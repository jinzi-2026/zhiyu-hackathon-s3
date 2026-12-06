import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "知遇 ZhiYu — 个人 Agent 知识社交与科研协作平台",
  description:
    "一个持续理解我的个人 Agent，代表我发现值得交流的人和可调用的能力；在授权边界内先行沟通，进入深入交流和研究协作，并将成果沉淀回个人知识与记忆。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

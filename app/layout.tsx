import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "背单词",
  description: "随机 10 张单词卡片，点击切换下一张",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}

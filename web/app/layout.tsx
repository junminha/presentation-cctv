import type { Metadata } from "next";
import "@fontsource/do-hyeon/korean-400.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import localFont from "next/font/local";
import "./globals.css";

// Pretendard (npm package, self-hosted) carries every Korean label; Plex Mono is kept for IDs, times and figures.
const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  variable: "--font-pretendard",
  weight: "45 920",
  display: "swap",
});
const plexMono = localFont({
  src: [
    { path: "../public/fonts/IBMPlexMono_400Regular.ttf", weight: "400" },
    { path: "../public/fonts/IBMPlexMono_500Medium.ttf", weight: "500" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SafeLink | 해온동 도시 탐험",
  description: "가상 도시 탐험·시민 신고·CCTV 분석 과정을 재현하는 로컬 시연",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${pretendard.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-chart text-ink">
        {children}
      </body>
    </html>
  );
}

"use client";

import { useEffect } from "react";

export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => console.error(error), [error]);
  const webgl = String((error as Error)?.message ?? error).includes("WebGL");
  return (
    <main role="alert" style={{ maxWidth: 520, margin: "20vh auto", padding: 24, lineHeight: 1.6 }}>
      <h1 style={{ fontSize: 24, marginBottom: 8 }}>화면을 열지 못했습니다</h1>
      <p>
        {webgl
          ? "이 브라우저에서 3D 그래픽(WebGL)을 사용할 수 없습니다. 브라우저 설정의 그래픽 가속을 켜거나 Chrome·Edge 최신 버전으로 열어 주세요."
          : "일시적인 오류일 수 있습니다. 다시 시도해 주세요."}
      </p>
      <p style={{ display: "flex", gap: 12, marginTop: 16 }}>
        <button type="button" onClick={() => retry()}>다시 시도</button>
        <a href="/admin">관리자 화면 열기</a>
      </p>
    </main>
  );
}

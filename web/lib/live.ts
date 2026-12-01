"use client";

import { useEffect, useState } from "react";
import { api, type Camera, type ReportSummary } from "./api";

export type Snapshot = { reports: ReportSummary[]; cameras: Camera[]; time: string; worker_running: boolean };
export type LiveState = { snapshot: Snapshot | null; connection: "connecting" | "live" | "offline" };

// Polls through the same-origin proxy, so other computers on the Wi-Fi need only port 4310.
export function useLive(): LiveState {
  const [state, setState] = useState<LiveState>({ snapshot: null, connection: "connecting" });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const data = await api<Snapshot>("/api/v1/admin/overview");
        if (!stopped) setState({ snapshot: data, connection: "live" });
      } catch {
        if (!stopped) setState((current) => ({ ...current, connection: "offline" }));
      }
      if (!stopped) timer = setTimeout(poll, 2000);
    }

    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  return state;
}

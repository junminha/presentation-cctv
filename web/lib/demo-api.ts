import { api } from "./api";
import type { World } from "./city-types";
export const demoApi = <T>(path: string, method = "GET", body?: unknown) =>
  api<T>(`/api/v1/demo/${path}`, { method, ...(body ? { json: body } : {}) });
export const getWorld = () => demoApi<World>("world");
export async function bootstrap() {
  const response = await fetch("/api/demo-session", { method: "POST" });
  if (!response.ok) throw new Error("시연 서버를 시작해 주세요.");
}

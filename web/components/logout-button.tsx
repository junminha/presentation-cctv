"use client";
import { demoUi } from "@/lib/demo-ui-bindings";
import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="text-xs text-ink-soft underline-offset-2 hover:text-ink hover:underline"
      onClick={() => router.push(demoUi.exitPath)}
    >
      {demoUi.exitLabel}
    </button>
  );
}

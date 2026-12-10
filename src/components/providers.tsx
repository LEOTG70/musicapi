"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@/components/toast";
import { PlayerProvider } from "@/components/player";
import { AppShell } from "@/components/shell";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <PlayerProvider>
        <AppShell>{children}</AppShell>
      </PlayerProvider>
    </ToastProvider>
  );
}

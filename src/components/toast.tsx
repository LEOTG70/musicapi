"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";

type Toast = { id: number; title: string; description?: string; tone: "info" | "success" | "error" };

type ToastContextValue = {
  toast: (title: string, options?: { description?: string; tone?: Toast["tone"] }) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback<ToastContextValue["toast"]>((title, options) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [
      ...current.slice(-2),
      { id, title, description: options?.description, tone: options?.tone ?? "info" },
    ]);
    setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-[calc(var(--player-height)+28px)] left-1/2 z-[95] flex w-[min(92vw,400px)] -translate-x-1/2 flex-col gap-2">
        {toasts.map((item) => (
          <div
            key={item.id}
            className="toast-enter glass pointer-events-auto flex items-start gap-3 rounded-2xl px-4 py-3 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)]"
          >
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                item.tone === "error"
                  ? "bg-red-500/15 text-red-300"
                  : item.tone === "success"
                    ? "bg-lime/15 text-lime"
                    : "bg-white/10 text-white"
              }`}
            >
              <Icon name={item.tone === "error" ? "close" : item.tone === "success" ? "check" : "sparkle"} size={15} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">{item.title}</p>
              {item.description ? <p className="mt-0.5 text-xs leading-relaxed text-white/60">{item.description}</p> : null}
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}

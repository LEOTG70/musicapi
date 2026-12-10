"use client";

import { useEffect, useState } from "react";
import { apiUrl } from "@/lib/client";

export function useApi<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!url) {
      setData(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetch(apiUrl(url), { headers: { Accept: "application/json" } })
      .then(async (res) => {
        const text = await res.text();
        const payload = text ? (JSON.parse(text) as unknown) : null;
        if (!res.ok) {
          const message =
            payload && typeof payload === "object" && "error" in payload
              ? String((payload as { error: unknown }).error)
              : `Request failed (${res.status})`;
          throw new Error(message);
        }
        return payload as T;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(caught instanceof Error ? caught.message : "Something went wrong.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [url, nonce]);

  return { data, error, loading, reload: () => setNonce((value) => value + 1) };
}

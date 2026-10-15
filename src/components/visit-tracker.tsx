"use client";

import { useEffect, useRef } from "react";
import { newRequestId } from "@/lib/client-id";

export function VisitTracker({ view }: { view: string }) {
  const last = useRef("");
  useEffect(() => {
    const record = () => {
      const path = window.location.pathname;
      if (last.current === path || document.visibilityState === "hidden") return;
      last.current = path;
      void fetch("/api/visits", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ path, eventId: newRequestId() }), keepalive: true,
      }).catch(() => undefined);
    };
    record();
    document.addEventListener("visibilitychange", record);
    return () => document.removeEventListener("visibilitychange", record);
  }, [view]);
  return null;
}

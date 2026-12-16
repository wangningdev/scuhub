"use client";

import { useEffect, useRef } from "react";
import { newRequestId } from "@/lib/client-id";

import { normalizeVisitPath } from "@/lib/visit-paths";

export function VisitTracker({ view }: { view: string }) {
  const last = useRef("");
  useEffect(() => {
    const record = () => {
      const pathname = window.location.pathname;
      const path = normalizeVisitPath(pathname);
      if (!path || last.current === pathname || document.visibilityState === "hidden") return;
      last.current = pathname;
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

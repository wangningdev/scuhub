"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  defaultPreferences,
  limitLocalHistory,
  parsePreferences,
  type Preferences,
} from "@/lib/frontend";
import type { Post } from "@/types";
const KEY = "scu24h.preferences.v2";
const LEGACY_KEY = "scu24h.preferences.v1";
const Context = createContext<{
  prefs: Preferences;
  setPrefs: Dispatch<SetStateAction<Preferences>>;
  ready: boolean;
}>({ prefs: defaultPreferences, setPrefs: () => {}, ready: false });
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(defaultPreferences);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        setPrefs(
          parsePreferences(
            localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY),
          ),
        );
      } catch {}
      setReady(true);
    });
    const sync = (e: StorageEvent) => {
      if (e.key === KEY) setPrefs(parsePreferences(e.newValue));
    };
    window.addEventListener("storage", sync);
    return () => {
      active = false;
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(KEY, JSON.stringify(limitLocalHistory(prefs)));
      } catch {}
  }, [prefs, ready]);
  useEffect(() => {
    const context = (
      document as Document & {
        modelContext?: {
          registerTool: (
            tool: unknown,
            options: { signal: AbortSignal },
          ) => unknown;
        };
      }
    ).modelContext;
    if (!context) return;
    const controller = new AbortController();
    try {
      Promise.resolve(
        context.registerTool(
          {
            name: "set_campus_information_preferences",
            title: "设置万事屋偏好",
            description: "设置当前设备的人群和关注分类",
            inputSchema: {
              type: "object",
              properties: {
                audience: { enum: ["all", "undergraduate", "graduate"] },
                followedCategories: {
                  type: "array",
                  items: {
                    enum: [
                      "教务学习",
                      "校园办事",
                      "科研竞赛",
                      "生活服务",
                      "就业实习",
                    ],
                  },
                },
              },
              additionalProperties: false,
            },
            annotations: { readOnlyHint: false },
            execute(input: unknown) {
              if (!input || typeof input !== "object" || Array.isArray(input))
                throw Error("偏好无效");
              const v = input as Record<string, unknown>;
              const parsed = parsePreferences(JSON.stringify(v));
              if (
                Object.keys(v).some(
                  (k) =>
                    !["audience", "followedCategories"].includes(k),
                ) ||
                Object.entries(v).some(
                  ([k, val]) =>
                    JSON.stringify(parsed[k as keyof Preferences]) !==
                    JSON.stringify(val),
                )
              )
                throw Error("偏好无效");
              setPrefs((p) => ({ ...p, ...v }));
              return { saved: true, storage: "this-device" };
            },
          },
          { signal: controller.signal },
        ),
      ).catch(() => {});
    } catch {}
    return () => controller.abort();
  }, []);
  return (
    <Context.Provider value={{ prefs, setPrefs, ready }}>{children}</Context.Provider>
  );
}
export function usePreferences() {
  return useContext(Context);
}
export function useNow(initial: string, fixedClock = false, posts?: Post[]) {
  const base = Date.parse(initial);
  const [clock, setClock] = useState({ base, now: base });
  useEffect(() => {
    if (fixedClock) return;
    const capturedAt = Date.now();
    const boundaries = posts?.flatMap((post) => [post.deadlineAt, post.eventEndAt])
      .map((value) => Date.parse(value ?? ""))
      .filter(Number.isFinite) ?? [];
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const now = base + Math.max(0, Date.now() - capturedAt);
      setClock({ base, now });
      // Wake at the next minute (including midnight) or earlier if a deadline expires.
      let delay = 60_000 - (now % 60_000);
      for (const end of boundaries) {
        if (end > now) delay = Math.min(delay, end - now);
      }
      timer = setTimeout(refresh, delay);
    }
    timer = setTimeout(refresh, 0);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [base, fixedClock, posts]);
  return fixedClock || clock.base !== base ? base : clock.now;
}

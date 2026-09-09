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
  parsePreferences,
  type Preferences,
} from "@/lib/frontend";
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
        localStorage.setItem(KEY, JSON.stringify(prefs));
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
            title: "设置川大24H偏好",
            description: "设置当前设备的人群、校区和关注分类",
            inputSchema: {
              type: "object",
              properties: {
                audience: { enum: ["all", "undergraduate", "graduate"] },
                campus: { enum: ["all", "wangjiang", "jiangan", "huaxi"] },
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
                    !["audience", "campus", "followedCategories"].includes(k),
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
export function useNow(initial: string) {
  const [now, setNow] = useState(() => Date.parse(initial));
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = setInterval(refresh, 60000);
    queueMicrotask(refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return now;
}

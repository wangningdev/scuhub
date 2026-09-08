"use client";

type AnalyticsProperties = Record<string, string | number | boolean>;

export function trackEvent(name: string, properties?: AnalyticsProperties) {
  if (process.env.NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS !== "true") return;
  void import("@vercel/analytics").then(({ track }) => track(name, properties)).catch(() => undefined);
}

// Canonical paths accepted by both site_visit_paths and record_site_visit.
export const publicVisitPaths = [
  "/", "/featured", "/timeline", "/sections", "/ranking", "/sites", "/favorites", "/events", "/feedback",
] as const;

type VisitPath = (typeof publicVisitPaths)[number];
const aliases = new Map<string, VisitPath>([
  ["/calendar", "/events"],
  ["/me", "/favorites"],
  ["/saved", "/favorites"],
  ["/trending", "/ranking"],
]);

export function normalizeVisitPath(path: string): VisitPath | undefined {
  const pathname = path.length > 1 ? path.replace(/\/$/, "") : path;
  return aliases.get(pathname) ?? publicVisitPaths.find((allowed) => allowed === pathname);
}

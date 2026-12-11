export type RouteKind = "home" | "dashboard" | "docs" | "not_found";

export const DASHBOARD_HOSTS = new Set([
  "dash.endlesstesting.ai",
  "admin.endlesstesting.ai",
]);

export const DOCS_HOSTS = new Set(["docs.endlesstesting.ai"]);

const DASHBOARD_PATH = "/app";

const DOCS_PATH = "/docs";

const HOME_PATH = "/";

export const resolveRouteKind = (
  hostname: string,
  pathname: string
): RouteKind => {
  const host = hostname.toLowerCase();

  if (pathname === DASHBOARD_PATH) {
    return "dashboard";
  }

  if (pathname === DOCS_PATH) {
    return "docs";
  }

  if (pathname !== HOME_PATH) {
    return "not_found";
  }

  if (DASHBOARD_HOSTS.has(host)) {
    return "dashboard";
  }

  if (DOCS_HOSTS.has(host)) {
    return "docs";
  }

  return "home";
};

// Flagged chat review connects to authenticated Customer Backend transcript endpoints.
export const UNRELEASED_ROUTES = [] as const;

export function isRouteReleased(pathname: string, _environment = process.env.NODE_ENV): boolean {
  return !UNRELEASED_ROUTES.some((route) => pathname === route || pathname.startsWith(route + '/'));
}

export const dashboardMediaKinds = ["wallpaper", "logo"] as const;
export type DashboardMediaKind = (typeof dashboardMediaKinds)[number];
export type DashboardMedia = Record<DashboardMediaKind, string | null>;

export const emptyDashboardMedia: DashboardMedia = {
  wallpaper: null,
  logo: null,
};

export const dashboardImageMaxBytes = 4 * 1024 * 1024;
export const dashboardImageAccept =
  "image/jpeg,image/png,image/webp,image/avif";

export function dashboardMediaUrl(
  kind: DashboardMediaKind,
  membershipId: string,
  version?: string,
) {
  const query = new URLSearchParams({ membre: membershipId });
  if (version) query.set("v", version);
  return "/api/dashboard/media/" + kind + "?" + query;
}

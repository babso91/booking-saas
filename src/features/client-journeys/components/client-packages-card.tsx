"use client";

import { packageProgress, type ClientPackageItem } from "../model";

export type ClientPackagesCardProps = {
  packages: ClientPackageItem[];
};

function formatDateFr(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * Client Hub card displaying prepaid session packages (#197).
 * Uses only semantic Higani tokens (adapts to every dashboard & mini-site universe).
 */
export function ClientPackagesCard({ packages }: ClientPackagesCardProps) {
  if (packages.length === 0) return null;

  return (
    <section
      aria-label="Mes carnets de séances"
      className="flex flex-col gap-3.5 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-[20px] leading-tight text-ink">
          Mes carnets de séances
        </h2>
        <span className="inline-flex h-6 items-center rounded-full bg-sand px-2.5 text-[12px] font-semibold text-ink-soft">
          {packages.length} {packages.length > 1 ? "carnets" : "carnet"}
        </span>
      </div>

      <ul className="flex flex-col gap-3">
        {packages.map((pkg) => {
          const progress = packageProgress(pkg);
          const badgeTone =
            progress.status === "active"
              ? "bg-success-soft text-success"
              : progress.status === "expired"
                ? "bg-danger-soft text-danger"
                : "bg-sand text-ink-soft";
          const badgeLabel =
            progress.status === "active"
              ? `${pkg.remainingSessions}/${pkg.totalSessions} restantes`
              : progress.status === "expired"
                ? "Expiré"
                : "Épuisé";

          return (
            <li
              key={pkg.id}
              className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[15px] font-semibold text-ink">
                    {pkg.title}
                  </p>
                  <p className="text-[13px] text-ink-muted">
                    {pkg.serviceName}
                  </p>
                </div>
                <span
                  className={`inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold ${badgeTone}`}
                >
                  {badgeLabel}
                </span>
              </div>

              <div
                className="h-2 w-full overflow-hidden rounded-full bg-sand"
                role="progressbar"
                aria-valuenow={pkg.remainingSessions}
                aria-valuemin={0}
                aria-valuemax={pkg.totalSessions}
                aria-label={`Séances restantes pour ${pkg.title}`}
              >
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${progress.percentRemaining}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-muted">
                <span>
                  {progress.usedSessions} utilisée
                  {progress.usedSessions > 1 ? "s" : ""}
                </span>
                {pkg.expiresAt ? (
                  <span>Valable jusqu’au {formatDateFr(pkg.expiresAt)}</span>
                ) : (
                  <span>Sans date limite</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

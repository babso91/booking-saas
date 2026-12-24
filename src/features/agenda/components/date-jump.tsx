"use client";
import { lazy, Suspense, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Crystal } from "@/features/appearance/optics/crystal";
import { cn } from "@/lib/cn";
import { formatFullDate } from "../client/dates";
const Reel = lazy(() => import("@/components/liquid-glass/glass-date-reel"));

export function DateJump({
  date,
  time,
  disabled,
  compact,
  onApply,
}: {
  date: string;
  time?: string;
  disabled?: boolean;
  /** Among other round tools: the icon alone. */
  compact?: boolean;
  onApply: (date: string, time: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const editing = time !== undefined;
  const label = editing ? "Régler la date et l’heure" : "Aller à une date";
  return (
    <>
      <button
        className={cn(
          "relative inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 border border-line bg-paper-raised text-sm font-medium text-ink",
          compact ? "size-11 rounded-full" : "rounded-xl px-3",
        )}
        aria-label={compact ? label : undefined}
        title={compact ? label : undefined}
        type="button"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          setDraft(
            date && (!editing || time)
              ? editing
                ? date + "T" + time
                : date
              : null,
          );
          setOpen(true);
        }}
      >
        <Crystal kind="button" />
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="16" rx="4" />
          <path d="M7 3v5m10-5v5M3 11h18M9 16h6" />
        </svg>
        {compact ? null : label}
      </button>
      <Sheet
        open={open}
        title={label}
        placement="center"
        onClose={() => setOpen(false)}
        footer={
          <Button
            fullWidth
            disabled={!draft || disabled}
            onClick={() => {
              if (!draft) return;
              const [day, clock] = draft.split("T");
              if (day && (!editing || clock)) {
                onApply(day, clock ?? "");
                setOpen(false);
              }
            }}
          >
            {editing ? "Utiliser cet horaire" : "Afficher la date"}
          </Button>
        }
      >
        {open && (
          <div className="hg-reel">
            <Suspense fallback={<p role="status">Chargement des dates…</p>}>
              <Reel
                locale="fr-FR"
                hourCycle={24}
                minuteStep={5}
                mode={editing ? "datetime" : "date"}
                intro={false}
                aria-label={label}
                value={draft}
                onValueChange={setDraft}
              />
            </Suspense>
            <p className="text-center text-sm text-ink-soft" aria-live="polite">
              {draft
                ? formatFullDate(draft.slice(0, 10)) +
                  (editing ? " · " + draft.slice(11, 16) : "")
                : "Choisis une date complète."}
            </p>
          </div>
        )}
      </Sheet>
    </>
  );
}

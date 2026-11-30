import { AppShell } from "@/features/agenda/components/app-shell";
import { SAMPLE_IDENTITY } from "@/features/dashboard/fixtures/sample-identity";
import {
  defaultAppearance,
  parseAppearance,
} from "@/features/appearance/appearance";
import { AppearanceProvider } from "@/features/appearance/components/appearance-provider";
import { EcrinToday } from "@/features/dashboard/ecrin/ecrin-today";
import {
  SAMPLE_TODAY,
  sampleBusyWeek,
  sampleDenseWeek,
  sampleInstant,
  sampleNightWeek,
  sampleTrainingWeek,
  sampleWeek,
} from "@/features/dashboard/fixtures/sample-week";

export const metadata = { title: "Écrin · Aujourd’hui" };

// The real "Aujourd’hui" screen and Écrin frame, on a fictional week.
// ?jour=YYYY-MM-DD, ?heure=HH:MM (default 14:05),
// ?jeu=charge|nuit|formation|dense, ?apparence=<cookie value>.
export default async function EcrinTodayPreview({
  searchParams,
}: PageProps<"/apercu/ecrin/aujourdhui">) {
  const { heure, apparence, jour, jeu } = await searchParams;
  const week =
    jeu === "charge"
      ? sampleBusyWeek
      : jeu === "nuit"
        ? sampleNightWeek
        : jeu === "formation"
          ? sampleTrainingWeek
          : jeu === "dense"
            ? sampleDenseWeek
            : sampleWeek;
  const date =
    typeof jour === "string" &&
    week.workingHours.days.some((day) => day.date === jour)
      ? jour
      : SAMPLE_TODAY;
  const time =
    typeof heure === "string" && /^\d{2}:\d{2}$/.test(heure) ? heure : "14:05";
  const appearance =
    typeof apparence === "string"
      ? { ...parseAppearance(apparence), style: "ecrin" as const }
      : { ...defaultAppearance, style: "ecrin" as const };
  const now = Date.parse(sampleInstant(date, time));

  return (
    <AppearanceProvider initial={appearance}>
      <AppShell
        identity={SAMPLE_IDENTITY}
        business={{ name: "Atelier Maëlys", slug: "atelier-maelys" }}
        current="today"
      >
        <EcrinToday
          firstName="Maëlys"
          agenda={week}
          date={date}
          serverNow={now}
          frozenNow={now}
          previewQuery={new URLSearchParams({
            heure: time,
            ...(typeof jeu === "string" && { jeu }),
            ...(typeof apparence === "string" && { apparence }),
          }).toString()}
        />
      </AppShell>
    </AppearanceProvider>
  );
}

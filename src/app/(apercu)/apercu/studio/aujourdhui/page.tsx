import { OpticalDockPreview } from "@/features/dashboard/fixtures/optical-dock/preview";
import { AppShell } from "@/features/agenda/components/app-shell";
import { SAMPLE_IDENTITY } from "@/features/dashboard/fixtures/sample-identity";
import {
  defaultAppearance,
  parseAppearance,
} from "@/features/appearance/appearance";
import { AppearanceProvider } from "@/features/appearance/components/appearance-provider";
import { defaultFinish, finishOptions } from "@/features/appearance/finish";
import { StudioToday } from "@/features/dashboard/components/studio-today";
import {
  SAMPLE_TODAY,
  sampleBusyWeek,
  sampleInstant,
  sampleNightWeek,
  sampleTrainingWeek,
  sampleWeek,
} from "@/features/dashboard/fixtures/sample-week";

export const metadata = { title: "Studio · Aujourd’hui" };

// The real "Aujourd’hui" screen and Studio frame, on a fictional week.
// ?jour=YYYY-MM-DD picks a day of that week (default Tuesday 27) and
// ?heure=HH:MM the moment (default 14:05); ?jeu=charge a heavy Tuesday, nuit a visit
// across midnight, formation a partly closed Thursday;
// ?ouverture=nuit|jour|couleur opens it in living grains;
// ?apparence= takes a cookie value (e.g. atelier.dark.standard.f2512e.studio).
export default async function StudioTodayPreview({
  searchParams,
}: PageProps<"/apercu/studio/aujourdhui">) {
  const { heure, apparence, jour, jeu, verre, ouverture } = await searchParams;
  const agenda =
    jeu === "charge"
      ? sampleBusyWeek
      : jeu === "nuit"
        ? sampleNightWeek
        : jeu === "formation"
          ? sampleTrainingWeek
          : sampleWeek;
  const date =
    typeof jour === "string" &&
    sampleWeek.workingHours.days.some((day) => day.date === jour)
      ? jour
      : SAMPLE_TODAY;
  const time =
    typeof heure === "string" && /^\d{2}:\d{2}$/.test(heure) ? heure : "14:05";
  const appearance =
    typeof apparence === "string"
      ? { ...parseAppearance(apparence), style: "studio" as const }
      : { ...defaultAppearance, style: "studio" as const };
  const now = Date.parse(sampleInstant(date, time));

  const dashboard = (
    <AppShell
      identity={SAMPLE_IDENTITY}
      business={{ name: "Atelier Maëlys", slug: "atelier-maelys" }}
      current="today"
    >
      <StudioToday
        firstName="Maëlys"
        agenda={agenda}
        date={date}
        serverNow={now}
        frozenNow={now}
      />
    </AppShell>
  );
  return (
    <AppearanceProvider
      initial={appearance}
      initialFinish={{
        ...defaultFinish,
        opening:
          finishOptions.shape.opening.safeParse(ouverture).data ??
          defaultFinish.opening,
      }}
    >
      {verre === "1" ? (
        <OpticalDockPreview>{dashboard}</OpticalDockPreview>
      ) : (
        dashboard
      )}
    </AppearanceProvider>
  );
}

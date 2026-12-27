// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  configure,
} from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  ClientHubAppointmentDetailDto,
  ClientHubProfileDto,
} from "@/features/client-hub/types";

import { useClientHub } from "../client/session";
import { hubAppointmentPath, hubSignInHref } from "../links";
import {
  B1,
  B2,
  appointment,
  business,
  deferred,
  fail,
  fakeApi,
  inDays,
  loyalty,
  ok,
  profile,
} from "../testing/fake-api";
import { HubAppointmentDetail } from "./appointment-detail";
import { HubAppointments } from "./appointments";
import { HubHome } from "./hub-home";
import { HubRoot } from "./hub-shell";
import { HubLoyalty } from "./loyalty";

// Whole screens by role: a busy CI machine takes over a second.
configure({ asyncUtilTimeout: 4000 });

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const MILA = business(B1, "Studio Mila");
const LUMIERE = business(B2, "Ongles Lumière");

let api: ReturnType<typeof fakeApi>;
let me: ClientHubProfileDto | null;

beforeEach(() => {
  router.replace.mockReset();
  me = profile("camille@exemple.fr", [MILA, LUMIERE]);
  api = fakeApi()
    .on("GET", /\/me$/, () =>
      me ? ok(me) : fail("client_hub_unauthenticated", 401),
    )
    // Answers are served for whoever is signed in when they leave.
    .servedFor(() => (me ? accountOf(me.email) : null))
    .on("GET", new RegExp(`${B1}/appointments$`), (call) =>
      ok({
        items:
          call.search.get("scope") === "past"
            ? [
                appointment(
                  "p1",
                  inDays(-20),
                  "Teinture des sourcils",
                  "completed",
                ),
              ]
            : [appointment("a1", inDays(3), "Pose cil à cil")],
        nextCursor: null,
      }),
    )
    .on(
      "GET",
      new RegExp(`${B2}/appointments$`),
      ok({ items: [], nextCursor: null }),
    )
    .on("GET", new RegExp(`${B1}/loyalty$`), ok(loyalty(340)))
    .on("GET", new RegExp(`${B2}/loyalty$`), ok(loyalty(45)))
    .on(
      "GET",
      new RegExp(`${B1}/loyalty/ledger$`),
      ok({ items: [], nextCursor: null }),
    )
    .on("GET", /\/loyalty\/card$/, ok({ look: null }))
    // No levels nor referral here (growth.test.tsx has them).
    .on("GET", /\/tier-progress$/, ok({ tiers: [], currentValue: 0 }))
    .on("GET", /\/referral$/, ok({ offered: false, link: null }))
    .on("DELETE", /\/session$/, () => {
      me = null;
      return ok({ ended: true });
    })
    .install();
});

/** Each customer's account (what the server names on its answers). */
const accountOf = (email: string) => `account:${email}`;

const inHub = (page: React.ReactNode) => render(<HubRoot>{page}</HubRoot>);

/** A hook view of the provider, to act on the session from a test. */
const probe: { current: ReturnType<typeof useClientHub> | null } = {
  current: null,
};
function Probe() {
  const hub = useClientHub();
  useEffect(() => {
    probe.current = hub;
  });
  return null;
}

describe("home", () => {
  it("each business separately: its own next appointment and its own balance, never summed", async () => {
    inHub(<HubHome />);
    const mila = await screen.findByRole("region", { name: "Studio Mila" });
    const lumiere = screen.getByRole("region", { name: "Ongles Lumière" });

    expect(await within(mila).findByText("Solde : 340 points")).toBeTruthy();
    expect(within(mila).getByText("Pose cil à cil")).toBeTruthy();
    expect(await within(lumiere).findByText("Solde : 45 points")).toBeTruthy();
    expect(within(lumiere).getByText(/Aucun rendez-vous à venir/)).toBeTruthy();
    expect(within(lumiere).queryByText("Pose cil à cil")).toBeNull();
    expect(screen.queryByText(/385/)).toBeNull();
    // Each read names its own business.
    expect(
      api.to(new RegExp(`${B1}/appointments$`))[0]!.search.get("limit"),
    ).toBe("1");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Bonjour Camille",
    );
  });

  it("first names that differ between businesses: no name is picked", async () => {
    me = profile("camille@exemple.fr", [
      MILA,
      business(B2, "Ongles Lumière", "Cami"),
    ]);
    inHub(<HubHome />);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(
      "Bonjour",
    );
  });

  it("no business opened access yet: says what to expect, nothing else is read", async () => {
    me = profile("camille@exemple.fr", []);
    inHub(<HubHome />);
    expect(await screen.findByText("Votre espace est prêt")).toBeTruthy();
    expect(screen.getByText("camille@exemple.fr")).toBeTruthy();
    expect(
      api.calls.filter((call) => /businesses/.test(call.path)),
    ).toHaveLength(0);
    // No business: no section to navigate to.
    expect(screen.queryByRole("link", { name: "Fidélité" })).toBeNull();
  });

  it("signed out: nothing private is rendered, the sign-in page is next", async () => {
    me = null;
    inHub(<HubHome />);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/espace/connexion"),
    );
    expect(
      api.calls.filter((call) => /businesses/.test(call.path)),
    ).toHaveLength(0);
    expect(screen.queryByText(/Bonjour/)).toBeNull();
  });
});

describe("navigation", () => {
  it("one navigation for phones (bottom) and one for larger screens, both on the current business and section", async () => {
    inHub(<HubLoyalty businessId={B2} />);
    await screen.findByRole("heading", { name: "Ma fidélité" });
    const navs = screen.getAllByRole("navigation", {
      name: "Navigation principale",
    });
    expect(navs).toHaveLength(2);
    for (const nav of navs) {
      const current = within(nav).getByRole("link", { current: "page" });
      expect(current.textContent).toContain("Fidélité");
      expect(current.getAttribute("href")).toBe(`/espace/${B2}/fidelite`);
      expect(
        within(nav)
          .getByRole("link", { name: /Rendez-vous/ })
          .getAttribute("href"),
      ).toBe(`/espace/${B2}/rendez-vous`);
    }
    const switcher = screen.getByRole("navigation", { name: "Établissements" });
    expect(
      within(switcher)
        .getByRole("link", { name: "Studio Mila" })
        .getAttribute("href"),
    ).toBe(`/espace/${B1}/fidelite`);
  });

  it("a business the profile does not list is not requested (the API would refuse it anyway)", async () => {
    const other = "33333333-3333-4333-8333-333333333333";
    inHub(<HubLoyalty businessId={other} />);
    expect(
      await screen.findByRole("heading", { name: "Établissement introuvable" }),
    ).toBeTruthy();
    expect(api.calls.filter((call) => call.path.includes(other))).toHaveLength(
      0,
    );
  });
});

describe("appointments", () => {
  it("an unauthenticated appointment link keeps its destination through sign-in", async () => {
    const original = window.location.href;
    const target = hubAppointmentPath(
      B1,
      "22222222-2222-4222-8222-222222222222",
    );
    window.history.replaceState({}, "", target);
    me = null;
    try {
      inHub(
        <HubAppointmentDetail
          businessId={B1}
          appointmentId="22222222-2222-4222-8222-222222222222"
        />,
      );
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith(hubSignInHref(target)),
      );
      expect(api.to(/\/appointments/)).toHaveLength(0);
    } finally {
      window.history.replaceState({}, "", original);
    }
  });
  it("upcoming then past: one list each, the period sent to the API, nothing of one shown in the other", async () => {
    inHub(<HubAppointments businessId={B1} />);
    expect(await screen.findByText("Pose cil à cil")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Passés" }));
    expect(await screen.findByText("Teinture des sourcils")).toBeTruthy();
    expect(screen.queryByText("Pose cil à cil")).toBeNull();
    expect(
      api
        .to(new RegExp(`${B1}/appointments$`))
        .map((call) => call.search.get("scope")),
    ).toEqual(["upcoming", "past"]);
  });

  it("pagination: the next page by its cursor, appended once", async () => {
    api.on("GET", new RegExp(`${B1}/appointments$`), (call) =>
      call.search.get("cursor") === "page-2"
        ? ok({
            items: [
              appointment("a3", inDays(40), "Remplissage"),
              appointment("a2", inDays(20), "Rehaussement"),
            ],
            nextCursor: null,
          })
        : ok({
            items: [
              appointment("a1", inDays(3), "Pose cil à cil"),
              appointment("a2", inDays(20), "Rehaussement"),
            ],
            nextCursor: "page-2",
          }),
    );
    inHub(<HubAppointments businessId={B1} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les suivants" }),
    );
    expect(await screen.findByText("Remplissage")).toBeTruthy();
    expect(screen.getAllByText("Rehaussement")).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Afficher les suivants" }),
    ).toBeNull();
    const calls = api.to(new RegExp(`${B1}/appointments$`));
    expect(calls[1]!.search.get("cursor")).toBe("page-2");
    expect(calls[1]!.search.get("scope")).toBe("upcoming");
  });

  it("a late page of the previous period is never appended to the new one", async () => {
    const late = deferred<ReturnType<typeof ok>>();
    api.on("GET", new RegExp(`${B1}/appointments$`), (call) =>
      call.search.get("cursor")
        ? late.promise
        : ok({
            items: [
              call.search.get("scope") === "past"
                ? appointment(
                    "p1",
                    inDays(-20),
                    "Teinture des sourcils",
                    "completed",
                  )
                : appointment("a1", inDays(3), "Pose cil à cil"),
            ],
            nextCursor: "next",
          }),
    );
    inHub(<HubAppointments businessId={B1} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les suivants" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Passés" }));
    await screen.findByText("Teinture des sourcils");
    await act(async () => {
      late.resolve(
        ok({
          items: [appointment("a9", inDays(60), "Page tardive")],
          nextCursor: null,
        }),
      );
    });
    expect(screen.queryByText("Page tardive")).toBeNull();
  });

  it("an appointment that is not hers (or does not exist): introuvable, nothing else", async () => {
    inHub(
      <HubAppointmentDetail
        businessId={B1}
        appointmentId="99999999-9999-4999-8999-999999999999"
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Rendez-vous introuvable" }),
    ).toBeTruthy();
  });

  it("an unknown appointment asks who is signed in once, then stops (no request loop)", async () => {
    inHub(
      <HubAppointmentDetail
        businessId={B1}
        appointmentId="99999999-9999-4999-8999-999999999999"
      />,
    );
    await screen.findByRole("heading", { name: "Rendez-vous introuvable" });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(api.to(/appointments\/9999/)).toHaveLength(1);
    expect(api.to(/\/me$/)).toHaveLength(2);
  });

  it("the detail shows only the contract's fields: no way to change it, the business to contact", async () => {
    api.on(
      "GET",
      new RegExp(`${B1}/appointments/a1$`),
      ok({
        ...appointment("a1", inDays(3), "Pose cil à cil"),
        business: {
          name: "Studio Mila",
          slug: "studio-mila",
          timezone: "Europe/Paris",
          location: "Paris 9e",
          cancellationPolicy: "Prévenir 24 h avant.",
        },
        // Fields a backend bug could leak: never rendered by the screen.
        internalNote: "NOTE PRIVÉE",
        cancellationReason: "MOTIF PRIVÉ",
      }),
    );
    const { container } = inHub(
      <HubAppointmentDetail businessId={B1} appointmentId="a1" />,
    );
    expect(
      await screen.findByRole("heading", { name: "Pose cil à cil" }),
    ).toBeTruthy();
    expect(screen.getByText("Prévenir 24 h avant.")).toBeTruthy();
    expect(screen.getByText(/contactez directement/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/NOTE PRIVÉE|MOTIF PRIVÉ/);
    expect(
      screen.queryByRole("button", { name: /annuler|modifier|déplacer/i }),
    ).toBeNull();
  });
});

describe("customer moves her appointment", () => {
  const current = () => ({
    ...appointment("a1", inDays(3), "Soin test"),
    business: {
      name: "Studio Mila",
      slug: "studio-mila",
      timezone: "Europe/Paris",
      location: null,
      cancellationPolicy: null,
    },
    actions: {
      version: 4,
      cancel: { allowed: false, deadlineAt: null, reason: null },
      reschedule: { allowed: true, deadlineAt: inDays(2), reason: null },
    },
  });
  /** One free time a day, at 14:30 on the business's clock. */
  const free = (call: { search: URLSearchParams }) => {
    const date = call.search.get("date")!;
    return ok({
      date,
      timezone: "Europe/Paris",
      slots: [
        {
          startsAt: `${date}T13:30:00Z`,
          endsAt: `${date}T14:30:00Z`,
          localStartsAt: `${date}T14:30:00`,
          localEndsAt: `${date}T15:30:00`,
        },
      ],
    });
  };
  async function pick() {
    fireEvent.click(
      await screen.findByRole("button", { name: "Déplacer ce rendez-vous" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: /à 14:30$/ }));
  }
  const send = () =>
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmer ce nouveau moment" }),
    );

  it("reads the week, moves nothing before she confirms, then shows the new time", async () => {
    let visit = current();
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), () => ok(visit));
    api.on("GET", /reschedule-slots$/, free);
    api.on("POST", /a1\/reschedule$/, (call) => {
      visit = {
        ...visit,
        startsAt: (call.body as { startsAt: string }).startsAt,
      };
      return ok(visit);
    });
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    await pick();
    expect(api.to(/reschedule-slots$/)).toHaveLength(7);
    expect(api.to(/\/reschedule$/, "POST")).toHaveLength(0);
    send();
    expect(await screen.findByText("Rendez-vous déplacé")).toBeTruthy();
    const [sent] = api.to(/\/reschedule$/, "POST");
    expect(sent!.body).toEqual({
      requestId: expect.any(String),
      expectedVersion: 4,
      startsAt: visit.startsAt,
    });
  });

  it("taken meanwhile: says it has not moved and reads the times again", async () => {
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), ok(current()));
    api.on("GET", /reschedule-slots$/, free);
    api.on("POST", /a1\/reschedule$/, fail("slot_unavailable", 409));
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    await pick();
    send();
    expect(await screen.findByText(/n’a pas bougé/)).toBeTruthy();
    await waitFor(() => expect(api.to(/reschedule-slots$/)).toHaveLength(14));
    expect(screen.queryByText("Rendez-vous déplacé")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /à 14:30$/ }));
    send();
    await waitFor(() =>
      expect(api.to(/\/reschedule$/, "POST")).toHaveLength(2),
    );
  });

  it("a lost answer is asked again with the same request id", async () => {
    let calls = 0;
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), ok(current()));
    api.on("GET", /reschedule-slots$/, free);
    api.on("POST", /a1\/reschedule$/, () =>
      ++calls === 1 ? "network" : ok(current()),
    );
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    await pick();
    send();
    fireEvent.click(await screen.findByRole("button", { name: "Réessayer" }));
    await screen.findByText("Rendez-vous déplacé");
    const [first, second] = api.to(/\/reschedule$/, "POST");
    expect(second!.body).toEqual(first!.body);
  });

  it("one unreadable day: no half week is shown as the truth", async () => {
    let calls = 0;
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), ok(current()));
    api.on("GET", /reschedule-slots$/, (call) =>
      ++calls === 3 ? "network" : free(call),
    );
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Déplacer ce rendez-vous" }),
    );
    expect(
      await screen.findByText("Les créneaux n’ont pas pu être chargés."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /à 14:30$/ })).toBeNull();
  });
});

describe("customer cancellation", () => {
  function detail(): ClientHubAppointmentDetailDto {
    return {
      ...appointment("a1", inDays(3), "Soin test"),
      business: {
        name: "Studio Mila",
        slug: "studio-mila",
        timezone: "Europe/Paris",
        location: null,
        cancellationPolicy: null,
      },
      actions: {
        version: 1,
        cancel: { allowed: true, deadlineAt: inDays(2), reason: null },
        reschedule: {
          allowed: false,
          deadlineAt: null,
          reason: "policy_unavailable",
        },
      },
    };
  }
  async function confirm() {
    fireEvent.click(
      await screen.findByRole("button", { name: "Annuler ce rendez-vous" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmer l’annulation" }),
    );
  }

  it("asks before posting, then reads the cancelled appointment again", async () => {
    let current = detail();
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), () => ok(current));
    api.on("POST", /appointments\/a1\/cancel$/, () => {
      current = { ...current, status: "cancelled", actions: null };
      return ok(current);
    });
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Annuler ce rendez-vous" }),
    );
    expect(api.to(/\/cancel$/, "POST")).toHaveLength(0);
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmer l’annulation" }),
    );
    expect(await screen.findByText("Annulé")).toBeTruthy();
    expect(api.to(/\/cancel$/, "POST")[0]!.body).toMatchObject({
      expectedVersion: 1,
      requestId: expect.any(String),
    });
    expect(
      screen.queryByRole("button", { name: "Annuler ce rendez-vous" }),
    ).toBeNull();
  });

  it("her practical infos: shown, read again after a failure, gone once cancelled (Higani 83)", async () => {
    let current: ClientHubAppointmentDetailDto = {
      ...detail(),
      business: { ...detail().business, location: "Paris 9e" },
      practical: { status: "unavailable" },
    };
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), () => ok(current));
    api.on("POST", /appointments\/a1\/cancel$/, () => {
      // As the server: no practical infos in the answer of a POST.
      current = { ...current, status: "cancelled", actions: null };
      delete current.practical;
      return ok(current);
    });
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    // A failure is said, and never hides her appointment.
    await screen.findByText(/infos pratiques n’ont pas pu être chargées/);
    expect(screen.getByRole("heading", { name: "Soin test" })).toBeTruthy();
    expect(screen.getByText("Paris 9e")).toBeTruthy();

    current = {
      ...current,
      practical: {
        status: "available",
        address: "12 rue des Lilas, Paris",
        items: [
          { label: "Accès", lines: ["Interphone Mila", "2e étage"] },
          { label: "Avant de venir", lines: ["Venez sans mascara"] },
        ],
      },
    };
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    const infos = await screen.findByRole("region", {
      name: "Avant votre venue",
    });
    await within(infos).findByText("2e étage");
    expect(within(infos).getByText("Venez sans mascara")).toBeTruthy();
    expect(
      within(infos)
        .getByRole("link", { name: /^Itinéraire/ })
        .getAttribute("href"),
    ).toContain(encodeURIComponent("12 rue des Lilas, Paris"));
    // One address only: the precise one.
    expect(screen.queryByText("Paris 9e")).toBeNull();

    await confirm();
    expect(await screen.findByText("Annulé")).toBeTruthy();
    expect(
      screen.queryByRole("region", { name: "Avant votre venue" }),
    ).toBeNull();
    expect(screen.getByText("Paris 9e")).toBeTruthy();
  });

  it("nothing published: no empty block (Higani 83)", async () => {
    api.on(
      "GET",
      new RegExp(`${B1}/appointments/a1$`),
      ok({ ...detail(), practical: { status: "none" } }),
    );
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    await screen.findByRole("heading", { name: "Soin test" });
    expect(
      screen.queryByRole("region", { name: "Avant votre venue" }),
    ).toBeNull();
  });

  it("upcoming, into her calendar; done, the same service again in one tap (Higani 79, 81)", async () => {
    let current = detail();
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), () => ok(current));
    api.on("POST", /appointments\/a1\/cancel$/, () => {
      current = { ...current, status: "cancelled", actions: null };
      return ok(current);
    });
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    const calendar = await screen.findByRole("group", {
      name: "Ajouter à votre agenda",
    });
    const google = new URL(
      within(calendar)
        .getByRole("link", { name: /Google Agenda/ })
        .getAttribute("href")!,
    );
    expect(google.searchParams.get("text")).toBe("Soin test · Studio Mila");
    expect(
      screen
        .getByRole("link", { name: /Réserver un autre créneau/ })
        .getAttribute("href"),
    ).toBe("/b/studio-mila");
    await confirm();
    const again = await screen.findByRole("link", {
      name: /Reprendre cette prestation/,
    });
    expect(again.getAttribute("href")).toBe(
      "/b/studio-mila?prestation=soin-test",
    );
    expect(
      screen.queryByRole("group", { name: "Ajouter à votre agenda" }),
    ).toBeNull();
  });

  it("past: her review in one tap, no calendar (Higani 23)", async () => {
    const past = {
      startsAt: "2020-01-01T09:00:00Z",
      endsAt: "2020-01-01T10:00:00Z",
    };
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), () =>
      ok({ ...detail(), ...past }),
    );
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    const leave = await screen.findByRole("link", { name: "Laisser un avis" });
    expect(leave.getAttribute("href")).toBe("/b/studio-mila#avis");
    expect(
      screen.getByRole("link", { name: /Reprendre cette prestation/ }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("group", { name: "Ajouter à votre agenda" }),
    ).toBeNull();
  });

  it.each(["policy_cutoff_passed", "policy_unavailable"] as const)(
    "keeps a refused policy closed: %s",
    async (reason) => {
      const current = detail();
      current.actions!.cancel = { allowed: false, reason, deadlineAt: null };
      api.on("GET", new RegExp(`${B1}/appointments/a1$`), ok(current));
      inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
      await screen.findByRole("heading", { name: "Soin test" });
      expect(
        screen.queryByRole("button", { name: "Annuler ce rendez-vous" }),
      ).toBeNull();
      expect(api.to(/\/cancel$/, "POST")).toHaveLength(0);
    },
  );

  it("reuses the request id when an answer is lost", async () => {
    let current = detail();
    let calls = 0;
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), () => ok(current));
    api.on("POST", /appointments\/a1\/cancel$/, () => {
      if (++calls === 1) return "network";
      current = { ...current, status: "cancelled", actions: null };
      return ok(current);
    });
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    await confirm();
    fireEvent.click(await screen.findByRole("button", { name: "Réessayer" }));
    await screen.findByText("Annulé");
    const writes = api.to(/\/cancel$/, "POST");
    expect(writes).toHaveLength(2);
    expect(writes[1]!.body).toEqual(writes[0]!.body);
  });

  it("does not accept a cancellation answer served for another account", async () => {
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), ok(detail()));
    api.on("POST", /appointments\/a1\/cancel$/, {
      ...ok({
        ...detail(),
        status: "cancelled",
        serviceName: "OTHER_ACCOUNT_SECRET",
      }),
      account: "account:someone-else",
    });
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    await confirm();
    await waitFor(() =>
      expect(api.to(/\/me$/).length).toBeGreaterThanOrEqual(2),
    );
    expect(screen.queryByText("Annulé")).toBeNull();
    expect(screen.queryByText("OTHER_ACCOUNT_SECRET")).toBeNull();
  });

  it("rechecks the identity after an expired session, without a success message", async () => {
    api.on("GET", new RegExp(`${B1}/appointments/a1$`), ok(detail()));
    api.on("POST", /appointments\/a1\/cancel$/, () => {
      me = null;
      return fail("client_hub_unauthenticated", 401);
    });
    inHub(<HubAppointmentDetail businessId={B1} appointmentId="a1" />);
    await confirm();
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/espace/connexion"),
    );
    expect(screen.queryByText("Annulé")).toBeNull();
  });
});

describe("loyalty", () => {
  beforeEach(() => {
    api.on(
      "GET",
      new RegExp(`${B1}/loyalty$`),
      ok(
        loyalty(340, {
          rewards: [
            {
              id: "r1",
              name: "Soin offert",
              description: null,
              pointsRequired: 300,
              rewardType: "free_service",
              rewardValue: null,
              currency: null,
              serviceName: "Soin des cils",
              eligible: true,
              missingPoints: 0,
            },
            {
              id: "r2",
              name: "Remise de 15 €",
              description: null,
              pointsRequired: 400,
              rewardType: "fixed_discount",
              rewardValue: 1500,
              currency: "EUR",
              serviceName: null,
              eligible: false,
              missingPoints: 60,
            },
          ],
          issuedRewards: [
            {
              id: "i1",
              status: "issued",
              name: "Remise de 10 %",
              rewardType: "percentage_discount",
              rewardValue: 10,
              currency: null,
              serviceName: null,
              pointsSpent: 150,
              issuedAt: inDays(-12),
              fulfilledAt: null,
              cancelledAt: null,
            },
            {
              id: "i2",
              status: "cancelled",
              name: "Ancienne remise",
              rewardType: "fixed_discount",
              rewardValue: 500,
              currency: "EUR",
              serviceName: null,
              pointsSpent: 50,
              issuedAt: inDays(-40),
              fulfilledAt: null,
              cancelledAt: inDays(-30),
            },
          ],
        }),
      ),
    );
    api.on("GET", new RegExp(`${B1}/loyalty/ledger$`), (call) =>
      call.search.get("cursor") === "2"
        ? ok({
            items: [
              {
                id: "l3",
                type: "manual_adjustment",
                pointsDelta: -20,
                balanceAfter: 405,
                createdAt: inDays(-30),
                appointmentId: null,
                serviceName: null,
                rewardName: null,
                isReversal: false,
                reversed: false,
              },
            ],
            nextCursor: null,
          })
        : ok({
            items: [
              {
                id: "l1",
                type: "appointment_completed",
                pointsDelta: 85,
                balanceAfter: 340,
                createdAt: inDays(-12),
                appointmentId: "p1",
                serviceName: "Pose cil à cil",
                rewardName: null,
                isReversal: false,
                reversed: false,
                reason: "GESTE CONFIDENTIEL",
              },
              {
                id: "l2",
                type: "manual_adjustment",
                pointsDelta: 50,
                balanceAfter: 255,
                createdAt: inDays(-20),
                appointmentId: null,
                serviceName: null,
                rewardName: null,
                isReversal: false,
                reversed: true,
                reason: "MOTIF INTERNE",
              },
            ],
            nextCursor: "2",
          }),
    );
  });

  it("balance, rewards within reach or not, issued rewards with their status", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    expect(await screen.findByText("Solde : 340 points")).toBeTruthy();
    const available = screen.getByRole("article", { name: "Soin offert" });
    expect(within(available).getByText("Disponible")).toBeTruthy();
    expect(
      within(available).getByText(/À demander à Studio Mila/),
    ).toBeTruthy();
    const missing = screen.getByRole("article", { name: "Remise de 15 €" });
    expect(within(missing).getByText(/60 points/)).toBeTruthy();
    expect(screen.getByText("À utiliser")).toBeTruthy();
    expect(screen.getByText("Annulée")).toBeTruthy();
    expect(
      screen.getByText(/Aucune réduction ne s’applique automatiquement/),
    ).toBeTruthy();
  });

  it("read only: nothing to redeem, credit, cancel or mark as used", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    const buttons = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    for (const label of buttons) {
      expect(label).not.toMatch(
        /échanger|utiliser|obtenir|annuler|créditer|réclamer/i,
      );
    }
  });

  it("history: labels from the type only (never the professional's reason), paginated", async () => {
    const { container } = inHub(<HubLoyalty businessId={B1} />);
    expect(await screen.findByText("Visite · Pose cil à cil")).toBeTruthy();
    expect(screen.getByText("Points offerts")).toBeTruthy();
    expect(screen.getByText("Annulé ensuite")).toBeTruthy();
    expect(container.textContent).not.toMatch(
      /GESTE CONFIDENTIEL|MOTIF INTERNE/,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les plus anciens" }),
    );
    expect(await screen.findByText("Points retirés")).toBeTruthy();
    expect(
      api.to(new RegExp(`${B1}/loyalty/ledger$`))[1]!.search.get("cursor"),
    ).toBe("2");
  });

  it("back on the tab, same customer: what was loaded stays (pages appended are kept, nothing re-read)", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les plus anciens" }),
    );
    expect(await screen.findByText("Points retirés")).toBeTruthy();
    const reads = api.calls.length;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(screen.getByText("Points retirés")).toBeTruthy();
    expect(api.calls.slice(reads).map((call) => call.path)).toEqual([
      "/api/client-hub/me",
    ]);
  });

  it("access revoked by the business: its reads are refused, the hub asks again and stops showing it", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    // The history has its own read: loaded before the access is revoked.
    const older = await screen.findByRole("button", {
      name: "Afficher les plus anciens",
    });
    api.on("GET", new RegExp(`${B1}/`), fail("client_hub_not_found", 404));
    me = profile("camille@exemple.fr", [LUMIERE]);
    fireEvent.click(older);
    expect(
      await screen.findByRole("heading", { name: "Établissement introuvable" }),
    ).toBeTruthy();
    expect(screen.queryByText("Solde : 340 points")).toBeNull();
  });
});

describe("sessions and isolation", () => {
  /** Rendered and visible (not inside a hidden, veiled subtree). */
  const shown = (text: string) => {
    const element = screen.queryByText(text);
    return Boolean(element) && !element!.closest("[hidden]");
  };
  const setVisibility = (state: "visible" | "hidden") => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => state,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  };

  it("back on the tab, her data is hidden at once while her identity is checked, and stays hidden when the check fails", async () => {
    api.on("GET", new RegExp(`${B1}/loyalty/ledger$`), (call) =>
      call.search.get("cursor")
        ? ok({
            items: [
              {
                id: "l9",
                type: "manual_adjustment",
                pointsDelta: -20,
                balanceAfter: 320,
                createdAt: inDays(-30),
                appointmentId: null,
                serviceName: null,
                rewardName: null,
                isReversal: false,
                reversed: false,
              },
            ],
            nextCursor: null,
          })
        : ok({
            items: [
              {
                id: "l1",
                type: "appointment_completed",
                pointsDelta: 85,
                balanceAfter: 340,
                createdAt: inDays(-12),
                appointmentId: null,
                serviceName: "Pose",
                rewardName: null,
                isReversal: false,
                reversed: false,
              },
            ],
            nextCursor: "2",
          }),
    );
    inHub(<HubLoyalty businessId={B1} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les plus anciens" }),
    );
    await screen.findByText("Points retirés");
    expect(shown("Solde : 340 points")).toBe(true);

    // The session changed elsewhere (no message received); the check hangs.
    const held = deferred<ReturnType<typeof ok> | "network">();
    api.on("GET", /\/me$/, () => held.promise);
    act(() => setVisibility("hidden"));
    act(() => setVisibility("visible"));
    expect(shown("Solde : 340 points")).toBe(false);
    expect(shown("Points retirés")).toBe(false);

    // The check fails: nothing of hers comes back, a retry is offered.
    await act(async () => {
      held.resolve("network");
    });
    expect(shown("Solde : 340 points")).toBe(false);
    expect(
      screen.getByText(/Impossible de vérifier votre session/),
    ).toBeTruthy();

    // Confirmed as the same customer: her screen returns as she left it.
    api.on("GET", /\/me$/, () => ok(me));
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(shown("Solde : 340 points")).toBe(true));
    expect(shown("Points retirés")).toBe(true);
  });

  it("her account panel (a portal, outside the veiled screens) is suspended with them: no email, nothing inert, the retry reachable; it comes back with her pages", async () => {
    api.on("GET", new RegExp(`${B1}/loyalty/ledger$`), (call) =>
      ok({
        items: [
          {
            id: call.search.get("cursor") ? "l9" : "l1",
            type: call.search.get("cursor")
              ? "manual_adjustment"
              : "appointment_completed",
            pointsDelta: call.search.get("cursor") ? -20 : 85,
            balanceAfter: 340,
            createdAt: inDays(-12),
            appointmentId: null,
            serviceName: null,
            rewardName: null,
            isReversal: false,
            reversed: false,
          },
        ],
        nextCursor: call.search.get("cursor") ? null : "2",
      }),
    );
    inHub(<HubLoyalty businessId={B1} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les plus anciens" }),
    );
    await screen.findByText("Points retirés");
    fireEvent.click(screen.getByRole("button", { name: "Mon compte" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText("camille@exemple.fr")).toBeTruthy();

    // An identity check starts while the panel is open, then fails.
    const held = deferred<ReturnType<typeof ok> | "network">();
    api.on("GET", /\/me$/, () => held.promise);
    act(() => setVisibility("hidden"));
    act(() => setVisibility("visible"));
    const visibleEmail = () =>
      screen
        .queryAllByText("camille@exemple.fr")
        .some((element) => !element.closest("[hidden]"));
    expect(visibleEmail()).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => {
      held.resolve("network");
    });
    expect(visibleEmail()).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();

    // Nothing left inert or locked by the panel: the retry is reachable,
    // and focus is on it (what had focus is hidden now).
    expect(document.body.querySelector(":scope > [inert]")).toBeNull();
    expect(document.body.style.overflow).toBe("");
    const retry = screen.getByRole("button", { name: "Réessayer" });
    expect(retry.closest("[inert], [hidden]")).toBeNull();
    expect(document.activeElement).toBe(retry);

    // Confirmed as the same customer: her page, its appended history and
    // her open panel come back as she left them.
    api.on("GET", /\/me$/, () => ok(me));
    fireEvent.click(retry);
    await waitFor(() => expect(visibleEmail()).toBe(true));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(shown("Points retirés")).toBe(true);

    // Closed: focus goes back to her account button (the retry that was
    // focused when it reopened is gone).
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Mon compte" }),
    );
    expect(document.body.querySelector(":scope > [inert]")).toBeNull();
  });

  it("another customer confirmed while the first one's account panel was open: nothing of hers, no panel", async () => {
    inHub(<HubHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Mon compte" }));
    await screen.findByText("camille@exemple.fr");
    const held = deferred<ReturnType<typeof ok>>();
    api.on("GET", /\/me$/, () => held.promise);
    act(() => setVisibility("hidden"));
    act(() => setVisibility("visible"));
    await act(async () => {
      me = profile("ines@exemple.fr", [MILA]);
      held.resolve({ ...ok(me), account: accountOf(me.email) });
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Mon compte" })).toBeTruthy(),
    );
    expect(screen.queryByText("camille@exemple.fr")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.querySelector(":scope > [inert]")).toBeNull();
  });

  it("back on the tab with another customer confirmed: only hers is shown, nothing of the first", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    const held = deferred<ReturnType<typeof ok>>();
    api.on("GET", /\/me$/, () => held.promise);
    act(() => setVisibility("hidden"));
    act(() => setVisibility("visible"));
    expect(shown("Solde : 340 points")).toBe(false);
    api.on("GET", new RegExp(`${B1}/loyalty$`), ok(loyalty(12)));
    await act(async () => {
      me = profile("ines@exemple.fr", [business(B1, "Studio Mila", "Inès")]);
      held.resolve({ ...ok(me), account: accountOf(me.email) });
    });
    expect(await screen.findByText("Solde : 12 points")).toBeTruthy();
    expect(screen.queryByText("Solde : 340 points")).toBeNull();
  });

  it("a 401 on any read: the session is over, the sign-in page says it expired", async () => {
    api.on(
      "GET",
      new RegExp(`${B1}/loyalty/ledger$`),
      ok({
        items: [
          {
            id: "l1",
            type: "appointment_completed",
            pointsDelta: 85,
            balanceAfter: 340,
            createdAt: inDays(-12),
            appointmentId: null,
            serviceName: "Pose",
            rewardName: null,
            isReversal: false,
            reversed: false,
          },
        ],
        nextCursor: "2",
      }),
    );
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    api.on(
      "GET",
      /\/me$|\/loyalty\/ledger$/,
      fail("client_hub_unauthenticated", 401),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les plus anciens" }),
    );
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/espace/connexion"),
    );
    expect(screen.queryByText("Solde : 340 points")).toBeNull();
  });

  it("signed out, then another customer signed in: a late answer of the first is never shown on screen (React only: what a late 401 does to the cookie is tested on the real routes, data/route.test.ts and the database tests)", async () => {
    const lateLoyalty = deferred<ReturnType<typeof ok>>();
    api.on("GET", new RegExp(`${B1}/loyalty$`), () => lateLoyalty.promise);
    render(
      <HubRoot>
        <Probe />
        <HubLoyalty businessId={B1} />
      </HubRoot>,
    );
    await screen.findByRole("heading", { name: "Ma fidélité" });

    // Camille signs out; Inès signs in on the same browser.
    await act(async () => {
      await probe.current!.signOut(false);
    });
    me = profile("ines@exemple.fr", [business(B1, "Studio Mila", "Inès")]);
    api.on("GET", new RegExp(`${B1}/loyalty$`), ok(loyalty(12)));
    await act(async () => {
      probe.current!.signedIn({
        email: "ines@exemple.fr",
        expiresAt: new Date(Date.now() + 864e5).toISOString(),
      });
    });
    expect(await screen.findByText("Solde : 12 points")).toBeTruthy();

    // Camille's read answers now, with her data, then a 401.
    await act(async () => {
      lateLoyalty.resolve(ok(loyalty(340)));
    });
    expect(screen.queryByText("Solde : 340 points")).toBeNull();
    expect(screen.getByText("Solde : 12 points")).toBeTruthy();
    expect(probe.current!.session.status).toBe("signed-in");
  });

  it("another tab signs out: this tab hides everything at once, and /me confirms nobody is left", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    // The other tab's sign-out ended the session on the server.
    me = null;
    const other = new BroadcastChannel("client-hub-session");
    await act(async () => {
      other.postMessage({ type: "signed-out" });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    other.close();
    expect(shown("Solde : 340 points")).toBe(false);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/espace/connexion"),
    );
  });

  it("a message from another tab is a request to check, never an order: /me still confirms her, her screens stay", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    const other = new BroadcastChannel("client-hub-session");
    await act(async () => {
      other.postMessage({ type: "signed-out" });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    other.close();
    await waitFor(() => expect(shown("Solde : 340 points")).toBe(true));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("back on the tab with another customer signed in elsewhere: the screens start over for her", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    me = profile("ines@exemple.fr", [business(B1, "Studio Mila", "Inès")]);
    api.on("GET", new RegExp(`${B1}/loyalty$`), ok(loyalty(12)));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByText("Solde : 12 points")).toBeTruthy();
    expect(screen.queryByText("Solde : 340 points")).toBeNull();
  });

  it("another customer: nothing chosen on screen by the previous one is kept (the period shown)", async () => {
    inHub(<HubAppointments businessId={B1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Passés" }));
    await screen.findByText("Teinture des sourcils");
    me = profile("ines@exemple.fr", [business(B1, "Studio Mila", "Inès")]);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByText("Pose cil à cil")).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "À venir" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("restored from the back-forward cache: hidden at once, shown again only once checked", async () => {
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    const held = deferred<ReturnType<typeof ok>>();
    api.on("GET", /\/me$/, () => held.promise);
    act(() => {
      const event = new Event("pageshow") as PageTransitionEvent;
      Object.defineProperty(event, "persisted", { value: true });
      window.dispatchEvent(event);
    });
    expect(screen.queryByText("Solde : 340 points")).toBeNull();
    me = null;
    await act(async () => {
      held.resolve(fail("client_hub_unauthenticated", 401));
    });
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/espace/connexion"),
    );
  });

  it("signing out: the session is ended on the server, then the sign-in page", async () => {
    inHub(<HubHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Mon compte" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Se déconnecter" }),
    );
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/espace/connexion"),
    );
    expect(api.to(/\/session$/, "DELETE")[0]!.path).toBe(
      "/api/client-hub/session",
    );
    expect(screen.queryByText(/Bonjour/)).toBeNull();
  });

  it("signing out everywhere asks the server for every session", async () => {
    inHub(<HubHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Mon compte" }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Se déconnecter de tous les appareils",
      }),
    );
    await waitFor(() => expect(api.to(/\/session$/, "DELETE")).toHaveLength(1));
    expect(api.to(/\/session$/, "DELETE")[0]!.search.get("all")).toBe("true");
  });

  it("a sign-out without answer is never presented as done", async () => {
    api.on("DELETE", /\/session$/, "network");
    inHub(<HubHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Mon compte" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Se déconnecter" }),
    );
    expect(
      await screen.findByText(/La déconnexion n’a pas été confirmée/),
    ).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("a late sign-out, with several tabs (the same browser)", () => {
  const CAMILLE = "camille@exemple.fr";
  const INES = "ines@exemple.fr";
  const ines = () => profile(INES, [business(B1, "Studio Mila", "Inès")]);
  type Hub = ReturnType<typeof useClientHub>;
  const tab = () => {
    const probe: { current: Hub | null } = { current: null };
    function TabProbe() {
      const hub = useClientHub();
      useEffect(() => {
        probe.current = hub;
      });
      return null;
    }
    const view = render(
      <HubRoot>
        <TabProbe />
        <HubLoyalty businessId={B1} />
      </HubRoot>,
    );
    const shows = (text: string) =>
      within(view.container)
        .queryAllByText(text)
        .some((element) => !element.closest("[hidden]"));
    return { probe, view, shows };
  };
  const later = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  const inesSignsIn = async (hub: Hub) => {
    await act(async () => {
      hub.signedIn({
        email: INES,
        expiresAt: new Date(Date.now() + 864e5).toISOString(),
      });
    });
  };

  beforeEach(() => {
    // Each customer's own balance, for whoever the browser's session is.
    api.on("GET", new RegExp(`${B1}/loyalty$`), () =>
      ok(loyalty(me?.email === INES ? 12 : 340)),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Camille's sign-out is processed by the server; its answer is held. */
  const heldSignOut = () => {
    const held = deferred<ReturnType<typeof ok>>();
    api.on("DELETE", /\/session$/, () => {
      me = null;
      return held.promise;
    });
    return held;
  };

  it("Camille signs out, Inès signs in in another tab, then Camille's answer arrives: Inès stays signed in, in both tabs", async () => {
    const first = tab();
    await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
    const held = heldSignOut();
    let out!: Promise<unknown>;
    act(() => {
      out = first.probe.current!.signOut(false);
    });

    me = ines();
    const second = tab();
    await waitFor(() => expect(second.shows("Solde : 12 points")).toBe(true));
    await inesSignsIn(second.probe.current!);
    await waitFor(() => expect(first.shows("Solde : 12 points")).toBe(true));

    await act(async () => {
      held.resolve(ok({ ended: true }));
      await out;
    });
    await later();

    for (const each of [first, second]) {
      await waitFor(() => expect(each.shows("Solde : 12 points")).toBe(true));
      expect(each.shows("Solde : 340 points")).toBe(false);
      const session = each.probe.current!.session;
      expect(session.status).toBe("signed-in");
      if (session.status === "signed-in") {
        expect(session.account).toBe(accountOf(INES));
      }
    }
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("the same, without BroadcastChannel: the late answer is reconciled with /me, Inès's screens come up in Camille's tab", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const first = tab();
    await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
    const held = heldSignOut();
    let out!: Promise<unknown>;
    act(() => {
      out = first.probe.current!.signOut(false);
    });
    me = ines();
    const second = tab();
    await waitFor(() => expect(second.shows("Solde : 12 points")).toBe(true));
    await inesSignsIn(second.probe.current!);
    // No message: Camille's tab still shows her, until her answer arrives.
    await act(async () => {
      held.resolve(ok({ ended: true }));
      await out;
    });
    await waitFor(() => expect(first.shows("Solde : 12 points")).toBe(true));
    expect(first.shows("Solde : 340 points")).toBe(false);
    expect(second.shows("Solde : 12 points")).toBe(true);
    expect(second.probe.current!.session.status).toBe("signed-in");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("while her sign-out is reconciled, nothing of Camille is shown; nobody left: the sign-in page says she is signed out", async () => {
    const first = tab();
    await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
    const check = deferred<ReturnType<typeof ok>>();
    api.on("GET", /\/me$/, () => check.promise);
    await act(async () => {
      await first.probe.current!.signOut(false);
    });
    expect(first.shows("Solde : 340 points")).toBe(false);
    expect(within(first.view.container).queryByText(CAMILLE)).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
    await act(async () => {
      check.resolve(fail("client_hub_unauthenticated", 401));
    });
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/espace/connexion"),
    );
    const session = first.probe.current!.session;
    expect(session.status).toBe("signed-out");
    if (session.status === "signed-out")
      expect(session.reason).toBe("signed-out");
  });

  it("a sign-out answer that arrives after the tab moved on never signs the newer customer out, even if /me answered late", async () => {
    const first = tab();
    await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
    const held = heldSignOut();
    let out!: Promise<unknown>;
    act(() => {
      out = first.probe.current!.signOut(false);
    });
    me = ines();
    // The tab moved on to Inès (a check confirmed her).
    await act(async () => {
      first.probe.current!.recheck();
    });
    await waitFor(() => expect(first.shows("Solde : 12 points")).toBe(true));
    const before = first.probe.current!.session.generation;
    await act(async () => {
      held.resolve(ok({ ended: true }));
      await out;
    });
    await later();
    await waitFor(() => expect(first.shows("Solde : 12 points")).toBe(true));
    // Confirmed again, not replaced: her screens were never dropped.
    expect(first.probe.current!.session.generation).toBe(before);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("signing out everywhere: the same reconciliation (another account's session is not hers to end)", async () => {
    const first = tab();
    await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
    const held = heldSignOut();
    let out!: Promise<unknown>;
    act(() => {
      out = first.probe.current!.signOut(true);
    });
    me = ines();
    await act(async () => {
      held.resolve(ok({ ended: true }));
      await out;
    });
    await waitFor(() => expect(first.shows("Solde : 12 points")).toBe(true));
    expect(api.to(/\/session$/, "DELETE")[0]!.search.get("all")).toBe("true");
    expect(router.replace).not.toHaveBeenCalled();
  });

  describe("the session's deadline (the server stays the authority)", () => {
    /** An instant `ms` from now, as the verify route sends it. */
    const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();
    const wait = (ms: number) =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, ms));
      });
    const camilleSignsIn = async (hub: Hub, until: string) => {
      await act(async () => {
        hub.signedIn({ email: CAMILLE, expiresAt: until });
      });
    };
    const mes = () => api.to(/\/me$/).length;

    for (const channel of [true, false]) {
      it(`Camille close to her deadline signs out (answer late), Inès signs in in another tab: Camille's deadline never signs Inès out (BroadcastChannel ${channel ? "available" : "unavailable"})`, async () => {
        if (!channel) vi.stubGlobal("BroadcastChannel", undefined);
        const first = tab();
        await waitFor(() =>
          expect(first.shows("Solde : 340 points")).toBe(true),
        );
        await camilleSignsIn(first.probe.current!, inMs(500));
        await waitFor(() =>
          expect(first.shows("Solde : 340 points")).toBe(true),
        );
        const held = heldSignOut();
        let out!: Promise<unknown>;
        act(() => {
          out = first.probe.current!.signOut(false);
        });
        me = ines();
        const second = tab();
        await waitFor(() =>
          expect(second.shows("Solde : 12 points")).toBe(true),
        );
        await inesSignsIn(second.probe.current!);
        await act(async () => {
          held.resolve(ok({ ended: true }));
          await out;
        });
        await waitFor(() =>
          expect(first.shows("Solde : 12 points")).toBe(true),
        );

        // Camille's deadline passes.
        await wait(800);
        for (const each of [first, second]) {
          expect(each.shows("Solde : 12 points")).toBe(true);
          const session = each.probe.current!.session;
          expect(session.status).toBe("signed-in");
          if (session.status === "signed-in") {
            expect(session.account).toBe(accountOf(INES));
          }
        }
        expect(router.replace).not.toHaveBeenCalled();
      });
    }

    it("her own deadline, her session really over on the server: her data hidden while it is checked, then « expired »", async () => {
      const first = tab();
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      await camilleSignsIn(first.probe.current!, inMs(400));
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      const check = deferred<ReturnType<typeof ok>>();
      api.on("GET", /\/me$/, () => check.promise);
      await wait(600);
      // Due: the timer asks the server, her data is veiled meanwhile.
      expect(first.shows("Solde : 340 points")).toBe(false);
      expect(router.replace).not.toHaveBeenCalled();
      me = null;
      await act(async () => {
        check.resolve(fail("client_hub_unauthenticated", 401));
      });
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith("/espace/connexion"),
      );
      const session = first.probe.current!.session;
      expect(session.status).toBe("signed-out");
      if (session.status === "signed-out")
        expect(session.reason).toBe("expired");
    });

    it("her deadline passes but the server still confirms her (clock skew): she stays, one check only, no loop", async () => {
      const first = tab();
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      await camilleSignsIn(first.probe.current!, inMs(300));
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      const before = mes();
      await wait(600);
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      expect(mes()).toBe(before + 1);
      await wait(600);
      expect(mes()).toBe(before + 1);
      expect(first.probe.current!.session.status).toBe("signed-in");
    });

    it("no answer at her deadline: her data stays hidden with a retry, never an unconfirmed « expired »", async () => {
      const first = tab();
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      await camilleSignsIn(first.probe.current!, inMs(300));
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      api.on("GET", /\/me$/, "network");
      await wait(600);
      expect(first.shows("Solde : 340 points")).toBe(false);
      expect(
        within(first.view.container).getByText(/Impossible de vérifier/),
      ).toBeTruthy();
      expect(first.probe.current!.session.status).toBe("signed-in");
      expect(router.replace).not.toHaveBeenCalled();
    });

    it("A → B → A: Camille's former deadline is not carried over to Inès, nor back to Camille's next session", async () => {
      const first = tab();
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      await camilleSignsIn(first.probe.current!, inMs(500));
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      // Inès, confirmed (signed in from another tab)…
      me = ines();
      await act(async () => {
        first.probe.current!.recheck();
      });
      await waitFor(() => expect(first.shows("Solde : 12 points")).toBe(true));
      // …then Camille again (a new session of hers, its deadline unknown here).
      me = profile(CAMILLE, [MILA, LUMIERE]);
      await act(async () => {
        first.probe.current!.recheck();
      });
      await waitFor(() => expect(first.shows("Solde : 340 points")).toBe(true));
      const before = mes();
      await wait(800);
      expect(mes()).toBe(before);
      expect(first.shows("Solde : 340 points")).toBe(true);
      expect(router.replace).not.toHaveBeenCalled();
    });
  });
});

describe("identity of every answer (X-Client-Hub-Account)", () => {
  const CAMILLE = "camille@exemple.fr";
  const INES = "ines@exemple.fr";
  const ines = () => profile(INES, [business(B1, "Studio Mila", "Inès")]);
  const back = async () => {
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  };

  it("a read served for another account is never shown: who is signed in is checked, then her read starts again", async () => {
    // The first answer was served for Inès (the browser's cookie changed
    // under this tab, then changed back); the next ones for Camille.
    let reads = 0;
    api.on("GET", new RegExp(`${B1}/loyalty$`), () =>
      (reads += 1) === 1
        ? { ...ok(loyalty(12)), account: accountOf(INES) }
        : ok(loyalty(340)),
    );
    inHub(<HubLoyalty businessId={B1} />);
    expect(await screen.findByText("Solde : 340 points")).toBeTruthy();
    expect(screen.queryByText("Solde : 12 points")).toBeNull();
    // One check of who is signed in after the first one, one read again.
    expect(api.to(/\/me$/)).toHaveLength(2);
    expect(reads).toBe(2);
  });

  it("a read served for another account, and /me confirms her: new screens for her, nothing of the first", async () => {
    const entry = (id: string) => ({
      id,
      type: "appointment_completed",
      pointsDelta: 85,
      balanceAfter: 340,
      createdAt: inDays(-12),
      appointmentId: null,
      serviceName: "Pose",
      rewardName: null,
      isReversal: false,
      reversed: false,
    });
    api.on("GET", new RegExp(`${B1}/loyalty/ledger$`), (call) =>
      call.search.get("cursor")
        ? ok({ items: [entry("l9")], nextCursor: null })
        : ok({ items: [entry("l1")], nextCursor: "2" }),
    );
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    // Another tab signed Inès in (no message reached this one): the next
    // page this tab asks for is served for her.
    me = ines();
    api.on("GET", new RegExp(`${B1}/loyalty$`), ok(loyalty(12)));
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les plus anciens" }),
    );
    expect(await screen.findByText("Solde : 12 points")).toBeTruthy();
    expect(screen.queryByText("Solde : 340 points")).toBeNull();
    expect(screen.queryByText(CAMILLE)).toBeNull();
  });

  it("the server keeps naming another account than the confirmed one: an error, never the data, and one check only", async () => {
    api.on("GET", new RegExp(`${B1}/loyalty$`), {
      ...ok(loyalty(12)),
      account: accountOf(INES),
    });
    inHub(<HubLoyalty businessId={B1} />);
    await waitFor(() =>
      expect(api.to(new RegExp(`${B1}/loyalty$`)).length).toBe(2),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByText("Solde : 12 points")).toBeNull();
    expect(api.to(/\/me$/)).toHaveLength(2);
    expect(api.to(new RegExp(`${B1}/loyalty$`))).toHaveLength(2);
  });

  it("an answer naming no account is never shown as data", async () => {
    api.on("GET", new RegExp(`${B1}/loyalty$`), {
      ...ok(loyalty(12)),
      account: null,
    });
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByRole("heading", { name: "Ma fidélité" });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByText("Solde : 12 points")).toBeNull();
  });

  it("a profile naming no account confirms nobody: nothing private is shown", async () => {
    api.on("GET", /\/me$/, { ...ok(me), account: null });
    inHub(<HubHome />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByText(/Bonjour/)).toBeNull();
    expect(screen.queryByText(CAMILLE)).toBeNull();
  });

  it("A → B → A with answers in flight: each one shown only under its own confirmed identity", async () => {
    const heldA = deferred<ReturnType<typeof ok>>();
    api.on("GET", new RegExp(`${B1}/loyalty$`), () => heldA.promise);
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByRole("heading", { name: "Ma fidélité" });

    // B (Inès) signs in elsewhere; her read is held too.
    me = ines();
    const heldB = deferred<ReturnType<typeof ok>>();
    api.on("GET", new RegExp(`${B1}/loyalty$`), () => heldB.promise);
    await back();
    await waitFor(() =>
      expect(api.to(new RegExp(`${B1}/loyalty$`)).length).toBe(2),
    );

    // Then Camille again.
    me = profile(CAMILLE, [MILA, LUMIERE]);
    api.on("GET", new RegExp(`${B1}/loyalty$`), ok(loyalty(340)));
    await back();
    expect(await screen.findByText("Solde : 340 points")).toBeTruthy();

    // Inès's late answer, and Camille's first (an older screen): neither.
    await act(async () => {
      heldB.resolve(ok(loyalty(12)));
      heldA.resolve(ok(loyalty(999)));
    });
    expect(screen.queryByText("Solde : 12 points")).toBeNull();
    expect(screen.queryByText("Solde : 999 points")).toBeNull();
    expect(screen.getByText("Solde : 340 points")).toBeTruthy();
  });

  it("a 401 on a read while someone else is signed in now (no message from the other tab): her screens, not an expiry", async () => {
    const entry = (id: string) => ({
      id,
      type: "appointment_completed",
      pointsDelta: 85,
      balanceAfter: 340,
      createdAt: inDays(-12),
      appointmentId: null,
      serviceName: "Pose",
      rewardName: null,
      isReversal: false,
      reversed: false,
    });
    api.on("GET", new RegExp(`${B1}/loyalty/ledger$`), (call) =>
      call.search.get("cursor")
        ? ok({ items: [entry("l9")], nextCursor: null })
        : ok({ items: [entry("l1")], nextCursor: "2" }),
    );
    inHub(<HubLoyalty businessId={B1} />);
    await screen.findByText("Solde : 340 points");
    // Read under her own sign-in, before the other one takes over.
    const older = await screen.findByRole("button", {
      name: "Afficher les plus anciens",
    });
    me = ines();
    api.on("GET", new RegExp(`${B1}/loyalty/ledger$`), (call) =>
      call.search.get("cursor")
        ? fail("client_hub_unauthenticated", 401)
        : ok({ items: [], nextCursor: null }),
    );
    api.on("GET", new RegExp(`${B1}/loyalty$`), ok(loyalty(12)));
    fireEvent.click(older);
    expect(await screen.findByText("Solde : 12 points")).toBeTruthy();
    expect(screen.queryByText("Solde : 340 points")).toBeNull();
    expect(router.replace).not.toHaveBeenCalledWith("/espace/connexion");
  });

  it("a next page served for another account is never appended", async () => {
    api.on("GET", new RegExp(`${B1}/appointments$`), (call) =>
      call.search.get("cursor")
        ? {
            ...ok({
              items: [appointment("x9", inDays(9), "Soin d'Inès")],
              nextCursor: null,
            }),
            account: accountOf(INES),
          }
        : ok({
            items: [appointment("a1", inDays(3), "Pose cil à cil")],
            nextCursor: "c2",
          }),
    );
    inHub(<HubAppointments businessId={B1} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les suivants" }),
    );
    await waitFor(() => expect(api.to(/\/me$/).length).toBe(2));
    await act(async () => {});
    expect(screen.queryByText("Soin d'Inès")).toBeNull();
    expect(screen.getByText("Pose cil à cil")).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicBusiness, PublicService } from "./api";
import { businessToday } from "./business-time";
import { useBookingFlow } from "./use-booking-flow";

// The booking rules without any presentation: what a future visual universe
// would consume. Only fetch is replaced.

const business = {
  slug: "studio-mila",
  name: "Studio Mila",
  timezone: "Europe/Paris",
  maximumBookingAdvanceDays: 14,
} as PublicBusiness;
const service = {
  id: "30000000-0000-4000-8000-000000000001",
  name: "Pose",
  description: null,
  durationMinutes: 60,
  priceCents: 5000,
  currency: "EUR",
} as PublicService;
const today = businessToday(business.timezone);
const slot = {
  startsAt: `${today}T08:00:00.000Z`,
  endsAt: `${today}T09:00:00.000Z`,
  localStartsAt: `${today}T10:00`,
  localEndsAt: `${today}T11:00`,
};

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

let answerBooking: (response: Response) => void = () => {};
const fetchMock = vi.fn((input: RequestInfo | URL) => {
  const url = String(input);
  if (url === "/api/bookings")
    return new Promise<Response>((done) => (answerBooking = done));
  return Promise.resolve(
    respond({
      data: {
        date: today,
        timezone: business.timezone,
        slots: [slot],
        quote: {
          serviceName: service.name,
          durationMinutes: service.durationMinutes,
          priceCents: service.priceCents,
          currency: "EUR",
          options: [],
        },
      },
    }),
  );
});

beforeEach(() => {
  fetchMock.mockClear();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

async function reviewed() {
  const hook = renderHook(() =>
    useBookingFlow({
      business,
      catalog: {
        currency: "EUR",
        groups: [
          {
            category: null,
            services: [{ ...service, options: [] }],
          },
        ],
      },
    }),
  );
  await act(async () => hook.result.current.actions.chooseService(service.id));
  act(() => hook.result.current.actions.chooseSlot(slot));
  act(() => hook.result.current.actions.changeContact("firstName", "Inès"));
  act(() => hook.result.current.actions.changeContact("email", "i@exemple.fr"));
  act(() => {
    hook.result.current.actions.submitContact();
  });
  expect(hook.result.current.step).toBe("review");
  await waitFor(() => expect(hook.result.current.offer.reading).toBe(false));
  return hook;
}

const bookingCalls = () =>
  fetchMock.mock.calls.filter(([url]) => String(url) === "/api/bookings");

describe("useBookingFlow (presentation-independent)", () => {
  it("one booking request, even when confirm is called twice in the same tick", async () => {
    const { result } = await reviewed();
    act(() => {
      result.current.actions.confirm();
      result.current.actions.confirm();
      result.current.actions.resendPending();
    });
    expect(bookingCalls()).toHaveLength(1);
    await act(async () =>
      answerBooking(
        respond(
          {
            data: {
              booking: {
                appointmentId: "a",
                startsAt: slot.startsAt,
                endsAt: slot.endsAt,
                timezone: business.timezone,
                serviceName: "Pose",
                durationMinutes: 60,
                priceCents: 5000,
                currency: "EUR",
                businessName: "Studio Mila",
                status: "confirmed",
                replayed: false,
              },
            },
          },
          201,
        ),
      ),
    );
    expect(result.current.step).toBe("done");
    expect(result.current.bookedLocal).toBe(slot.localStartsAt);
  });

  it("nothing can be changed while the booking is being sent", async () => {
    const { result } = await reviewed();
    act(() => result.current.actions.confirm());
    act(() => {
      result.current.actions.changeContact("firstName", "Autre");
      result.current.actions.goTo("slot");
      result.current.actions.chooseService(service.id);
    });
    expect(result.current.contact.firstName).toBe("Inès");
    expect(result.current.step).toBe("review");
    expect(result.current.isSending).toBe(true);
  });
});

describe("late answers never replace the quote of her current choice (Codex audit)", () => {
  const withOptions = {
    id: "30000000-0000-4000-8000-0000000000aa",
    name: "Henné",
    description: null,
    durationMinutes: 45,
    priceCents: 3000,
    options: [
      {
        id: "40000000-0000-4000-8000-000000000001",
        question: "Taille",
        required: true,
        choices: [
          {
            id: "50000000-0000-4000-8000-000000000001",
            label: "Fin",
            priceDeltaCents: 0,
            durationDeltaMinutes: 0,
          },
        ],
      },
    ],
  };
  const catalog = {
    currency: "EUR",
    groups: [
      {
        category: null,
        services: [withOptions, { ...service, options: [] }],
      },
    ],
  };

  it("the catalogue read again for A, answered after she chose B, changes nothing of B", async () => {
    let answerCatalog: (response: Response) => void = () => {};
    const availabilityFor: string[] = [];
    globalThis.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/availability")) {
        const id = new URL(url, "http://x").searchParams.get("serviceId")!;
        availabilityFor.push(id);
        // A's options changed on the server: its slots are refused.
        if (id === withOptions.id)
          return Promise.resolve(
            respond({ error: { code: "options_required" } }, 422),
          );
        return Promise.resolve(
          respond({
            data: {
              date: today,
              timezone: business.timezone,
              slots: [slot],
              quote: {
                serviceName: service.name,
                durationMinutes: service.durationMinutes,
                priceCents: service.priceCents,
                currency: "EUR",
                options: [],
              },
            },
          }),
        );
      }
      // The catalogue read again for A: held until released.
      return new Promise<Response>((done) => (answerCatalog = done));
    }) as unknown as typeof fetch;

    const hook = renderHook(() => useBookingFlow({ business, catalog }));
    // A: its slots are refused, its catalogue is read again (held).
    await act(async () =>
      hook.result.current.actions.chooseService(withOptions.id),
    );
    expect(hook.result.current.notice).toBe("options_changed");
    // She leaves A for B before that answer comes back.
    act(() => hook.result.current.actions.goTo("service"));
    await act(async () =>
      hook.result.current.actions.chooseService(service.id),
    );
    expect(hook.result.current.slots).toMatchObject({
      status: "ready",
      quote: { priceCents: 5000 },
    });
    const asked = availabilityFor.length;

    // A's late catalogue arrives.
    await act(async () => {
      answerCatalog(respond({ data: { business, services: [], catalog } }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // B stays chosen, with B's quote; nothing was read again for A.
    expect(hook.result.current.service?.id).toBe(service.id);
    expect(hook.result.current.answers).toEqual({});
    expect(hook.result.current.slots).toMatchObject({
      status: "ready",
      quote: { priceCents: 5000, durationMinutes: 60 },
    });
    expect(availabilityFor.slice(asked)).toEqual([]);
  });
});

describe("a service she approves first", () => {
  const onRequest = {
    ...service,
    options: [],
    requiresApproval: true,
    photoPrompt: "De près",
  };
  const catalog = {
    currency: "EUR",
    groups: [{ category: null, services: [onRequest] }],
  };
  const expiresAt = `${today}T07:00:00.000Z`;
  let answers: (() => Response)[] = [];
  let sent: { url: string; body: BodyInit | null | undefined }[] = [];
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    sent = [];
    answers = [];
    globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "POST") {
        sent.push({ url, body: init.body });
        return Promise.resolve(answers.shift()!());
      }
      return fetchMock(input);
    }) as unknown as typeof fetch;
  });
  const accepted = () =>
    respond(
      {
        data: {
          bookingRequest: {
            id: "r",
            status: "pending",
            businessName: "Studio Mila",
            serviceName: "Pose",
            requestedStartsAt: slot.startsAt,
            requestedDurationMinutes: 60,
            requestedPriceCents: 5000,
            currency: "EUR",
            expiresAt,
            photoCount: 0,
            replayed: false,
          },
        },
      },
      201,
    );

  async function toReview() {
    const hook = renderHook(() =>
      useBookingFlow({ business, catalog, referralCode: "AMIE" } as never),
    );
    const now = () => hook.result.current;
    await act(async () => now().actions.chooseService(service.id));
    act(() => now().actions.chooseSlot(slot));
    expect(now().step).toBe("brief");
    act(() => now().actions.changeBrief("  Un motif simple.  "));
    act(() => now().actions.submitBrief());
    expect(now().step).toBe("contact");
    act(() => now().actions.changeContact("firstName", "Inès"));
    act(() => now().actions.changeContact("email", "i@exemple.fr"));
    act(() => {
      now().actions.submitContact();
    });
    expect(now().step).toBe("review");
    return now;
  }

  it("is asked, never booked: no offer, code or payment goes with it", async () => {
    const now = await toReview();
    answers = [accepted];
    await act(async () => now().actions.confirm());
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe("/api/public/booking-requests");
    const body = JSON.parse(String(sent[0]!.body));
    expect(body).toMatchObject({
      serviceId: service.id,
      projectBrief: "Un motif simple.",
    });
    for (const key of ["quoteRef", "referralCode", "marketingConsent"])
      expect(body).not.toHaveProperty(key);
    expect(now().step).toBe("done");
    expect(now().booking).toBeNull();
    expect(now().asked).toMatchObject({ expiresAt, photosLost: false });
  });

  it("starting over forgets what she explained and asks again", async () => {
    const now = await toReview();
    act(() => now().actions.startOver());
    expect(now().brief).toBe("");
    await act(async () => now().actions.chooseService(service.id));
    act(() => now().actions.chooseSlot(slot));
    expect(now().step).toBe("brief");
  });

  it("a lost answer is sent again as the same request", async () => {
    const now = await toReview();
    answers = [
      () => {
        throw new TypeError("offline");
      },
      accepted,
    ];
    await act(async () => now().actions.confirm());
    expect(now().pending).toBeTruthy();
    await act(async () => now().actions.resendPending());
    const ids = sent.map(({ body }) => JSON.parse(String(body)).requestId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(sent[1]!.url).toBe("/api/public/booking-requests");
    expect(now().asked).toBeTruthy();
  });

  /** The catalogue as it is once the setting has changed. */
  function changedTo(now: Partial<typeof onRequest>) {
    const read = globalThis.fetch;
    globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      init?.method !== "POST" && !String(input).includes("/availability")
        ? Promise.resolve(
            respond({
              data: {
                business,
                catalog: {
                  currency: "EUR",
                  groups: [
                    { category: null, services: [{ ...onRequest, ...now }] },
                  ],
                },
              },
            }),
          )
        : read(input, init),
    ) as unknown as typeof fetch;
  }
  const refusedFor = (fieldErrors: Record<string, string[]>) => () =>
    respond(
      { error: { code: "validation_error", message: "", fieldErrors } },
      422,
    );

  it("no longer on approval meanwhile: the catalogue is read again, nothing is sent twice", async () => {
    const now = await toReview();
    answers = [refusedFor({ serviceId: ["approval_not_required"] })];
    changedTo({ requiresApproval: false });
    await act(async () => now().actions.confirm());
    await waitFor(() => expect(now().step).toBe("review"));
    expect(now().notice).toBe("approval_changed");
    expect(now().toApprove).toBe(false);
    // Only its offer is read since: nothing was booked in its place.
    expect(sent.filter(({ url }) => /book/.test(url))).toHaveLength(1);
  });

  it("photos no longer taken meanwhile: said, and the request can go without", async () => {
    const now = await toReview();
    answers = [refusedFor({ photos: ["Invalide."] }), accepted];
    changedTo({ photoPrompt: null } as never);
    await act(async () => now().actions.confirm());
    await waitFor(() => expect(now().step).toBe("review"));
    expect(now().notice).toBe("photos_closed");
    expect(now().takesPhotos).toBe(false);
    expect(now().brief.trim()).toBe("Un motif simple.");
    await act(async () => now().actions.confirm());
    expect(now().step).toBe("done");
  });

  it("a photo refused while they are still taken: back to the photos, told why", async () => {
    const now = await toReview();
    answers = [refusedFor({ photos: ["Photo 1 : trop lourde."] })];
    changedTo({});
    await act(async () => now().actions.confirm());
    await waitFor(() => expect(now().step).toBe("brief"));
    expect(now().photosError).toBe("Photo 1 : trop lourde.");
  });
});

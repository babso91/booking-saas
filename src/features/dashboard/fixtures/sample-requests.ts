import type { RequestActions } from "@/features/booking-requests/client/request-actions";
import type { BookingRequestDto } from "@/features/booking-requests/schemas/request";

import { sampleInstant } from "./sample-week";

const picture = (a: string, b: string, shape: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h400v400H0z"/>${shape}</svg>`,
  )}`;
const pictures = [
  picture(
    "#d9c3a5",
    "#8d6748",
    '<path d="M60 330 200 70l140 260Z" fill="none" stroke="#3b2a1f" stroke-width="10"/>',
  ),
  picture(
    "#9fb3b8",
    "#33474f",
    '<circle cx="200" cy="200" r="105" fill="none" stroke="#f3ead9" stroke-width="12"/>',
  ),
  picture(
    "#e3d4c8",
    "#a4756c",
    '<path d="M70 200q65-130 130 0t130 0" fill="none" stroke="#40211d" stroke-width="12"/>',
  ),
];

const base = {
  serviceId: "apercu",
  currency: "EUR",
  options: [],
  travel: null,
  projectBrief: null,
  approvedStartsAt: null,
  approvedDurationMinutes: null,
  approvedPriceCents: null,
  proResponseNote: null,
  declineReason: null,
  appointmentId: null,
  photos: [],
};
const person = (firstName: string, lastName: string) => ({
  firstName,
  lastName,
  displayName: `${firstName} ${lastName}`,
  email: `${firstName.toLowerCase()}@example.com`,
  phone: "06 00 00 00 00",
});

const sample: BookingRequestDto[] = [
  {
    ...base,
    id: "demande-1",
    status: "pending",
    serviceName: "Création sur mesure",
    requestedStartsAt: sampleInstant("2026-10-30", "14:00"),
    requestedDurationMinutes: 120,
    requestedPriceCents: 18000,
    client: person("Noah", "Lambert"),
    projectBrief:
      "Bonjour, j’aimerais quelque chose dans l’esprit de la première photo, en plus sobre. C’est pour un cadeau.",
    options: [
      {
        optionId: "taille",
        question: "Taille",
        choiceId: "grande",
        label: "Grand format",
        priceDeltaCents: 3000,
        durationDeltaMinutes: 30,
      },
    ],
    photos: pictures.map((signedUrl, position) => ({
      id: `photo-${position}`,
      storagePath: "",
      mimeType: "image/jpeg" as const,
      sizeBytes: 1,
      position,
      signedUrl,
    })),
    expiresAt: sampleInstant("2026-10-28", "09:30"),
    createdAt: sampleInstant("2026-10-27", "09:30"),
  },
  {
    ...base,
    id: "demande-2",
    status: "pending",
    serviceName: "Séance à domicile",
    requestedStartsAt: sampleInstant("2026-10-27", "18:30"),
    requestedDurationMinutes: 60,
    requestedPriceCents: 6500,
    client: person("Sofia", "Dias"),
    travel: {
      address: "12 Rue des Lilas 75011 Paris",
      postalCode: "75011",
      city: "Paris",
      feeCents: 1000,
    },
    expiresAt: sampleInstant("2026-10-27", "16:20"),
    createdAt: sampleInstant("2026-10-26", "16:20"),
  },
  {
    ...base,
    id: "demande-3",
    status: "approved",
    serviceName: "Création sur mesure",
    requestedStartsAt: sampleInstant("2026-10-28", "10:00"),
    requestedDurationMinutes: 90,
    requestedPriceCents: 15000,
    approvedStartsAt: sampleInstant("2026-10-28", "10:00"),
    approvedDurationMinutes: 105,
    approvedPriceCents: 14000,
    proResponseNote: "Prévoir un quart d’heure de plus.",
    client: person("Lucie", "Perrin"),
    expiresAt: sampleInstant("2026-10-26", "11:00"),
    createdAt: sampleInstant("2026-10-25", "11:00"),
  },
  {
    ...base,
    id: "demande-4",
    status: "expired",
    serviceName: "Séance découverte",
    requestedStartsAt: sampleInstant("2026-10-26", "17:00"),
    requestedDurationMinutes: 45,
    requestedPriceCents: 4000,
    client: person("Karim", "Benali"),
    expiresAt: sampleInstant("2026-10-24", "17:00"),
    createdAt: sampleInstant("2026-10-23", "17:00"),
  },
];

/** Invented requests that can be answered; nothing leaves the page. */
export function sampleRequests(some = true) {
  let requests = some ? sample : [];
  const change = (id: string, patch: Partial<BookingRequestDto>) => {
    requests = requests.map((item) =>
      item.id === id ? { ...item, ...patch } : item,
    );
  };
  const actions: RequestActions = {
    listBookingRequestsAction: async () => ({ ok: true, data: requests }),
    approveBookingRequestAction: async (input) => {
      const sent = input as {
        bookingRequestId: string;
        durationMinutes: number;
        priceCents: number;
        proResponseNote?: string;
      };
      const asked = requests.find(({ id }) => id === sent.bookingRequestId)!;
      change(asked.id, {
        status: "approved",
        approvedStartsAt: asked.requestedStartsAt,
        approvedDurationMinutes: sent.durationMinutes,
        approvedPriceCents: sent.priceCents,
        proResponseNote: sent.proResponseNote ?? null,
        appointmentId: "apercu",
      });
      return {
        ok: true,
        data: {
          bookingRequestId: asked.id,
          appointmentId: "apercu",
          startsAt: asked.requestedStartsAt,
          endsAt: asked.requestedStartsAt,
          durationMinutes: sent.durationMinutes,
          priceCents: sent.priceCents,
        },
      };
    },
    declineBookingRequestAction: async (input) => {
      const { bookingRequestId, reason } = input as {
        bookingRequestId: string;
        reason?: string;
      };
      change(bookingRequestId, {
        status: "declined",
        declineReason: reason ?? null,
      });
      return { ok: true, data: { bookingRequestId, status: "declined" } };
    },
  };
  return { actions, list: () => requests };
}

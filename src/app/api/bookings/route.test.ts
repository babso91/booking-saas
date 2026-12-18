import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  createPublicBookingMock,
  getPublicBusinessMock,
  getPublicTravelConfigMock,
  attachAppointmentTravelDetailsMock,
  serviceRowMock,
  appointmentRowMock,
} = vi.hoisted(() => ({
  createPublicBookingMock: vi.fn(),
  getPublicBusinessMock: vi.fn(),
  getPublicTravelConfigMock: vi.fn(),
  attachAppointmentTravelDetailsMock: vi.fn(),
  serviceRowMock: vi.fn(),
  appointmentRowMock: vi.fn(),
}));

vi.mock("@/lib/client-identity", () => ({
  trustedClientIp: () => "203.0.113.42",
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            table === "appointments" ? appointmentRowMock() : serviceRowMock(),
        }),
      }),
    }),
  }),
}));

vi.mock("@/features/appointments/data/public-booking", () => ({
  createPublicBooking: (...args: unknown[]) => createPublicBookingMock(...args),
}));

vi.mock("@/features/businesses/data/public-business", () => ({
  getPublicBusiness: (...args: unknown[]) => getPublicBusinessMock(...args),
}));

vi.mock("@/features/travel-zones/data/travel", () => ({
  getPublicTravelConfig: (...args: unknown[]) =>
    getPublicTravelConfigMock(...args),
  attachAppointmentTravelDetails: (...args: unknown[]) =>
    attachAppointmentTravelDetailsMock(...args),
}));

vi.mock("@/features/calendar/data/outbound-kick", () => ({
  kickCalendarOutbound: vi.fn(),
}));

vi.mock("@/features/notifications/data/kick", () => ({
  kickEmailOutbox: vi.fn(),
}));

vi.mock("@/features/marketing-consent/data", () => ({
  requestBookingConsent: vi.fn(),
}));

vi.mock("@/features/loyalty/growth/data", () => ({
  claimReferral: vi.fn(),
}));

import { POST } from "./route";

const MOBILE_SERVICE_ID = "30000000-0000-4000-8000-000000000001";
const STUDIO_SERVICE_ID = "30000000-0000-4000-8000-000000000002";
const REQUEST_ID = "40000000-0000-4000-8000-000000000001";

function postJson(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

const BASE_BODY = {
  slug: "maison-alma",
  serviceId: MOBILE_SERVICE_ID,
  // Thursday 2026-12-17 14:00 Paris (UTC+1)
  startsAt: "2026-12-17T13:00:00.000Z",
  firstName: "Camille",
  email: "camille@example.test",
  requestId: REQUEST_ID,
};

const BOOKING_RESULT = {
  appointmentId: "50000000-0000-4000-8000-000000000001",
  startsAt: BASE_BODY.startsAt,
  endsAt: "2026-12-17T14:00:00.000Z",
  timezone: "Europe/Paris",
  serviceName: "Pose gel complète",
  durationMinutes: 60,
  priceCents: 6500,
  options: [],
  currency: "EUR",
  businessName: "Maison Alma",
  status: "confirmed" as const,
  replayed: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  getPublicBusinessMock.mockResolvedValue({
    slug: "maison-alma",
    name: "Maison Alma",
    timezone: "Europe/Paris",
  });
  createPublicBookingMock.mockResolvedValue(BOOKING_RESULT);
  attachAppointmentTravelDetailsMock.mockResolvedValue(undefined);
  serviceRowMock.mockResolvedValue({ data: { is_mobile: false }, error: null });
  appointmentRowMock.mockResolvedValue({
    data: { service_address: null },
    error: null,
  });
});

describe("POST /api/bookings — LOT 3 server travel guarantees", () => {
  it("refuses (400) a mobile service without an address when travel mode is enabled, before calling createPublicBooking", async () => {
    getPublicTravelConfigMock.mockResolvedValue({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1000,
      requireAccessNotes: false,
      zones: [],
      mobileServiceIds: [MOBILE_SERVICE_ID],
    });

    const response = await postJson(BASE_BODY);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("validation_error");
    expect(body.error.fieldErrors.travel[0]).toMatch(
      /adresse est obligatoire/i,
    );
    expect(createPublicBookingMock).not.toHaveBeenCalled();
    expect(attachAppointmentTravelDetailsMock).not.toHaveBeenCalled();
  });

  it("refuses (400) a mobile service when requireAccessNotes is true and accessNotes is empty", async () => {
    getPublicTravelConfigMock.mockResolvedValue({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1000,
      requireAccessNotes: true,
      zones: [],
      mobileServiceIds: [MOBILE_SERVICE_ID],
    });

    const response = await postJson({
      ...BASE_BODY,
      travel: {
        address: "14 Rue de Nemours, 35000 Rennes",
        postalCode: "35000",
        city: "Rennes",
      },
    });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("validation_error");
    expect(body.error.fieldErrors.travel[0]).toMatch(/consignes d’accès/i);
    expect(createPublicBookingMock).not.toHaveBeenCalled();
  });

  it("refuses (400) an address outside the configured tour zones for that weekday", async () => {
    // 2026-12-17 is a Thursday (weekday 4); zone only allows 35000 on Thursday and 35200 on Tuesday
    getPublicTravelConfigMock.mockResolvedValue({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1000,
      requireAccessNotes: false,
      zones: [
        {
          id: "z-thu",
          weekday: 4,
          label: "Rennes Centre",
          postalCodes: ["35000"],
        },
        {
          id: "z-tue",
          weekday: 2,
          label: "Rennes Sud",
          postalCodes: ["35200"],
        },
      ],
      mobileServiceIds: [MOBILE_SERVICE_ID],
    });

    const response = await postJson({
      ...BASE_BODY,
      travel: {
        address: "5 Avenue Henri Fréville, 35200 Rennes",
        postalCode: "35200",
        city: "Rennes",
      },
    });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("validation_error");
    expect(body.error.fieldErrors.travel[0]).toMatch(/mardi/i);
    expect(createPublicBookingMock).not.toHaveBeenCalled();
  });

  it("allows an in-studio service without an address even when travel mode is enabled", async () => {
    getPublicTravelConfigMock.mockResolvedValue({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1000,
      requireAccessNotes: true,
      zones: [],
      mobileServiceIds: [MOBILE_SERVICE_ID],
    });
    serviceRowMock.mockResolvedValue({
      data: { is_mobile: false },
      error: null,
    });

    const response = await postJson({
      ...BASE_BODY,
      serviceId: STUDIO_SERVICE_ID,
    });

    expect(response.status).toBe(201);
    expect(createPublicBookingMock).toHaveBeenCalledTimes(1);
    expect(attachAppointmentTravelDetailsMock).not.toHaveBeenCalled();
  });

  it("ignores a stray travel payload on an in-studio service (no zone rejection, no address/fee attached)", async () => {
    getPublicTravelConfigMock.mockResolvedValue({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1000,
      requireAccessNotes: true,
      zones: [
        {
          id: "z-thu",
          weekday: 4,
          label: "Rennes Centre",
          postalCodes: ["35000"],
        },
      ],
      mobileServiceIds: [MOBILE_SERVICE_ID],
    });
    serviceRowMock.mockResolvedValue({
      data: { is_mobile: false },
      error: null,
    });

    const response = await postJson({
      ...BASE_BODY,
      serviceId: STUDIO_SERVICE_ID,
      travel: {
        address: "5 Avenue Henri Fréville, 35200 Rennes",
        postalCode: "35200",
        city: "Rennes",
      },
    });

    expect(response.status).toBe(201);
    expect(createPublicBookingMock).toHaveBeenCalledTimes(1);
    expect(getPublicBusinessMock).not.toHaveBeenCalled();
    expect(attachAppointmentTravelDetailsMock).not.toHaveBeenCalled();
  });

  it("creates the booking and attaches travel details for a valid mobile booking", async () => {
    getPublicTravelConfigMock.mockResolvedValue({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1000,
      requireAccessNotes: true,
      zones: [
        {
          id: "z-thu",
          weekday: 4,
          label: "Rennes Centre",
          postalCodes: ["35000"],
        },
      ],
      mobileServiceIds: [MOBILE_SERVICE_ID],
    });

    const travel = {
      address: "14 Rue de Nemours, 35000 Rennes",
      postalCode: "35000",
      city: "Rennes",
      lat: 48.1106,
      lng: -1.68,
      accessNotes: "Interphone Martin, 3e étage",
    };

    const response = await postJson({
      ...BASE_BODY,
      travel,
    });

    expect(response.status).toBe(201);
    expect(createPublicBookingMock).toHaveBeenCalledTimes(1);
    expect(attachAppointmentTravelDetailsMock).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_RESULT.appointmentId,
      travel,
    );
  });

  it("attaches travel details on a replayed mobile booking when the first attempt failed before saving service_address", async () => {
    getPublicTravelConfigMock.mockResolvedValue({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1000,
      requireAccessNotes: false,
      zones: [],
      mobileServiceIds: [MOBILE_SERVICE_ID],
    });

    const travel = {
      address: "14 Rue de Nemours, 35000 Rennes",
      postalCode: "35000",
      city: "Rennes",
      lat: 48.1106,
      lng: -1.68,
    };

    createPublicBookingMock
      .mockResolvedValueOnce({ ...BOOKING_RESULT, replayed: false })
      .mockResolvedValueOnce({ ...BOOKING_RESULT, replayed: true });
    attachAppointmentTravelDetailsMock
      .mockRejectedValueOnce(new Error("transient attach failure"))
      .mockResolvedValueOnce(undefined);
    appointmentRowMock.mockResolvedValueOnce({
      data: { service_address: null },
      error: null,
    });

    const firstResponse = await postJson({ ...BASE_BODY, travel });
    expect(firstResponse.status).toBe(500);
    expect(attachAppointmentTravelDetailsMock).toHaveBeenCalledTimes(1);

    const retryResponse = await postJson({ ...BASE_BODY, travel });
    expect(retryResponse.status).toBe(200);
    expect(appointmentRowMock).toHaveBeenCalledTimes(1);
    expect(attachAppointmentTravelDetailsMock).toHaveBeenCalledTimes(2);
    expect(attachAppointmentTravelDetailsMock).toHaveBeenLastCalledWith(
      expect.anything(),
      BOOKING_RESULT.appointmentId,
      travel,
    );
  });

  it("does not re-attach travel details on a replayed mobile booking when service_address is already saved", async () => {
    getPublicTravelConfigMock.mockResolvedValue({
      enabled: true,
      travelBufferMinutes: 15,
      arrivalWindowMinutes: 30,
      travelFeeCents: 1000,
      requireAccessNotes: false,
      zones: [],
      mobileServiceIds: [MOBILE_SERVICE_ID],
    });

    const travel = {
      address: "14 Rue de Nemours, 35000 Rennes",
      postalCode: "35000",
      city: "Rennes",
    };

    createPublicBookingMock.mockResolvedValueOnce({
      ...BOOKING_RESULT,
      replayed: true,
    });
    appointmentRowMock.mockResolvedValueOnce({
      data: { service_address: travel.address },
      error: null,
    });

    const response = await postJson({ ...BASE_BODY, travel });
    expect(response.status).toBe(200);
    expect(appointmentRowMock).toHaveBeenCalledTimes(1);
    expect(attachAppointmentTravelDetailsMock).not.toHaveBeenCalled();
  });
});

import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import {
  bookingClient,
  createBusiness,
  createProfessional,
  createService,
  dateInDays,
  db,
  everyDay,
  randomIp,
  setWeeklyHours,
  type Professional,
  type TestBusiness,
} from "./support/fixtures";
import type { Json } from "@/types/database.generated";

// Manual approval and project photos are chosen per service by the owner and
// enforced by the database (20261226100000_module_choices), not by the screen.

const DATE = dateInDays(21);
let owner: Professional;
let pro: TestBusiness;
let approval: string;
let direct: string;
let hour = 9;

function slot() {
  return `${DATE}T${String(hour++).padStart(2, "0")}:00:00+01:00`;
}

function book(serviceId: string) {
  const requestId = randomUUID();
  return bookingClient().rpc("create_public_booking", {
    p_slug: pro.slug,
    p_service_id: serviceId,
    p_starts_at: slot(),
    p_first_name: "Inès",
    p_email: `ines-${requestId}@example.test`,
    p_request_id: requestId,
    p_client_ip: randomIp(),
  });
}

function request(serviceId: string, photos: Json[] = []) {
  const requestId = randomUUID();
  return bookingClient().rpc("create_booking_request", {
    p_booking: {
      slug: pro.slug,
      serviceId,
      startsAt: slot(),
      firstName: "Inès",
      email: `ines-${requestId}@example.test`,
      requestId,
    },
    p_brief: "",
    p_photos: photos,
    p_client_ip: randomIp(),
  });
}

const photo = () => ({
  storage_path: `${pro.id}/${randomUUID()}.jpg`,
  mime_type: "image/jpeg",
  size_bytes: 1000,
});

async function set(serviceId: string, columns: string) {
  await db.query(`update public.services set ${columns} where id = $1`, [
    serviceId,
  ]);
}

beforeAll(async () => {
  owner = await createProfessional("module-choices-owner");
  pro = await createBusiness(owner.userId, {
    settings: { slot_interval_minutes: 60, buffer_minutes: 0 },
  });
  await setWeeklyHours(pro.id, everyDay(["08:00", "22:00"]));
  approval = await createService(pro.id, {
    name: "Sur devis",
    durationMinutes: 60,
  });
  direct = await createService(pro.id, { name: "Direct", durationMinutes: 60 });
  await set(approval, "requires_approval = true");
});

describe("manual approval", () => {
  it("refuses a direct booking of a service that requires approval", async () => {
    const { error } = await book(approval);
    expect(error).toMatchObject({
      message: "approval_required",
      hint: "serviceId",
    });
    const { rows } = await db.query(
      "select 1 from public.appointments where service_id = $1",
      [approval],
    );
    expect(rows).toHaveLength(0);
  });

  it("takes requests only for services that require approval", async () => {
    expect((await request(approval)).error).toBeNull();
    expect((await request(direct)).error).toMatchObject({
      message: "approval_not_required",
    });
    expect((await book(direct)).error).toBeNull();
  });

  it("turned off: direct booking again, a pending request is still approved", async () => {
    const pending = await request(approval);
    expect(pending.error).toBeNull();
    await set(approval, "requires_approval = false");
    try {
      expect((await book(approval)).error).toBeNull();
      const approved = await owner.client.rpc("approve_booking_request", {
        p_business_id: pro.id,
        p_booking_request_id: (pending.data as { id: string }).id,
      });
      expect(approved.error).toBeNull();
      const { rows } = await db.query<{ status: string }>(
        "select status from public.booking_requests where id = $1",
        [(pending.data as { id: string }).id],
      );
      expect(rows[0]!.status).toBe("approved");
    } finally {
      await set(approval, "requires_approval = true");
    }
  });
});

describe("project photos", () => {
  it("are accepted only where the owner asks for them", async () => {
    const refused = await request(approval, [photo()]);
    expect(refused.error).toMatchObject({
      message: "photos_not_allowed",
      hint: "photos",
    });
    await set(approval, "allow_photo_upload = true");
    expect((await request(approval, [photo()])).error).toBeNull();
    expect((await request(approval)).error).toBeNull();
  });
});

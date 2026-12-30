import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import {
  bookingClient,
  createBusiness,
  createProfessional,
  createService,
  anonClient,
  db,
} from "./support/fixtures";

const admin = bookingClient();

/** Claims until this account comes: the file shares its database. */
async function claimed(account: string) {
  for (;;) {
    const { data } = await admin.rpc("client_payout_claim").throwOnError();
    if (!data) return null;
    if ((data as { account: string }).account === account)
      return data as { held: number; unheard: string[] };
  }
}

it("holds the money of visits to come and of refunds, once a day", async () => {
  const owner = await createProfessional("payouts");
  const { id } = await createBusiness(owner.userId, { timezone: "UTC" });
  const serviceId = await createService(id);
  const account = "acct_" + randomUUID().replaceAll("-", "");
  await db.query("insert into private.connect_accounts values ($1,$2,true)", [
    id,
    account,
  ]);
  const { rows: clients } = await db.query(
    "insert into public.clients(business_id,first_name) values($1,'Lou') returning id",
    [id],
  );
  let hour = 0;
  // A refund in review: the shared queue would send any other to the next file.
  /** A deposit of `amount`, for a visit ending `ends` hours from now. */
  const deposit = async (
    amount: number,
    ends: number,
    {
      status = "confirmed",
      state = "confirmed",
      refund = null as number | null,
    } = {},
  ) => {
    hour += 1;
    const { rows } = await db.query(
      `insert into public.appointments(business_id,client_id,service_id,starts_at,ends_at,status,service_name_snapshot,price_cents_snapshot,duration_minutes_snapshot,buffer_minutes_snapshot)
       values($1,$2,$3,now()+make_interval(hours=>$4-1),now()+make_interval(hours=>$4),$5,'Soin',6500,60,0) returning id`,
      [id, clients[0].id, serviceId, ends, status],
    );
    await db.query(
      `insert into private.client_checkouts(business_id,service_id,request_id,fingerprint,network_key,account_id,rule,total,amount,occupied,expires_at,state,intent,appointment_id,refund_amount,fee_state)
       values($1,$2,gen_random_uuid(),'f','n',$3,'{"mode":"deposit","label":"acompte"}',6500,$4,tstzrange(now(),now()+interval '1 hour'),now(),$5,$6,$7,$8,case when $5='refund_due' then 'review' end)`,
      [id, serviceId, account, amount, state, "pi_" + hour, rows[0].id, refund],
    );
    return rows[0].id as string;
  };
  await deposit(1000, 48); // to come: held
  await deposit(200, -48); // over: free
  await deposit(400, 72, { status: "cancelled" }); // kept after a late cancellation: free
  await deposit(3000, 96, {
    status: "cancelled",
    state: "refund_due",
    refund: 1500,
  });
  await deposit(700, -72, { state: "refunded" });
  const { rows: past } = await db.query(
    "select id from public.appointments where business_id=$1 and ends_at<now() limit 1",
    [id],
  );
  await db.query(
    `insert into private.client_balance_payments(business_id,appointment_id,account_id,amount,livemode,state)
     values($1,$2,$3,5000,false,'paid'),($1,$2,$3,60,false,'review'),($1,$2,$3,90,false,'pending')`,
    [id, past[0].id, account],
  );

  await deposit(1800, 24, { state: "expired" }); // given up, or its event lost

  expect(await claimed(account)).toMatchObject({
    held: 1000 + 1500 + 60,
    unheard: ["pi_" + hour],
  });
  expect(await claimed(account)).toBeNull();
  await db.query(
    "update private.connect_accounts set checked_at=now()-interval '21 hours' where account_id=$1",
    [account],
  );
  expect((await claimed(account))?.held).toBe(2560);
});

it("is the server's alone", async () => {
  const owner = await createProfessional("payouts-role");
  for (const client of [anonClient(), owner.client])
    expect((await client.rpc("client_payout_claim")).error?.code).toBe("42501");
});

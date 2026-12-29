"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  fingerprintOf,
  requestKeyFor,
  type RequestKey,
} from "@/features/agenda/client/request-id";
import type {
  PublicCatalog,
  PublicCatalogService,
} from "@/features/catalog/model";
import { evaluatePostalCodeForWeekday } from "@/features/travel-zones/lib/travel-matching";
import type {
  PublicTravelConfigDto,
  ServiceAddressInput,
} from "@/features/travel-zones/schemas/travel";

import {
  fetchAvailability,
  fetchPaymentPolicy,
  fetchPublicBusiness,
  postBooking,
  type Booking,
  type BookingCommand,
  type BookingError,
  type PaymentPolicy,
  type PublicBusiness,
  type Quote,
  type Slot,
} from "./api";
import {
  clearBookingDraft,
  readBookingDraft,
  writeBookingDraft,
  type BookingDraft,
} from "./booking-draft";
import { addDays, businessToday, wallDate } from "./business-time";
import {
  canonicalContact,
  checkContact,
  EMPTY_CONTACT,
  serverContactErrors,
  type Contact,
  type ContactField,
} from "./contact";
import {
  clearPendingBooking,
  parsePendingBooking,
  pendingBookingSnapshot,
  subscribePendingBooking,
  writePendingBooking,
  type PendingBooking,
} from "./pending-booking";
import { cleanAddress } from "./card-fields";
import { amountOf } from "./payment-terms";
import { useOffer } from "./use-offer";
import { usePayment } from "./use-payment";

// The public booking journey, as state and actions only: no markup, no
// styles. Any presentation (today's functional page, a future branded
// mini-site) renders this state and calls these actions; the rules live
// here once:
//
// - Only what the backend returns is offered: active services, and the
//   real slots of one civil day in the business time zone. Nothing bookable
//   is computed in the browser. A read that is no longer the latest (another
//   day or service chosen meanwhile) is dropped.
// - One request id per booking content (service, slot, contact). Resending
//   the same content reuses it, so a retry after a lost answer is answered
//   with the booking already made (`replayed`), never a second one; changed
//   content gets a new one. The request is kept for the tab from the moment
//   it is sent until its answer is read (pending-booking.ts): an answer lost
//   on the way is offered back after a reload or the back button, and
//   resent exactly.
// - While an earlier request is unconfirmed, a booking with other content
//   waits until the customer resends or abandons it: two bookings never
//   result from a doubt.
// - idempotency_conflict is never retried with a new id automatically: a
//   new request is the customer's explicit choice.
// - An offer or a code (use-offer.ts) is read once she reviews: its total is
//   then the price everywhere, sent with its reference.
// - A service with a payment rule never goes through /api/bookings: her card
//   is asked first (use-payment.ts), and the same refusals lead to the same
//   steps.
// - Success is only shown from the backend's answer, which is authoritative.
// - Options (docs/CATALOG_CONTRACT.md § 8, § 10): her catalogue is shown as
//   the server projects it (get_public_catalog). A required group starts on
//   its first answer (the server never picks one), an optional one on none.
//   Every change of answers reads the slots again, with the quote they are
//   for: price and duration are always the server's, never added up here.
//   Every booking sends the quote she saw (expected*), with or without
//   options: if the server comes to another, nothing is booked
//   (quote_changed) and the new quote is shown before she confirms again.
//   An answer for a choice she has left since (another service, answer or
//   day) never applies.

export type BookingStep =
  | "service"
  | "options"
  | "slot"
  | "address"
  | "contact"
  | "review"
  | "payment"
  | "done";

export type TravelAddressErrors = {
  address?: string;
  accessNotes?: string;
};

/** Pure civil-date weekday (0 = Sunday .. 6 = Saturday), timezone-independent. */
export function weekdayOfLocalDate(localDate: string): number {
  const [year, month, day] = localDate.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay();
}

function validateTravelAddress(
  value: Partial<ServiceAddressInput>,
  forSlot: Pick<Slot, "localStartsAt">,
  config: PublicTravelConfigDto,
):
  | { ok: true; travel: ServiceAddressInput }
  | { ok: false; errors: TravelAddressErrors; outOfZone?: boolean } {
  const errors: TravelAddressErrors = {};
  const address = value.address?.trim() ?? "";
  const postalCode = value.postalCode?.trim() ?? "";
  const city = value.city?.trim() ?? "";
  const accessNotes = value.accessNotes?.trim() ?? "";

  if (address.length < 4 || !/^[0-9]{5}$/.test(postalCode) || !city) {
    errors.address = "Sélectionnez votre adresse dans la liste proposée.";
  }

  if (config.requireAccessNotes && !accessNotes) {
    errors.accessNotes =
      "Indiquez vos consignes d’accès (digicode, étage, interphone…).";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const weekday = weekdayOfLocalDate(wallDate(forSlot.localStartsAt));
  const zoneCheck = evaluatePostalCodeForWeekday(
    postalCode,
    weekday,
    config.zones,
  );
  if (!zoneCheck.allowed) {
    return { ok: false, errors: {}, outOfZone: true };
  }

  return {
    ok: true,
    travel: {
      address,
      postalCode,
      city,
      ...(typeof value.lat === "number" ? { lat: value.lat } : {}),
      ...(typeof value.lng === "number" ? { lng: value.lng } : {}),
      ...(accessNotes ? { accessNotes } : {}),
    },
  };
}

/** A service of her catalogue, with the catalogue's currency. */
export type BookableService = PublicCatalogService & { currency: string };

export type SlotsState =
  | { status: "idle" }
  | { status: "loading"; date: string }
  | { status: "ready"; date: string; slots: Slot[]; quote: Quote }
  | { status: "error"; date: string; error: BookingError };

/** Her answer to each group of the chosen service (null: none). */
export type Answers = Record<string, string | null>;

export type SubmitState =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "failed"; error: BookingError };

/** Why the journey came back to an earlier step. */
export type FlowNotice =
  | "slot_unavailable"
  | "service_unavailable"
  /** An answer was withdrawn or a group became required: chosen again. */
  | "options_changed"
  /** The price or duration changed since it was shown: shown again. */
  | "quote_changed"
  /** The offer she was shown is used up: the price without it is shown. */
  | "promotion_exhausted"
  /** A payment is asked since she arrived: shown, then accepted. */
  | "payment_required"
  /** Her booking in progress, taken back after a reload or a closed sheet. */
  | "resumed"
  | null;

/** Answers that say for sure nothing was booked by this request. */
const DEFINITE = new Set<BookingError["code"]>([
  "slot_unavailable",
  "service_not_found",
  "business_not_found",
  "validation_error",
  "rate_limited",
  "idempotency_conflict",
  "options_required",
  "option_choice_unavailable",
  "quote_changed",
  "promotion_exhausted",
  "payment_required",
]);

/** What she paid, or the card she left, with her booking. */
export type Paid = { policy: PaymentPolicy; amountCents: number };

/** Every service of the catalogue, in its order. */
export const servicesOf = (catalog: PublicCatalog): BookableService[] =>
  catalog.groups.flatMap((group) =>
    group.services.map((service) => ({
      ...service,
      currency: catalog.currency,
    })),
  );

/**
 * Her answers for this service: those still valid kept; a required group
 * without one starts on its first answer, an optional one on none.
 */
export function answersFor(
  service: Pick<PublicCatalogService, "options">,
  kept: Answers = {},
): Answers {
  return Object.fromEntries(
    service.options.map((option) => {
      const previous = kept[option.id];
      const valid = option.choices.some((choice) => choice.id === previous);
      return [
        option.id,
        valid ? previous! : option.required ? option.choices[0]!.id : null,
      ];
    }),
  );
}

/** The answers as the server takes them: one id per answered group. */
export const choiceIdsOf = (
  service: Pick<PublicCatalogService, "options">,
  answers: Answers,
) =>
  service.options
    .map((option) => answers[option.id])
    .filter((id): id is string => typeof id === "string");

/** `?parrainage=…`: the link a customer shares from her space. */
function referralFromLink() {
  if (typeof window === "undefined") return null;
  const code = new URLSearchParams(window.location.search).get("parrainage");
  return code && /^[A-Za-z0-9_-]{22}$/.test(code) ? code : null;
}

export function useBookingFlow({
  business,
  catalog: initialCatalog,
  travelConfig = null,
  cardKey = null,
  preview = false,
  initialDate,
}: {
  business: PublicBusiness;
  preview?: boolean;
  /**
   * The day to open on (her next slot, shown on her site): kept only
   * between today and her booking horizon, otherwise today.
   */
  initialDate?: string;
  /** As get_public_catalog projects it: the only source of what is offered. */
  catalog: PublicCatalog;
  /** Public home-visit settings & mobile service ids (get_public_travel_config). */
  travelConfig?: PublicTravelConfigDto | null;
  /** Stripe's public key; without it, a service with a payment rule waits. */
  cardKey?: string | null;
}) {
  const slug = business.slug;
  const [catalog, setCatalog] = useState(initialCatalog);
  const services = useMemo(() => servicesOf(catalog), [catalog]);
  const [step, setStep] = useState<BookingStep>("service");
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  // The business-local date by the server's clock; the device's only as a
  // fallback (a page rendered before the server answered it).
  const [today] = useState(
    () => business.today ?? businessToday(business.timezone),
  );
  const [date, setDate] = useState(() =>
    initialDate &&
    initialDate >= today &&
    initialDate <= addDays(today, business.maximumBookingAdvanceDays)
      ? initialDate
      : today,
  );
  const [slots, setSlots] = useState<SlotsState>({ status: "idle" });
  const [slot, setSlot] = useState<Slot | null>(null);
  /** The quote shown with the chosen slot: what she agrees to. */
  const [slotQuote, setSlotQuote] = useState<Quote | null>(null);
  const [contact, setContact] = useState<Contact>(EMPTY_CONTACT);
  const [contactErrors, setContactErrors] = useState<
    Partial<Record<ContactField, string>>
  >({});
  const [travelAddress, setTravelAddress] = useState<
    Partial<ServiceAddressInput>
  >({});
  const [travelErrors, setTravelErrors] = useState<TravelAddressErrors>({});
  const [submit, setSubmit] = useState<SubmitState>({ status: "idle" });
  const [booking, setBooking] = useState<Booking | null>(null);
  /** The slot that was sent, with its wall clock (availability's). */
  const [bookedSlot, setBookedSlot] = useState<{
    startsAt: string;
    localStartsAt: string;
  } | null>(null);
  const [notice, setNotice] = useState<FlowNotice>(null);
  /** The business page no longer exists (or no longer takes bookings). */
  const [gone, setGone] = useState(false);
  /** Her booking in progress in this tab, as it was on arrival (point 67). */
  const [draft] = useState<BookingDraft | null>(() =>
    preview ? null : readBookingDraft(slug),
  );

  const raw = useSyncExternalStore(
    subscribePendingBooking,
    () => (preview ? null : pendingBookingSnapshot(slug)),
    () => null,
  );
  const pending = useMemo(() => parsePendingBooking(slug, raw), [slug, raw]);

  const reads = useRef(0);
  const readAbort = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const alive = useRef(true);
  /** The id of the last content sent (kept while the content is). */
  const lastKey = useRef<RequestKey | null>(null);
  /** Her answers as last rendered (read by answers that come back later). */
  const latestAnswers = useRef<Answers>({});
  useEffect(() => {
    latestAnswers.current = answers;
  });

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      reads.current += 1;
      readAbort.current?.abort();
    };
  }, []);

  const [paid, setPaid] = useState<Paid | null>(null);
  const payment = usePayment({
    slug,
    lock: sending,
    onConfirmed: (held, appointmentId) => {
      clearBookingDraft(slug);
      const { quote, command: sent } = held;
      setBooking({
        appointmentId,
        startsAt: sent.startsAt,
        endsAt: new Date(
          Date.parse(sent.startsAt) + quote.durationMinutes * 60_000,
        ).toISOString(),
        timezone: business.timezone,
        serviceName: quote.serviceName,
        durationMinutes: quote.durationMinutes,
        priceCents: quote.priceCents,
        options: quote.options,
        currency: quote.currency,
        businessName: business.name,
        status: "confirmed",
        replayed: false,
      });
      setBookedSlot({
        startsAt: sent.startsAt,
        localStartsAt: held.localStartsAt,
      });
      setPaid({ policy: held.policy, amountCents: held.amountCents });
      setStep("done");
    },
  });
  useEffect(cleanAddress, []);

  // What this service asks to be booked. Unread or unreadable, the booking
  // goes on: the server refuses it then (payment_required), never silently.
  const [rule, setRule] = useState<{
    serviceId: string;
    policy: PaymentPolicy | null;
  } | null>(null);
  const [ruleReads, setRuleReads] = useState(0);
  useEffect(() => {
    if (preview || !serviceId) return;
    let current = true;
    void fetchPaymentPolicy(slug, serviceId).then((result) => {
      if (!current || !result.ok) return;
      const read = result.data;
      setRule({
        serviceId,
        policy:
          read.mode === "deposit" || read.mode === "card_hold" ? read : null,
      });
    });
    return () => {
      current = false;
    };
  }, [preview, slug, serviceId, ruleReads]);
  const policy = rule?.serviceId === serviceId ? (rule?.policy ?? null) : null;
  // An offer of the list is taken in one tap: neither a payment nor an
  // address can be asked there, so those services do not propose it.
  // shortcut: a service on approval is not told apart (no screen turns that
  // on, and it cannot be booked online either), until its request flow exists.
  const waitlistOpen =
    business.waitlistEnabled &&
    (preview || (rule?.serviceId === serviceId && !rule?.policy)) &&
    !(
      travelConfig?.enabled &&
      travelConfig.mobileServiceIds?.includes(serviceId ?? "")
    );
  const [acceptedTerms, setAcceptedTerms] = useState<string | null>(null);

  const service = services.find((item) => item.id === serviceId) ?? null;
  const isMobileService = Boolean(
    travelConfig?.enabled &&
    service &&
    (travelConfig.mobileServiceIds ?? []).includes(service.id),
  );

  // Her choices, kept in this tab as she goes (Higani point 67): taken
  // back if the page reloads or her booking sheet closes by accident.
  // Nothing chosen (on arrival, started over, after another booking): no
  // draft, written after any write still pending from before.
  useEffect(() => {
    if (preview) return;
    if (!serviceId) return clearBookingDraft(slug);
    if (step === "done") return;
    writeBookingDraft(slug, {
      serviceId,
      answers,
      date,
      startsAt: slot?.startsAt ?? null,
      step: step === "payment" ? "review" : step,
      contact,
      ...(Object.keys(travelAddress).length > 0 ? { travelAddress } : {}),
      savedAt: Date.now(),
    });
  }, [
    preview,
    slug,
    serviceId,
    answers,
    date,
    slot,
    step,
    contact,
    travelAddress,
  ]);
  /** Civil days that can be asked for: today to the booking horizon. */
  const days = useMemo(
    () =>
      Array.from(
        { length: Math.max(1, business.maximumBookingAdvanceDays + 1) },
        (_, index) => addDays(today, index),
      ),
    [today, business.maximumBookingAdvanceDays],
  );

  const choiceIds = service ? choiceIdsOf(service, answers) : [];
  const hasOptions = (service?.options.length ?? 0) > 0;
  const validatedTravel =
    isMobileService && slot && travelConfig
      ? validateTravelAddress(travelAddress, slot, travelConfig)
      : null;
  const [referralCode] = useState(referralFromLink);
  const offer = useOffer({
    slug,
    target:
      step === "review" && !preview && service && slot && slotQuote
        ? {
            serviceId: service.id,
            optionChoiceIds: choiceIds,
            startsAt: slot.startsAt,
          }
        : null,
    // Booked meanwhile by herself, or held for her to pay: the slot would
    // look taken, and the price she agreed to must not move.
    frozen:
      pending !== null ||
      submit.status === "sending" ||
      (payment.held !== null &&
        payment.held.command.startsAt === slot?.startsAt),
    onSlotGone: () => {
      if (!command || !slot) return;
      backToSlots(command, slot.localStartsAt);
      setNotice("slot_unavailable");
    },
    onChanged: () => setNotice("quote_changed"),
  });
  /** An offer that leaves less than the deposit asked cannot be paid online. */
  const reduced =
    offer.quote &&
    slotQuote &&
    (policy === null ||
      amountOf(policy, offer.quote.totalCents) !== null ||
      amountOf(policy, slotQuote.priceCents) === null)
      ? offer.quote
      : null;
  /** What she agrees to: the slot's quote, at the reduced price if any. */
  const agreed: Quote | null =
    slotQuote && reduced
      ? { ...slotQuote, priceCents: reduced.totalCents }
      : slotQuote;
  const command: BookingCommand | null =
    service && slot && agreed
      ? {
          slug,
          serviceId: service.id,
          startsAt: slot.startsAt,
          ...canonicalContact(contact),
          ...(hasOptions ? { optionChoiceIds: choiceIds } : {}),
          // What she accepted, always: with or without options, a price or
          // a duration that changed since is refused by the server
          // (quote_changed), never booked silently. A request already
          // pending from before is resent as it was (resendPending).
          expectedPriceCents: agreed.priceCents,
          expectedDurationMinutes: agreed.durationMinutes,
          ...(reduced ? { quoteRef: reduced.quoteRef } : {}),
          ...(referralCode ? { referralCode } : {}),
          ...(validatedTravel?.ok ? { travel: validatedTravel.travel } : {}),
        }
      : null;
  const fingerprint = command ? fingerprintOf(command) : null;
  const isSending =
    submit.status === "sending" ||
    payment.phase === "opening" ||
    payment.phase === "leaving" ||
    payment.phase === "paying";
  /** The amount asked for the price she sees; what she accepts is both. */
  const priceShown =
    agreed?.priceCents ??
    (slots.status === "ready" ? slots.quote.priceCents : null);
  const amountCents =
    policy && priceShown !== null ? amountOf(policy, priceShown) : null;
  const terms = policy ? `${policy.revision}:${amountCents}` : null;
  const accepted = terms !== null && acceptedTerms === terms;
  /**
   * Asked, but not possible here yet: no card fields, a rule that does not
   * fit this price, or a home visit (its address is not taken by the
   * checkout on every server yet).
   */
  const paymentBlocked =
    policy !== null &&
    (!cardKey ||
      isMobileService ||
      (priceShown !== null && amountCents === null));
  /** An earlier request is unconfirmed and differs from the booking shown. */
  const blockedByPending =
    pending !== null &&
    !isSending &&
    fingerprint !== null &&
    pending.key.fingerprint !== fingerprint;

  /**
   * The slots of a day for these answers, with their quote. `then`: what
   * to do with that answer once it is the latest (a refused quote).
   */
  function loadSlots(
    forService: string,
    forDate: string,
    forChoices: string[],
    then?: (slots: Slot[], quote: Quote) => void,
  ) {
    const read = (reads.current += 1);
    readAbort.current?.abort();
    const controller = new AbortController();
    readAbort.current = controller;
    setSlots({ status: "loading", date: forDate });
    void fetchAvailability(
      slug,
      forService,
      forDate,
      forChoices,
      controller.signal,
    ).then((result) => {
      // Only the latest read applies (another day, service or answer since).
      if (!alive.current || read !== reads.current) return;
      if (result.ok) {
        setSlots({
          status: "ready",
          date: forDate,
          slots: result.data.slots,
          quote: result.data.quote,
        });
        then?.(result.data.slots, result.data.quote);
      } else if (result.error.code === "service_not_found") {
        serviceGone();
      } else if (result.error.code === "business_not_found") {
        setGone(true);
      } else if (
        result.error.code === "options_required" ||
        result.error.code === "option_choice_unavailable"
      ) {
        optionsChanged(forService);
      } else {
        setSlots({ status: "error", date: forDate, error: result.error });
      }
    });
  }

  /** The chosen service is no longer offered: the list is read again. */
  function serviceGone() {
    reads.current += 1;
    readAbort.current?.abort();
    setServiceId(null);
    setAnswers({});
    setSlot(null);
    setSlotQuote(null);
    setSlots({ status: "idle" });
    setNotice("service_unavailable");
    setStep("service");
    void fetchPublicBusiness(slug).then((result) => {
      if (!alive.current) return;
      if (result.ok) setCatalog(result.data.catalog);
      else if (result.error.code === "business_not_found") setGone(true);
    });
  }

  /**
   * Its options changed since they were read (an answer withdrawn, a group
   * now required): the catalogue is read again, her still valid answers
   * kept, and she chooses again. Nothing is picked for her silently: the
   * step shows what changed before she goes on.
   */
  function optionsChanged(forService: string) {
    const read = (reads.current += 1);
    readAbort.current?.abort();
    setSlot(null);
    setSlotQuote(null);
    setSlots({ status: "idle" });
    setNotice("options_changed");
    setStep("options");
    void fetchPublicBusiness(slug).then((result) => {
      if (!alive.current) return;
      if (!result.ok) {
        if (result.error.code === "business_not_found") setGone(true);
        return;
      }
      // She chose another service, answer or day meanwhile: this late
      // answer is for a choice she left, and must not replace its quote.
      if (read !== reads.current) return;
      setCatalog(result.data.catalog);
      const fresh = servicesOf(result.data.catalog).find(
        (item) => item.id === forService,
      );
      if (!fresh) return serviceGone();
      // Her answers as they are when the catalogue comes back.
      const next = answersFor(fresh, latestAnswers.current);
      setAnswers(next);
      loadSlots(forService, date, choiceIdsOf(fresh, next));
    });
  }

  /**
   * After a new read of her day: the slot she had chosen stays chosen when
   * it is still offered, with the quote it has now (shown again on the
   * review before she confirms); otherwise she chooses another.
   */
  function keepSlot(kept: Slot | null) {
    return (fresh: Slot[], quote: Quote) => {
      const same = kept
        ? fresh.find((item) => item.startsAt === kept.startsAt)
        : undefined;
      setSlot(same ?? null);
      setSlotQuote(same ? quote : null);
    };
  }

  /** Her details already given and valid: they are not asked again. */
  function afterSlot(chosenSlot: Slot) {
    if (isMobileService && travelConfig) {
      const check = validateTravelAddress(
        travelAddress,
        chosenSlot,
        travelConfig,
      );
      if (!check.ok) {
        setTravelErrors({});
        setStep("address");
        return;
      }
    }
    if (
      Object.keys(checkContact(contact, business.requireClientPhone)).length > 0
    ) {
      setStep("contact");
      return;
    }
    setSubmit({ status: "idle" });
    setStep("review");
  }

  function chooseService(id: string) {
    const chosen = services.find((item) => item.id === id);
    if (sending.current || !chosen) return;
    // The same service chosen again (back from the list): her answers and
    // her slot are kept, as long as they are still valid.
    const same = id === serviceId;
    const next = answersFor(chosen, same ? answers : {});
    setServiceId(id);
    setAnswers(next);
    setSlot(null);
    setSlotQuote(null);
    setNotice(null);
    setStep(chosen.options.length > 0 ? "options" : "slot");
    loadSlots(
      id,
      date,
      choiceIdsOf(chosen, next),
      same ? keepSlot(slot) : undefined,
    );
  }

  /** Her answer to one group (null: none, for an optional one). */
  function chooseAnswer(optionId: string, choiceId: string | null) {
    if (sending.current || !service) return;
    const option = service.options.find((item) => item.id === optionId);
    if (!option) return;
    if (choiceId === null && option.required) return;
    if (choiceId && !option.choices.some((choice) => choice.id === choiceId))
      return;
    const next = { ...answers, [optionId]: choiceId };
    setAnswers(next);
    setSlot(null);
    setSlotQuote(null);
    setNotice(null);
    // The duration changes with the answers: the slots too. Her slot stays
    // chosen if it still fits.
    loadSlots(service.id, date, choiceIdsOf(service, next), keepSlot(slot));
  }

  /** On to the slots, once the quote of these answers is known. */
  function submitOptions() {
    if (sending.current || !service || slots.status !== "ready") return;
    setNotice(null);
    setStep("slot");
  }

  function chooseDate(next: string) {
    if (sending.current || !service || !days.includes(next)) return;
    setDate(next);
    setSlot(null);
    setSlotQuote(null);
    loadSlots(service.id, next, choiceIds);
  }

  function refreshSlots() {
    if (service) loadSlots(service.id, date, choiceIds);
  }

  function chooseSlot(next: Slot) {
    if (sending.current || slots.status !== "ready") return;
    setSlot(next);
    setSlotQuote(slots.quote);
    setNotice(null);
    afterSlot(next);
  }

  function chooseCalendarSlot(day: string, startsAt: string) {
    if (sending.current || !service || !days.includes(day)) return;
    const instant = Date.parse(startsAt);
    if (!Number.isFinite(instant)) return;
    setDate(day);
    setSlot(null);
    setSlotQuote(null);
    setNotice(null);
    loadSlots(service.id, day, choiceIds, (fresh, quote) => {
      const match = fresh.find((item) => Date.parse(item.startsAt) === instant);
      if (!match) {
        setNotice("slot_unavailable");
        return;
      }
      setSlot(match);
      setSlotQuote(quote);
      afterSlot(match);
    });
  }

  function changeTravelAddress(next: Partial<ServiceAddressInput>) {
    if (sending.current) return;
    setTravelAddress(next);
    setTravelErrors({});
  }

  /** Validates the home address against the chosen day's tour zones. */
  function submitAddress(): boolean {
    if (sending.current || !slot || !travelConfig) return false;
    const check = validateTravelAddress(travelAddress, slot, travelConfig);
    if (!check.ok) {
      setTravelErrors(check.errors);
      return false;
    }
    setTravelErrors({});
    settleResumed();
    if (
      Object.keys(checkContact(contact, business.requireClientPhone)).length > 0
    ) {
      setStep("contact");
    } else {
      setSubmit({ status: "idle" });
      setStep("review");
    }
    return true;
  }

  function changeContact(field: ContactField, value: string) {
    // Locked while sending: what is sent is what was reviewed.
    if (sending.current) return;
    setContact((current) => ({ ...current, [field]: value }));
    setContactErrors((current) => ({ ...current, [field]: undefined }));
  }

  /** Whether the details are valid (then on to the review). */
  function submitContact(): boolean {
    if (sending.current) return false;
    const errors = checkContact(contact, business.requireClientPhone);
    setContactErrors(errors);
    if (Object.keys(errors).length > 0) return false;
    setSubmit({ status: "idle" });
    settleResumed();
    setStep("review");
    return true;
  }

  /** The « taken back » note has been read once she moves on. */
  function settleResumed() {
    setNotice((current) => (current === "resumed" ? null : current));
  }

  /**
   * Her booking in progress taken back (point 67): her details always;
   * with `whole`, her service, answers and day too, then her slot if it
   * is still offered (read again, with its quote), on the step she was
   * at. Nothing is booked: she still confirms. False when there is none.
   */
  function resume(whole: boolean): boolean {
    if (!draft) return false;
    setContact(draft.contact);
    if (draft.travelAddress) setTravelAddress(draft.travelAddress);
    if (!whole || draft.step === "service") return true;
    const chosen = services.find((item) => item.id === draft.serviceId);
    if (!chosen) return true;
    const next = answersFor(chosen, draft.answers);
    const day = days.includes(draft.date) ? draft.date : date;
    const chosenIsMobile = Boolean(
      travelConfig?.enabled &&
      (travelConfig.mobileServiceIds ?? []).includes(chosen.id),
    );
    setServiceId(chosen.id);
    setAnswers(next);
    setDate(day);
    setNotice("resumed");
    const onOptions = draft.step === "options" && chosen.options.length > 0;
    setStep(onOptions ? "options" : "slot");
    const target = draft.step;
    const startsAt = draft.startsAt;
    loadSlots(
      chosen.id,
      day,
      choiceIdsOf(chosen, next),
      startsAt &&
        (target === "address" || target === "contact" || target === "review")
        ? (fresh, quote) => {
            const same = fresh.find((item) => item.startsAt === startsAt);
            // Taken meanwhile: she chooses another on that day.
            if (!same) return;
            setSlot(same);
            setSlotQuote(quote);
            const addressOk =
              !chosenIsMobile ||
              !travelConfig ||
              validateTravelAddress(
                draft.travelAddress ?? {},
                same,
                travelConfig,
              ).ok;
            if (!addressOk || target === "address") {
              setStep(chosenIsMobile ? "address" : "contact");
              return;
            }
            setStep(
              target === "review" &&
                Object.keys(
                  checkContact(draft.contact, business.requireClientPhone),
                ).length === 0
                ? "review"
                : "contact",
            );
          }
        : undefined,
    );
    return true;
  }

  /** Starts again from her services, by her choice (her details kept). */
  function startOver() {
    if (sending.current) return;
    reads.current += 1;
    readAbort.current?.abort();
    setServiceId(null);
    setAnswers({});
    setSlot(null);
    setSlotQuote(null);
    setSlots({ status: "idle" });
    setNotice(null);
    setStep("service");
  }

  /** Back to an earlier step (never while a booking is being sent). */
  function goTo(target: Exclude<BookingStep, "payment" | "done">) {
    if (sending.current) return;
    if ((target === "slot" || target === "options") && !service) return;
    if (target === "options" && !hasOptions) return;
    if (target === "address" && (!slot || !isMobileService)) return;
    if ((target === "contact" || target === "review") && !slot) return;
    if (target === "service") {
      reads.current += 1;
      readAbort.current?.abort();
    }
    settleResumed();
    if (step === "payment") payment.leave();
    setStep(target);
    if (target === "slot" || target === "options") refreshSlots();
  }

  /** Books what was reviewed (or resends the same unconfirmed request). */
  function confirm() {
    if (!command || !fingerprint || offer.reading || offer.applying) return;
    if (pending && pending.key.fingerprint !== fingerprint) return;
    if (pending) void send(pending);
    else if (policy) void openPayment();
    else
      void send({
        command,
        key: requestKeyFor(lastKey.current, fingerprint),
        localStartsAt: slot!.localStartsAt,
      });
  }

  /** Holds the slot, then asks her card; her terms accepted first. */
  async function openPayment() {
    if (!command || !slot || !agreed || !policy || amountCents === null) return;
    if (!accepted || paymentBlocked || sending.current) return;
    setSubmit({ status: "idle" });
    setNotice(null);
    const error = await payment.open({
      fingerprint: fingerprintOf({ command, terms }),
      command,
      localStartsAt: slot.localStartsAt,
      quote: agreed,
      policy,
      amountCents,
    });
    if (!alive.current) return;
    if (error) refused(error, command, slot.localStartsAt);
    else setStep("payment");
  }

  /** The payment she had left: its card fields again. */
  async function resumePayment() {
    if (await payment.resume()) setStep("payment");
  }

  /** On arrival: her card had been sent, its answer comes first. */
  function takeBackPayment() {
    if (preview || !payment.takeBack()) return false;
    setStep("payment");
    return true;
  }

  /** She leaves the slot held for her: it is free again, for her too. */
  async function leaveHeldSlot() {
    const left = await payment.giveUp();
    if (!alive.current) return;
    if (left === "sent") setStep("payment");
    else if (left === "free" && step === "slot") refreshSlots();
  }

  /** Another slot, whether hers ran out or she changed her mind. */
  async function chooseSlotAgain() {
    const { held, phase } = payment;
    if (!held) return startOver();
    const left = await payment.giveUp();
    if (!alive.current || left === "sent") return;
    // Out of time, it goes by itself whatever the answer.
    if (left === "kept" && phase === "expired") payment.forget();
    backToSlots(held.command, held.localStartsAt);
  }

  /** After a payment that booked nothing: from the start, by her choice. */
  function leavePayment() {
    payment.forget();
    startOver();
  }

  /** Resends the unconfirmed request exactly (same body, same id). */
  function resendPending() {
    if (pending) void send(pending);
  }

  /** Forgets the unconfirmed request, on the customer's explicit choice. */
  function abandonPending() {
    if (sending.current) return;
    clearPendingBooking(slug);
    lastKey.current = null;
    setSubmit({ status: "idle" });
  }

  /** After idempotency_conflict: a new request, by explicit choice only. */
  function sendAsNew() {
    if (!command || !fingerprint || !slot || pending) return;
    if (policy) {
      payment.forget();
      return void openPayment();
    }
    void send({
      command,
      key: { fingerprint, id: crypto.randomUUID() },
      localStartsAt: slot.localStartsAt,
    });
  }

  /** Another booking from the confirmation (the details are kept). */
  function restart() {
    if (sending.current) return;
    lastKey.current = null;
    setBooking(null);
    setPaid(null);
    setBookedSlot(null);
    setServiceId(null);
    setAnswers({});
    setSlot(null);
    setSlotQuote(null);
    setSlots({ status: "idle" });
    setSubmit({ status: "idle" });
    setNotice(null);
    setStep("service");
  }

  /**
   * Higani point 43: in a preview, the journey to its end, made of what is
   * on screen. Nothing is sent nor kept, so there is nothing to undo.
   */
  function simulate() {
    if (!service || !slot || !slotQuote) return;
    setBooking({
      appointmentId: "simulation",
      startsAt: slot.startsAt,
      endsAt: new Date(
        Date.parse(slot.startsAt) + slotQuote.durationMinutes * 60_000,
      ).toISOString(),
      timezone: business.timezone,
      serviceName: service.name,
      durationMinutes: slotQuote.durationMinutes,
      priceCents: slotQuote.priceCents,
      options: slotQuote.options,
      currency: slotQuote.currency,
      businessName: business.name,
      status: "confirmed",
      replayed: false,
    });
    setBookedSlot(slot);
    setStep("done");
  }

  async function send(request: PendingBooking) {
    if (sending.current) return;
    if (preview) return simulate();
    const { command: sent, key } = request;
    sending.current = true;
    lastKey.current = key;
    // Kept until the answer is read: a lost one is offered back.
    writePendingBooking(slug, request);
    setSubmit({ status: "sending" });
    const result = await postBooking(sent, key.id);
    sending.current = false;
    // Left meanwhile: the request stays pending, offered back on return.
    if (!alive.current) return;

    if (result.ok) {
      clearPendingBooking(slug);
      clearBookingDraft(slug);
      lastKey.current = null;
      setBooking(result.data.booking);
      setBookedSlot({
        startsAt: sent.startsAt,
        localStartsAt: request.localStartsAt,
      });
      setSubmit({ status: "idle" });
      setStep("done");
      return;
    }

    const error = result.error;
    // Anything else may have booked: kept, to be resent with the same id.
    if (DEFINITE.has(error.code)) clearPendingBooking(slug);
    refused(error, sent, request.localStartsAt);
  }

  /** Back to the slots of that day, read again; details kept. */
  function backToSlots(sent: BookingCommand, localStartsAt: string) {
    const day = wallDate(localStartsAt);
    const onDay = days.includes(day) ? day : date;
    restoreContact(sent);
    restoreSelection(sent);
    setSlot(null);
    setSlotQuote(null);
    setDate(onDay);
    setNotice(null);
    setSubmit({ status: "idle" });
    setStep("slot");
    loadSlots(sent.serviceId, onDay, sent.optionChoiceIds ?? []);
  }

  /** What a refusal leads to, whether booking or holding to pay. */
  function refused(
    error: BookingError,
    sent: BookingCommand,
    localStartsAt: string,
  ) {
    switch (error.code) {
      case "slot_unavailable":
        payment.forget();
        backToSlots(sent, localStartsAt);
        setNotice("slot_unavailable");
        return;
      case "options_required":
      case "option_choice_unavailable":
        restoreContact(sent);
        restoreSelection(sent);
        setSubmit({ status: "idle" });
        optionsChanged(sent.serviceId);
        return;
      case "payment_required":
      case "promotion_exhausted":
      case "quote_changed": {
        // Read the quote again for the same answers and day. Same slot
        // still offered: the review shows the new price and duration
        // before she confirms again; otherwise she chooses another slot.
        const day = wallDate(localStartsAt);
        const onDay = days.includes(day) ? day : date;
        restoreContact(sent);
        restoreSelection(sent);
        setSubmit({ status: "idle" });
        setNotice(error.code);
        offer.drop();
        // The payment rule may be what changed: read again too.
        setRuleReads((reads) => reads + 1);
        setSlot(null);
        setSlotQuote(null);
        setDate(onDay);
        setStep("slot");
        loadSlots(
          sent.serviceId,
          onDay,
          sent.optionChoiceIds ?? [],
          (fresh, quote) => {
            const same = fresh.find((item) => item.startsAt === sent.startsAt);
            if (!same) return;
            setSlot(same);
            setSlotQuote(quote);
            setStep("review");
          },
        );
        return;
      }
      case "service_not_found":
        restoreContact(sent);
        setSubmit({ status: "idle" });
        serviceGone();
        return;
      case "business_not_found":
        setGone(true);
        return;
      case "validation_error": {
        if (error.fieldErrors?.travel?.length) {
          restoreContact(sent);
          restoreSelection(sent);
          if (sent.travel) setTravelAddress(sent.travel);
          setTravelErrors({ address: error.fieldErrors.travel[0] });
          setSubmit({ status: "idle" });
          setStep("address");
          return;
        }
        const errors = serverContactErrors(error.fieldErrors, sent.phone);
        if (Object.keys(errors).length > 0) {
          restoreContact(sent);
          setContactErrors(errors);
          setSubmit({ status: "idle" });
          setStep("contact");
          return;
        }
        setSubmit({ status: "failed", error });
        return;
      }
      default:
        setSubmit({ status: "failed", error });
    }
  }

  /**
   * The service and answers of a sent request back in the flow: after the
   * page was left and the request resent, nothing is chosen in this render
   * (Codex review of #50: a refusal then left her without a booking step).
   */
  function restoreSelection(sent: BookingCommand) {
    setServiceId(sent.serviceId);
    const sentService = services.find((item) => item.id === sent.serviceId);
    if (!sentService) return;
    const chosen = new Set(sent.optionChoiceIds ?? []);
    const kept: Answers = {};
    for (const option of sentService.options) {
      const choice = option.choices.find((item) => chosen.has(item.id));
      if (choice) kept[option.id] = choice.id;
    }
    const next = answersFor(sentService, kept);
    latestAnswers.current = next;
    setAnswers(next);
  }

  /** The details of a sent request back in the form (it is what was sent). */
  function restoreContact(sent: BookingCommand) {
    setContact({
      firstName: sent.firstName,
      lastName: sent.lastName ?? "",
      email: sent.email,
      phone: sent.phone ?? "",
    });
  }

  // Her steps: "options" only when the service has some; "address" only for mobile services.
  const steps: Exclude<BookingStep, "done">[] = [
    "service",
    ...(hasOptions ? (["options"] as const) : []),
    "slot",
    ...(isMobileService ? (["address"] as const) : []),
    "contact",
    "review",
    ...(policy || step === "payment" ? (["payment"] as const) : []),
  ];

  return {
    business,
    catalog,
    travelConfig,
    isMobileService,
    /** She can ask to be told when a slot of this service is freed. */
    waitlistOpen,
    services,
    step,
    /** Where a step is in her journey (1-based), and how many there are. */
    stepNumber: (of: Exclude<BookingStep, "done">) => steps.indexOf(of) + 1,
    stepCount: steps.length,
    /** What is left after a step, in order (point 65). */
    stepsAfter: (of: Exclude<BookingStep, "done">) =>
      steps.slice(steps.indexOf(of) + 1),
    /** A booking in progress was kept in this tab (point 67). */
    draftServiceId: draft?.serviceId ?? null,
    service,
    answers,
    /** The quote of the chosen slot: what the review shows and sends. */
    slotQuote: agreed,
    /** An offer or a code, for the slot she reviews. */
    offer: {
      reduced,
      /** The price without it. */
      fullCents: slotQuote?.priceCents ?? null,
      reading: offer.reading,
      applying: offer.applying,
      code: reduced ? offer.code : null,
      codeError:
        offer.code && !reduced
          ? `Le code ${offer.code} ne peut pas être utilisé avec le paiement en ligne de cette prestation.`
          : offer.codeError,
    },
    today,
    days,
    date,
    slots,
    slot,
    travelAddress,
    travelErrors,
    contact,
    contactErrors,
    submit,
    isSending,
    booking,
    /**
     * The booked slot's wall clock, when the booking is still at the slot
     * that was sent (otherwise the business changed its time since).
     */
    bookedLocal:
      booking && bookedSlot?.startsAt === booking.startsAt
        ? bookedSlot.localStartsAt
        : null,
    notice,
    gone,
    /** An unconfirmed request of this page and tab, if any. */
    pending: isSending ? null : pending,
    blockedByPending,
    /** What is asked to book this service (null: nothing, booked as usual). */
    policy,
    /** That amount for the price shown (null until the price is known). */
    amountCents,
    accepted,
    paymentBlocked,
    cardKey,
    payment,
    /** What was paid (or the card left) for the booking just made. */
    paid,
    actions: {
      accept: (yes: boolean) => setAcceptedTerms(yes ? terms : null),
      resumePayment: () => void resumePayment(),
      takeBackPayment,
      chooseSlotAgain: () => void chooseSlotAgain(),
      leaveHeldSlot: () => void leaveHeldSlot(),
      leavePayment,
      chooseService,
      chooseAnswer,
      submitOptions,
      chooseDate,
      refreshSlots,
      chooseSlot,
      chooseCalendarSlot,
      changeTravelAddress,
      submitAddress,
      changeContact,
      submitContact,
      goTo,
      applyCode: offer.applyCode,
      removeCode: offer.removeCode,
      confirm,
      resendPending,
      abandonPending,
      sendAsNew,
      restart,
      resume,
      startOver,
    },
  };
}

export type BookingFlow = ReturnType<typeof useBookingFlow>;

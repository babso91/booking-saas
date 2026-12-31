import {
  AppException,
  appErrorMessages,
  type AppErrorCode,
} from "@/lib/errors";

type DatabaseError = {
  code?: string;
  message?: string;
  hint?: string | null;
};

// Error messages raised on purpose by our SQL functions (see migrations).
const domainMessages: Record<string, AppErrorCode> = {
  business_not_found: "business_not_found",
  service_not_found: "service_not_found",
  payment_required: "payment_required",
  booking_paused: "booking_paused",
  checkout_closed: "slot_unavailable",
  connect_unavailable: "booking_unavailable",
  slot_unavailable: "slot_unavailable",
  schedule_conflict: "schedule_conflict",
  appointment_not_found: "appointment_not_found",
  client_not_found: "client_not_found",
  stale_client: "stale_client",
  phone_suggestion_stale: "phone_suggestion_stale",
  client_has_upcoming_appointments: "client_has_upcoming_appointments",
  client_erasure_busy: "client_erasure_busy",
  client_erased: "client_erased",
  note_not_found: "note_not_found",
  client_note_deleted: "note_deleted",
  stale_note: "stale_note",
  service_unavailable: "service_unavailable",
  stale_service: "stale_service",
  stale_site_draft: "stale_site_draft",
  site_not_found: "site_not_found",
  site_not_published: "site_not_published",
  site_version_not_found: "site_version_not_found",
  site_asset_unavailable: "site_asset_unavailable",
  email_image_unavailable: "email_image_unavailable",
  site_asset_in_use: "site_asset_in_use",
  site_photo_not_found: "site_photo_not_found",
  site_photo_revoked: "site_photo_revoked",
  site_photo_unsupported: "site_photo_unsupported",
  site_photo_too_large: "site_photo_too_large",
  invalid_site_config: "validation_error",
  category_not_found: "category_not_found",
  stale_category: "stale_category",
  options_required: "options_required",
  options_incomplete: "options_incomplete",
  price_too_high: "validation_error",
  option_choice_unavailable: "option_choice_unavailable",
  quote_changed: "quote_changed",
  invalid_options: "validation_error",
  option_not_found: "validation_error",
  duration_too_long: "validation_error",
  invalid_category_order: "validation_error",
  stale_business_hours: "stale_business_hours",
  stale_appointment: "stale_appointment",
  stale_payment: "stale_payment",
  invalid_status_transition: "invalid_status_transition",
  appointment_not_editable: "appointment_not_editable",
  idempotency_conflict: "idempotency_conflict",
  atelier_access_expired: "atelier_access_expired",
  atelier_quote_changed: "atelier_quote_changed",
  atelier_out_of_scope: "atelier_out_of_scope",
  atelier_revision_limit_reached: "atelier_revision_limit_reached",
  rate_limited: "rate_limited",
  forbidden: "forbidden",
  unauthenticated: "unauthenticated",
  already_onboarded: "already_onboarded",
  beta_invitation_required: "beta_invitation_required",
  slug_taken: "slug_taken",
  slug_reserved: "slug_reserved",
  invalid_input: "validation_error",
  invalid_timezone: "validation_error",
  invalid_first_name: "validation_error",
  invalid_last_name: "validation_error",
  invalid_email: "validation_error",
  invalid_phone: "validation_error",
  phone_required: "validation_error",
  invalid_starts_at: "validation_error",
  // Modules the owner chose per service (20261226100000_module_choices).
  approval_required: "validation_error",
  booking_request_not_found: "booking_request_not_found",
  booking_request_expired: "booking_request_expired",
  booking_request_already_decided: "booking_request_already_decided",
  booking_request_terms_changed: "booking_request_terms_changed",
  booking_request_held: "booking_request_held",
  approval_not_required: "validation_error",
  photos_not_allowed: "validation_error",
  travel_address_required: "validation_error",
  invalid_service_address: "validation_error",
  invalid_service_postal_code: "validation_error",
  travel_zone_unavailable_for_day: "validation_error",
  invalid_hours: "validation_error",
  invalid_service_order: "validation_error",
  invalid_preferences: "validation_error",
  context_changed: "context_changed",
  calendar_not_connected: "calendar_not_connected",
  calendar_not_found: "calendar_not_found",
  calendar_not_selectable: "calendar_not_selectable",
  calendar_disconnect_in_progress: "calendar_disconnect_in_progress",
  oauth_state_invalid: "oauth_state_invalid",
  oauth_state_expired: "oauth_state_invalid",
  calendar_refresh_token_missing: "calendar_reauth_required",
  calendar_reauth_required: "calendar_reauth_required",
  calendar_write_authorization_required:
    "calendar_write_authorization_required",
  stale_loyalty_program: "stale_loyalty_program",
  loyalty_program_inactive: "loyalty_program_inactive",
  reward_not_found: "reward_not_found",
  reward_unavailable: "reward_unavailable",
  stale_reward: "stale_reward",
  insufficient_points: "insufficient_points",
  redemption_not_found: "redemption_not_found",
  invalid_redemption_transition: "invalid_redemption_transition",
  loyalty_entry_not_found: "loyalty_entry_not_found",
  loyalty_entry_not_reversible: "loyalty_entry_not_reversible",
  client_hub_unauthenticated: "client_hub_unauthenticated",
  client_hub_not_found: "client_hub_not_found",
  client_hub_email_required: "client_hub_email_required",
  policy_cutoff_passed: "policy_cutoff_passed",
  policy_unavailable: "policy_unavailable",
  waitlist_unavailable: "waitlist_unavailable",
  waitlist_request_not_found: "waitlist_request_not_found",
  waitlist_offer_not_found: "waitlist_offer_not_found",
  offer_expired: "offer_expired",
  offer_unavailable: "offer_unavailable",
  stale_offer: "stale_offer",
  version_conflict: "version_conflict",
  last_owner: "last_owner",
  upcoming_appointments: "upcoming_appointments",
  permission_denied: "permission_denied",
  role_unavailable: "role_unavailable",
  access_exists: "access_exists",
  team_limit_reached: "team_limit_reached",
  invitation_invalid: "invitation_invalid",
  invitation_email_mismatch: "invitation_email_mismatch",
  already_member: "already_member",
  not_found: "not_found",
  form_expired: "form_expired",
  form_revoked: "form_revoked",
  stale_form: "stale_form",
  field_required: "field_required",
  invalid_template: "invalid_template",
  form_already_submitted: "form_already_submitted",
  form_already_assigned: "form_already_assigned",
  form_limit_reached: "form_limit_reached",
  too_many_occurrences: "too_many_occurrences",
  export_expired: "export_expired",
  export_in_progress: "export_in_progress",
  export_not_found: "not_found",
  calendar_conflict: "calendar_conflict",
  series_stale: "series_stale",
  closure_stale: "closure_stale",
  closure_conflict: "closure_conflict",
  too_many_appointments: "too_many_appointments",
  invitation_password_required: "invitation_password_required",
  unsubscribe_link_invalid: "unsubscribe_link_invalid",
  consent_link_invalid: "consent_link_invalid",
  consent_direct_only: "consent_direct_only",
  consent_text_conflict: "consent_text_conflict",
  consent_text_not_draft: "consent_text_not_draft",
  consent_text_changed: "consent_text_changed",
  unsubscribe_undo_unavailable: "unsubscribe_undo_unavailable",
  estimate_stale: "estimate_stale",
  quota_exceeded: "quota_exceeded",
  campaign_not_found: "campaign_not_found",
  campaign_closed: "campaign_closed",
  referral_unavailable: "referral_unavailable",
  coupon_refused: "coupon_refused",
  promotion_exhausted: "promotion_exhausted",
  coupon_code_taken: "coupon_code_taken",
  promotion_not_found: "promotion_not_found",
  quote_expired: "quote_expired",
  billing_state_changed: "billing_state_changed",
  promo_unavailable: "promo_unavailable",
  domain_taken: "domain_taken",
  domain_generation_changed: "domain_generation_changed",
  domain_unavailable: "domain_unavailable",
};

// SQLSTATE classes produced by constraints and RLS.
const sqlStateCodes: Record<string, AppErrorCode> = {
  "42501": "forbidden", // insufficient privilege / RLS violation
  "23P01": "conflict", // exclusion constraint
  "23505": "conflict", // unique violation
  "23503": "conflict", // foreign key violation
  "23514": "validation_error", // check violation
  "23502": "validation_error", // not null violation
  "22P02": "validation_error", // invalid text representation
  "22007": "validation_error", // invalid datetime format
  "22008": "validation_error", // datetime field overflow
  "22023": "validation_error", // invalid parameter value
  PGRST116: "not_found", // .single() matched no row
};

export function databaseErrorCode(error: DatabaseError): AppErrorCode {
  if (error.message && error.message in domainMessages) {
    return domainMessages[error.message]!;
  }

  if (error.code && error.code in sqlStateCodes) {
    return sqlStateCodes[error.code]!;
  }

  return "internal";
}

export function databaseException(
  error: DatabaseError,
  overrides: Partial<Record<AppErrorCode, AppErrorCode>> = {},
) {
  const code = overrides[databaseErrorCode(error)] ?? databaseErrorCode(error);

  // Our SQL functions name the offending input field in HINT.
  const fieldErrors =
    error.hint && code !== "internal" && /^[a-zA-Z]+$/.test(error.hint)
      ? {
          [error.hint]: [
            error.message === "phone_required"
              ? "Indiquez votre numéro de téléphone."
              : appErrorMessages[code],
          ],
        }
      : undefined;

  return new AppException(code, { cause: error, fieldErrors });
}

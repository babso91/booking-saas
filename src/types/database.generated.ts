
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "appointments": {
                  Row: {
                    "access_notes": string | null,"arrival_window_minutes_snapshot": number,"booking_window": unknown,"buffer_minutes_snapshot": number,"business_id": string,"cancellation_reason": string | null,"client_email_snapshot": string | null,"client_first_name_snapshot": string | null,"client_id": string,"client_last_name_snapshot": string | null,"client_phone_snapshot": string | null,"completed_at": string | null,"created_at": string,"created_by": string | null,"creation_request_fingerprint": string | null,"creation_request_id": string | null,"currency": string,"duration_minutes_snapshot": number,"en_route_notified_at": string | null,"ends_at": string,"id": string,"internal_notes": string | null,"occupied_window": unknown,"options_snapshot": NonNullable<Json>,"policy_snapshot": Json | null,"price_cents_snapshot": number,"series_id": string | null,"service_address": string | null,"service_city": string | null,"service_id": string,"service_lat": number | null,"service_lng": number | null,"service_name_snapshot": string,"service_postal_code": string | null,"staff_id": string | null,"starts_at": string,"status": Database["public"]['Enums']["appointment_status"],"travel_fee_cents_snapshot": number,"updated_at": string,"version": number
                  }
                  Insert: {
                    "access_notes"?: string | null,"arrival_window_minutes_snapshot"?: number,"booking_window"?: never,"buffer_minutes_snapshot"?: number,"business_id": string,"cancellation_reason"?: string | null,"client_email_snapshot"?: string | null,"client_first_name_snapshot"?: string | null,"client_id": string,"client_last_name_snapshot"?: string | null,"client_phone_snapshot"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"creation_request_fingerprint"?: string | null,"creation_request_id"?: string | null,"currency"?: string,"duration_minutes_snapshot": number,"en_route_notified_at"?: string | null,"ends_at": string,"id"?: string,"internal_notes"?: string | null,"occupied_window": unknown,"options_snapshot"?: NonNullable<Json>,"policy_snapshot"?: Json | null,"price_cents_snapshot": number,"series_id"?: string | null,"service_address"?: string | null,"service_city"?: string | null,"service_id": string,"service_lat"?: number | null,"service_lng"?: number | null,"service_name_snapshot": string,"service_postal_code"?: string | null,"staff_id"?: string | null,"starts_at": string,"status"?: Database["public"]['Enums']["appointment_status"],"travel_fee_cents_snapshot"?: number,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "access_notes"?: string | null,"arrival_window_minutes_snapshot"?: number,"booking_window"?: never,"buffer_minutes_snapshot"?: number,"business_id"?: string,"cancellation_reason"?: string | null,"client_email_snapshot"?: string | null,"client_first_name_snapshot"?: string | null,"client_id"?: string,"client_last_name_snapshot"?: string | null,"client_phone_snapshot"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"creation_request_fingerprint"?: string | null,"creation_request_id"?: string | null,"currency"?: string,"duration_minutes_snapshot"?: number,"en_route_notified_at"?: string | null,"ends_at"?: string,"id"?: string,"internal_notes"?: string | null,"occupied_window"?: unknown,"options_snapshot"?: NonNullable<Json>,"policy_snapshot"?: Json | null,"price_cents_snapshot"?: number,"series_id"?: string | null,"service_address"?: string | null,"service_city"?: string | null,"service_id"?: string,"service_lat"?: number | null,"service_lng"?: number | null,"service_name_snapshot"?: string,"service_postal_code"?: string | null,"staff_id"?: string | null,"starts_at"?: string,"status"?: Database["public"]['Enums']["appointment_status"],"travel_fee_cents_snapshot"?: number,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_client_id_business_id_fkey"
      columns: ["client_id","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "appointments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_service_id_business_id_fkey"
      columns: ["service_id","business_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "appointments_staff_fkey"
      columns: ["staff_id","business_id"]
isOneToOne: false
      referencedRelation: "staff_members"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"availability_exceptions": {
                  Row: {
                    "business_id": string,"created_at": string,"ends_at": string,"id": string,"kind": Database["public"]['Enums']["availability_exception_kind"],"reason": string | null,"starts_at": string,"updated_at": string,"version": number
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"ends_at": string,"id"?: string,"kind": Database["public"]['Enums']["availability_exception_kind"],"reason"?: string | null,"starts_at": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"ends_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["availability_exception_kind"],"reason"?: string | null,"starts_at"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "availability_exceptions_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_request_photos": {
                  Row: {
                    "booking_request_id": string,"business_id": string,"created_at": string,"expires_at": string,"id": string,"mime_type": string,"position": number,"size_bytes": number,"storage_path": string
                  }
                  Insert: {
                    "booking_request_id": string,"business_id": string,"created_at"?: string,"expires_at"?: string,"id"?: string,"mime_type": string,"position"?: number,"size_bytes": number,"storage_path": string
                  }
                  Update: {
                    "booking_request_id"?: string,"business_id"?: string,"created_at"?: string,"expires_at"?: string,"id"?: string,"mime_type"?: string,"position"?: number,"size_bytes"?: number,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_request_photos_booking_request_id_fkey"
      columns: ["booking_request_id"]
isOneToOne: false
      referencedRelation: "booking_requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_request_photos_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_requests": {
                  Row: {
                    "appointment_id": string | null,"approved_duration_minutes": number | null,"approved_price_cents": number | null,"approved_starts_at": string | null,"buffer_minutes": number,"business_id": string,"client_email": string,"client_first_name": string,"client_last_name": string | null,"client_phone": string | null,"created_at": string,"currency": string,"decided_at": string | null,"decided_by": string | null,"decline_reason": string | null,"expires_at": string | null,"held": unknown,"id": string,"options_snapshot": NonNullable<Json>,"pro_response_note": string | null,"project_brief": string | null,"request_id": string,"requested_duration_minutes": number,"requested_price_cents": number,"requested_starts_at": string,"service_id": string,"service_name_snapshot": string,"status": string,"travel": Json | null,"updated_at": string
                  }
                  Insert: {
                    "appointment_id"?: string | null,"approved_duration_minutes"?: number | null,"approved_price_cents"?: number | null,"approved_starts_at"?: string | null,"buffer_minutes"?: number,"business_id": string,"client_email": string,"client_first_name": string,"client_last_name"?: string | null,"client_phone"?: string | null,"created_at"?: string,"currency"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decline_reason"?: string | null,"expires_at"?: string | null,"held"?: unknown,"id"?: string,"options_snapshot"?: NonNullable<Json>,"pro_response_note"?: string | null,"project_brief"?: string | null,"request_id": string,"requested_duration_minutes": number,"requested_price_cents": number,"requested_starts_at": string,"service_id": string,"service_name_snapshot": string,"status"?: string,"travel"?: Json | null,"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"approved_duration_minutes"?: number | null,"approved_price_cents"?: number | null,"approved_starts_at"?: string | null,"buffer_minutes"?: number,"business_id"?: string,"client_email"?: string,"client_first_name"?: string,"client_last_name"?: string | null,"client_phone"?: string | null,"created_at"?: string,"currency"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decline_reason"?: string | null,"expires_at"?: string | null,"held"?: unknown,"id"?: string,"options_snapshot"?: NonNullable<Json>,"pro_response_note"?: string | null,"project_brief"?: string | null,"request_id"?: string,"requested_duration_minutes"?: number,"requested_price_cents"?: number,"requested_starts_at"?: string,"service_id"?: string,"service_name_snapshot"?: string,"status"?: string,"travel"?: Json | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_requests_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_requests_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_requests_service_id_business_id_fkey"
      columns: ["service_id","business_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"business_date_hours": {
                  Row: {
                    "business_id": string,"date": string,"ends_at": string,"starts_at": string
                  }
                  Insert: {
                    "business_id": string,"date": string,"ends_at": string,"starts_at": string
                  }
                  Update: {
                    "business_id"?: string,"date"?: string,"ends_at"?: string,"starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_date_hours_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_hours": {
                  Row: {
                    "business_id": string,"created_at": string,"ends_at": string,"id": string,"starts_at": string,"updated_at": string,"weekday": number
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"ends_at": string,"id"?: string,"starts_at": string,"updated_at"?: string,"weekday": number
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"ends_at"?: string,"id"?: string,"starts_at"?: string,"updated_at"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_hours_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_ical_feeds": {
                  Row: {
                    "business_id": string,"enabled": boolean,"last_fetched_at": string | null,"rotated_at": string,"rotated_by": string | null,"token_hash": string
                  }
                  Insert: {
                    "business_id": string,"enabled"?: boolean,"last_fetched_at"?: string | null,"rotated_at"?: string,"rotated_by"?: string | null,"token_hash": string
                  }
                  Update: {
                    "business_id"?: string,"enabled"?: boolean,"last_fetched_at"?: string | null,"rotated_at"?: string,"rotated_by"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_ical_feeds_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_members": {
                  Row: {
                    "business_id": string,"created_at": string,"id": string,"role": Database["public"]['Enums']["business_member_role"],"user_id": string
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["business_member_role"],"user_id": string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["business_member_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_members_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "business_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"business_onboardings": {
                  Row: {
                    "business_id": string,"completed_at": string,"user_id": string
                  }
                  Insert: {
                    "business_id": string,"completed_at"?: string,"user_id": string
                  }
                  Update: {
                    "business_id"?: string,"completed_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_onboardings_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "business_onboardings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"business_review_settings": {
                  Row: {
                    "business_id": string,"custom_message": string | null,"delay_hours": number,"enabled": boolean,"google_review_url": string | null,"updated_at": string
                  }
                  Insert: {
                    "business_id": string,"custom_message"?: string | null,"delay_hours"?: number,"enabled"?: boolean,"google_review_url"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"custom_message"?: string | null,"delay_hours"?: number,"enabled"?: boolean,"google_review_url"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_review_settings_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_settings": {
                  Row: {
                    "automatic_reactivation_enabled": boolean,"buffer_minutes": number,"business_id": string,"cancellation_lead_minutes": number | null,"client_term": string,"client_term_feminine": boolean,"client_term_plural": string,"created_at": string,"currency": string,"email_reminders_enabled": boolean,"maximum_booking_advance_days": number,"minimum_booking_notice_minutes": number,"reactivation_after_days": number,"require_client_phone": boolean,"reschedule_lead_minutes": number | null,"slot_interval_minutes": number,"sms_reminders_enabled": boolean,"updated_at": string,"waitlist_enabled": boolean
                  }
                  Insert: {
                    "automatic_reactivation_enabled"?: boolean,"buffer_minutes"?: number,"business_id": string,"cancellation_lead_minutes"?: number | null,"client_term"?: string,"client_term_feminine"?: boolean,"client_term_plural"?: string,"created_at"?: string,"currency"?: string,"email_reminders_enabled"?: boolean,"maximum_booking_advance_days"?: number,"minimum_booking_notice_minutes"?: number,"reactivation_after_days"?: number,"require_client_phone"?: boolean,"reschedule_lead_minutes"?: number | null,"slot_interval_minutes"?: number,"sms_reminders_enabled"?: boolean,"updated_at"?: string,"waitlist_enabled"?: boolean
                  }
                  Update: {
                    "automatic_reactivation_enabled"?: boolean,"buffer_minutes"?: number,"business_id"?: string,"cancellation_lead_minutes"?: number | null,"client_term"?: string,"client_term_feminine"?: boolean,"client_term_plural"?: string,"created_at"?: string,"currency"?: string,"email_reminders_enabled"?: boolean,"maximum_booking_advance_days"?: number,"minimum_booking_notice_minutes"?: number,"reactivation_after_days"?: number,"require_client_phone"?: boolean,"reschedule_lead_minutes"?: number | null,"slot_interval_minutes"?: number,"sms_reminders_enabled"?: boolean,"updated_at"?: string,"waitlist_enabled"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_settings_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_sms_quotas": {
                  Row: {
                    "bonus_remaining": number,"business_id": string,"custom_sender": string | null,"included_used": number,"period_start": string
                  }
                  Insert: {
                    "bonus_remaining"?: number,"business_id": string,"custom_sender"?: string | null,"included_used"?: number,"period_start"?: string
                  }
                  Update: {
                    "bonus_remaining"?: number,"business_id"?: string,"custom_sender"?: string | null,"included_used"?: number,"period_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_sms_quotas_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_travel_settings": {
                  Row: {
                    "arrival_window_minutes": number,"business_id": string,"en_route_eta_minutes": number,"enabled": boolean,"require_access_notes": boolean,"travel_buffer_minutes": number,"travel_fee_cents": number,"updated_at": string
                  }
                  Insert: {
                    "arrival_window_minutes"?: number,"business_id": string,"en_route_eta_minutes"?: number,"enabled"?: boolean,"require_access_notes"?: boolean,"travel_buffer_minutes"?: number,"travel_fee_cents"?: number,"updated_at"?: string
                  }
                  Update: {
                    "arrival_window_minutes"?: number,"business_id"?: string,"en_route_eta_minutes"?: number,"enabled"?: boolean,"require_access_notes"?: boolean,"travel_buffer_minutes"?: number,"travel_fee_cents"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_travel_settings_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"business_travel_zones": {
                  Row: {
                    "business_id": string,"created_at": string,"id": string,"label": string,"postal_codes": (string)[],"weekday": number
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"id"?: string,"label": string,"postal_codes"?: (string)[],"weekday": number
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"id"?: string,"label"?: string,"postal_codes"?: (string)[],"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_travel_zones_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"businesses": {
                  Row: {
                    "cancellation_policy": string | null,"contact_email": string,"created_at": string,"created_by": string,"description": string | null,"id": string,"location": string | null,"logo_path": string | null,"name": string,"phone": string | null,"slug": string,"timezone": string,"updated_at": string
                  }
                  Insert: {
                    "cancellation_policy"?: string | null,"contact_email": string,"created_at"?: string,"created_by": string,"description"?: string | null,"id"?: string,"location"?: string | null,"logo_path"?: string | null,"name": string,"phone"?: string | null,"slug": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "cancellation_policy"?: string | null,"contact_email"?: string,"created_at"?: string,"created_by"?: string,"description"?: string | null,"id"?: string,"location"?: string | null,"logo_path"?: string | null,"name"?: string,"phone"?: string | null,"slug"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "businesses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_connections": {
                  Row: {
                    "account_email": string | null,"business_id": string,"calendar_list_checked_at": string | null,"connected_by": string | null,"created_at": string,"credential_generation": string,"id": string,"last_error": string | null,"last_synced_at": string | null,"provider": string,"provider_account_id": string | null,"revocation_authorized_until": string | null,"revocation_pending_until": string | null,"scopes": (string)[],"status": string,"updated_at": string,"version": number
                  }
                  Insert: {
                    "account_email"?: string | null,"business_id": string,"calendar_list_checked_at"?: string | null,"connected_by"?: string | null,"created_at"?: string,"credential_generation"?: string,"id"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"provider": string,"provider_account_id"?: string | null,"revocation_authorized_until"?: string | null,"revocation_pending_until"?: string | null,"scopes"?: (string)[],"status"?: string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "account_email"?: string | null,"business_id"?: string,"calendar_list_checked_at"?: string | null,"connected_by"?: string | null,"created_at"?: string,"credential_generation"?: string,"id"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"provider"?: string,"provider_account_id"?: string | null,"revocation_authorized_until"?: string | null,"revocation_pending_until"?: string | null,"scopes"?: (string)[],"status"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_connections_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"client_duplicate_dismissals": {
                  Row: {
                    "business_id": string,"client_a": string,"client_b": string,"dismissed_at": string,"dismissed_by": string | null
                  }
                  Insert: {
                    "business_id": string,"client_a": string,"client_b": string,"dismissed_at"?: string,"dismissed_by"?: string | null
                  }
                  Update: {
                    "business_id"?: string,"client_a"?: string,"client_b"?: string,"dismissed_at"?: string,"dismissed_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_duplicate_dismissals_client_a_business_id_fkey"
      columns: ["client_a","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "client_duplicate_dismissals_client_b_business_id_fkey"
      columns: ["client_b","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"client_hub_access": {
                  Row: {
                    "business_id": string,"client_id": string,"email": string,"granted_at": string,"granted_by": string | null,"revocation": string | null,"revoked_at": string | null,"revoked_by": string | null
                  }
                  Insert: {
                    "business_id": string,"client_id": string,"email": string,"granted_at"?: string,"granted_by"?: string | null,"revocation"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null
                  }
                  Update: {
                    "business_id"?: string,"client_id"?: string,"email"?: string,"granted_at"?: string,"granted_by"?: string | null,"revocation"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_hub_access_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_hub_access_client_id_business_id_fkey"
      columns: ["client_id","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "client_hub_access_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_hub_access_revoked_by_fkey"
      columns: ["revoked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"client_notes": {
                  Row: {
                    "business_id": string,"client_id": string,"content": string,"created_at": string,"created_by": string | null,"creation_request_id": string | null,"id": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  Insert: {
                    "business_id": string,"client_id": string,"content": string,"created_at"?: string,"created_by"?: string | null,"creation_request_id"?: string | null,"id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "business_id"?: string,"client_id"?: string,"content"?: string,"created_at"?: string,"created_by"?: string | null,"creation_request_id"?: string | null,"id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_notes_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_notes_client_fkey"
      columns: ["client_id","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "client_notes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_notes_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"clients": {
                  Row: {
                    "business_id": string,"created_at": string,"creation_request_fingerprint": string | null,"creation_request_id": string | null,"email": string | null,"erased_at": string | null,"first_name": string,"id": string,"internal_notes": string | null,"last_name": string | null,"loyalty_token_hash": string | null,"phone": string | null,"updated_at": string,"version": number
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"creation_request_fingerprint"?: string | null,"creation_request_id"?: string | null,"email"?: string | null,"erased_at"?: string | null,"first_name": string,"id"?: string,"internal_notes"?: string | null,"last_name"?: string | null,"loyalty_token_hash"?: string | null,"phone"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"creation_request_fingerprint"?: string | null,"creation_request_id"?: string | null,"email"?: string | null,"erased_at"?: string | null,"first_name"?: string,"id"?: string,"internal_notes"?: string | null,"last_name"?: string | null,"loyalty_token_hash"?: string | null,"phone"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "clients_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"crm_export_jobs": {
                  Row: {
                    "business_id": string,"download_count": number,"expires_at": string | null,"id": string,"last_downloaded_at": string | null,"request_id": string,"requested_at": string,"requested_by": string | null,"revoked_at": string | null,"row_count": number | null,"scope": string,"status": string
                  }
                  Insert: {
                    "business_id": string,"download_count"?: number,"expires_at"?: string | null,"id"?: string,"last_downloaded_at"?: string | null,"request_id": string,"requested_at"?: string,"requested_by"?: string | null,"revoked_at"?: string | null,"row_count"?: number | null,"scope": string,"status"?: string
                  }
                  Update: {
                    "business_id"?: string,"download_count"?: number,"expires_at"?: string | null,"id"?: string,"last_downloaded_at"?: string | null,"request_id"?: string,"requested_at"?: string,"requested_by"?: string | null,"revoked_at"?: string | null,"row_count"?: number | null,"scope"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "crm_export_jobs_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "crm_export_jobs_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"crm_import_jobs": {
                  Row: {
                    "business_id": string,"commit_request_id": string | null,"committed_at": string | null,"created_at": string,"created_by": string | null,"created_count": number,"file_name": string,"id": string,"mapping_version": string,"status": string,"total_rows": number
                  }
                  Insert: {
                    "business_id": string,"commit_request_id"?: string | null,"committed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"created_count"?: number,"file_name": string,"id"?: string,"mapping_version": string,"status"?: string,"total_rows"?: number
                  }
                  Update: {
                    "business_id"?: string,"commit_request_id"?: string | null,"committed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"created_count"?: number,"file_name"?: string,"id"?: string,"mapping_version"?: string,"status"?: string,"total_rows"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "crm_import_jobs_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"crm_import_rows": {
                  Row: {
                    "business_id": string,"display_name": string,"email": string | null,"first_name": string | null,"id": string,"imported_client_id": string | null,"job_id": string,"last_name": string | null,"phone": string | null,"reason": string | null,"row_digest": string,"row_number": number,"state": string,"tags": string | null
                  }
                  Insert: {
                    "business_id": string,"display_name"?: string,"email"?: string | null,"first_name"?: string | null,"id"?: string,"imported_client_id"?: string | null,"job_id": string,"last_name"?: string | null,"phone"?: string | null,"reason"?: string | null,"row_digest": string,"row_number": number,"state": string,"tags"?: string | null
                  }
                  Update: {
                    "business_id"?: string,"display_name"?: string,"email"?: string | null,"first_name"?: string | null,"id"?: string,"imported_client_id"?: string | null,"job_id"?: string,"last_name"?: string | null,"phone"?: string | null,"reason"?: string | null,"row_digest"?: string,"row_number"?: number,"state"?: string,"tags"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "crm_import_rows_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "crm_import_rows_imported_client_id_fkey"
      columns: ["imported_client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "crm_import_rows_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "crm_import_jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"email_delivery_attempts": {
                  Row: {
                    "attempt_number": number,"business_id": string,"claim_id": string,"email_event_id": string,"error_code": string | null,"finished_at": string | null,"id": number,"outcome": string | null,"provider_message_id": string | null,"started_at": string
                  }
                  Insert: {
                    "attempt_number": number,"business_id": string,"claim_id": string,"email_event_id": string,"error_code"?: string | null,"finished_at"?: string | null,"id"?: never,"outcome"?: string | null,"provider_message_id"?: string | null,"started_at": string
                  }
                  Update: {
                    "attempt_number"?: number,"business_id"?: string,"claim_id"?: string,"email_event_id"?: string,"error_code"?: string | null,"finished_at"?: string | null,"id"?: never,"outcome"?: string | null,"provider_message_id"?: string | null,"started_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_delivery_attempts_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_delivery_attempts_email_event_id_business_id_fkey"
      columns: ["email_event_id","business_id"]
isOneToOne: false
      referencedRelation: "email_events"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"email_events": {
                  Row: {
                    "appointment_id": string | null,"attempt_count": number,"business_id": string,"claim_id": string | null,"client_id": string | null,"created_at": string,"dedupe_key": string,"first_submitted_at": string | null,"id": string,"last_attempt_at": string | null,"last_error": string | null,"lease_until": string | null,"next_attempt_at": string | null,"payload": NonNullable<Json>,"provider_message_id": string | null,"recipient_email": string,"scheduled_for": string,"sent_at": string | null,"status": Database["public"]['Enums']["email_event_status"],"type": Database["public"]['Enums']["email_event_type"],"updated_at": string
                  }
                  Insert: {
                    "appointment_id"?: string | null,"attempt_count"?: number,"business_id": string,"claim_id"?: string | null,"client_id"?: string | null,"created_at"?: string,"dedupe_key": string,"first_submitted_at"?: string | null,"id"?: string,"last_attempt_at"?: string | null,"last_error"?: string | null,"lease_until"?: string | null,"next_attempt_at"?: string | null,"payload"?: NonNullable<Json>,"provider_message_id"?: string | null,"recipient_email": string,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["email_event_status"],"type": Database["public"]['Enums']["email_event_type"],"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"attempt_count"?: number,"business_id"?: string,"claim_id"?: string | null,"client_id"?: string | null,"created_at"?: string,"dedupe_key"?: string,"first_submitted_at"?: string | null,"id"?: string,"last_attempt_at"?: string | null,"last_error"?: string | null,"lease_until"?: string | null,"next_attempt_at"?: string | null,"payload"?: NonNullable<Json>,"provider_message_id"?: string | null,"recipient_email"?: string,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["email_event_status"],"type"?: Database["public"]['Enums']["email_event_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_events_appointment_id_business_id_fkey"
      columns: ["appointment_id","business_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "email_events_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_events_client_id_business_id_fkey"
      columns: ["client_id","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"external_calendar_events": {
                  Row: {
                    "all_day": boolean,"all_day_end_date": string | null,"all_day_start_date": string | null,"all_day_zone": string | null,"approximate": boolean,"business_id": string,"busy": boolean,"busy_window": unknown,"ends_at": string,"external_calendar_id": string,"id": string,"provider_etag": string | null,"provider_event_id": string,"provider_recurring_event_id": string | null,"provider_updated_at": string | null,"starts_at": string,"sync_generation": number,"synced_at": string
                  }
                  Insert: {
                    "all_day": boolean,"all_day_end_date"?: string | null,"all_day_start_date"?: string | null,"all_day_zone"?: string | null,"approximate"?: boolean,"business_id": string,"busy": boolean,"busy_window"?: never,"ends_at": string,"external_calendar_id": string,"id"?: string,"provider_etag"?: string | null,"provider_event_id": string,"provider_recurring_event_id"?: string | null,"provider_updated_at"?: string | null,"starts_at": string,"sync_generation": number,"synced_at"?: string
                  }
                  Update: {
                    "all_day"?: boolean,"all_day_end_date"?: string | null,"all_day_start_date"?: string | null,"all_day_zone"?: string | null,"approximate"?: boolean,"business_id"?: string,"busy"?: boolean,"busy_window"?: never,"ends_at"?: string,"external_calendar_id"?: string,"id"?: string,"provider_etag"?: string | null,"provider_event_id"?: string,"provider_recurring_event_id"?: string | null,"provider_updated_at"?: string | null,"starts_at"?: string,"sync_generation"?: number,"synced_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "external_calendar_events_external_calendar_id_business_id_fkey"
      columns: ["external_calendar_id","business_id"]
isOneToOne: false
      referencedRelation: "external_calendars"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"external_calendars": {
                  Row: {
                    "access_role": string | null,"booking_outbound": boolean,"business_id": string,"connection_id": string,"created_at": string,"id": string,"is_primary": boolean,"last_error": string | null,"last_synced_at": string | null,"name": string,"provider_calendar_id": string,"selected_for_blocking": boolean,"sync_status": string,"timezone": string | null,"timezone_trust": string,"updated_at": string
                  }
                  Insert: {
                    "access_role"?: string | null,"booking_outbound"?: boolean,"business_id": string,"connection_id": string,"created_at"?: string,"id"?: string,"is_primary"?: boolean,"last_error"?: string | null,"last_synced_at"?: string | null,"name": string,"provider_calendar_id": string,"selected_for_blocking"?: boolean,"sync_status"?: string,"timezone"?: string | null,"timezone_trust"?: string,"updated_at"?: string
                  }
                  Update: {
                    "access_role"?: string | null,"booking_outbound"?: boolean,"business_id"?: string,"connection_id"?: string,"created_at"?: string,"id"?: string,"is_primary"?: boolean,"last_error"?: string | null,"last_synced_at"?: string | null,"name"?: string,"provider_calendar_id"?: string,"selected_for_blocking"?: boolean,"sync_status"?: string,"timezone"?: string | null,"timezone_trust"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "external_calendars_connection_id_business_id_fkey"
      columns: ["connection_id","business_id"]
isOneToOne: false
      referencedRelation: "calendar_connections"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"gift_card_redemptions": {
                  Row: {
                    "amount_cents": number,"appointment_id": string | null,"business_id": string,"created_at": string,"gift_card_id": string,"id": string,"note": string | null,"redeemed_by": string | null,"request_id": string
                  }
                  Insert: {
                    "amount_cents": number,"appointment_id"?: string | null,"business_id": string,"created_at"?: string,"gift_card_id": string,"id"?: string,"note"?: string | null,"redeemed_by"?: string | null,"request_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"appointment_id"?: string | null,"business_id"?: string,"created_at"?: string,"gift_card_id"?: string,"id"?: string,"note"?: string | null,"redeemed_by"?: string | null,"request_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_card_redemptions_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gift_card_redemptions_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gift_card_redemptions_gift_card_id_fkey"
      columns: ["gift_card_id"]
isOneToOne: false
      referencedRelation: "gift_cards"
      referencedColumns: ["id"]
    }
                  ]
                },"gift_cards": {
                  Row: {
                    "business_id": string,"buyer_name": string,"code": string,"created_at": string,"created_by": string | null,"currency": string,"expires_at": string,"id": string,"initial_amount_cents": number,"personal_message": string | null,"recipient_email": string | null,"recipient_name": string,"remaining_amount_cents": number,"request_id": string | null,"status": string,"updated_at": string
                  }
                  Insert: {
                    "business_id": string,"buyer_name": string,"code": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"expires_at": string,"id"?: string,"initial_amount_cents": number,"personal_message"?: string | null,"recipient_email"?: string | null,"recipient_name": string,"remaining_amount_cents": number,"request_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"buyer_name"?: string,"code"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"expires_at"?: string,"id"?: string,"initial_amount_cents"?: number,"personal_message"?: string | null,"recipient_email"?: string | null,"recipient_name"?: string,"remaining_amount_cents"?: number,"request_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gift_cards_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"loyalty_events": {
                  Row: {
                    "appointment_id": string | null,"award_generation": number | null,"business_id": string,"client_id": string,"created_at": string,"created_by": string | null,"details": NonNullable<Json>,"id": string,"idempotency_key": string,"ledger_seq": number,"points_delta": number,"reason": string,"reverses_event_id": string | null,"type": Database["public"]['Enums']["loyalty_event_type"]
                  }
                  Insert: {
                    "appointment_id"?: string | null,"award_generation"?: number | null,"business_id": string,"client_id": string,"created_at"?: string,"created_by"?: string | null,"details"?: NonNullable<Json>,"id"?: string,"idempotency_key": string,"ledger_seq"?: never,"points_delta": number,"reason": string,"reverses_event_id"?: string | null,"type": Database["public"]['Enums']["loyalty_event_type"]
                  }
                  Update: {
                    "appointment_id"?: string | null,"award_generation"?: number | null,"business_id"?: string,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"details"?: NonNullable<Json>,"id"?: string,"idempotency_key"?: string,"ledger_seq"?: never,"points_delta"?: number,"reason"?: string,"reverses_event_id"?: string | null,"type"?: Database["public"]['Enums']["loyalty_event_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "loyalty_events_appointment_id_business_id_fkey"
      columns: ["appointment_id","business_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "loyalty_events_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loyalty_events_client_id_business_id_fkey"
      columns: ["client_id","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "loyalty_events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loyalty_events_reverses_fkey"
      columns: ["reverses_event_id","business_id"]
isOneToOne: false
      referencedRelation: "loyalty_events"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"loyalty_programs": {
                  Row: {
                    "accrual_mode": Database["public"]['Enums']["loyalty_accrual_mode"],"active": boolean,"business_id": string,"created_at": string,"points_per_completed_appointment": number,"points_per_euro": number | null,"updated_at": string,"version": number
                  }
                  Insert: {
                    "accrual_mode"?: Database["public"]['Enums']["loyalty_accrual_mode"],"active"?: boolean,"business_id": string,"created_at"?: string,"points_per_completed_appointment"?: number,"points_per_euro"?: number | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "accrual_mode"?: Database["public"]['Enums']["loyalty_accrual_mode"],"active"?: boolean,"business_id"?: string,"created_at"?: string,"points_per_completed_appointment"?: number,"points_per_euro"?: number | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "loyalty_programs_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"loyalty_service_rules": {
                  Row: {
                    "business_id": string,"created_at": string,"points": number,"service_id": string,"updated_at": string
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"points": number,"service_id": string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"points"?: number,"service_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "loyalty_service_rules_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loyalty_service_rules_service_id_business_id_fkey"
      columns: ["service_id","business_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"member_preferences": {
                  Row: {
                    "accent": string | null,"ambiance": string,"business_id": string,"color_mode": string,"created_at": string,"incarnation": string,"motion": string,"style": string,"updated_at": string,"user_id": string,"version": number
                  }
                  Insert: {
                    "accent"?: string | null,"ambiance"?: string,"business_id": string,"color_mode"?: string,"created_at"?: string,"incarnation"?: string,"motion"?: string,"style"?: string,"updated_at"?: string,"user_id": string,"version"?: number
                  }
                  Update: {
                    "accent"?: string | null,"ambiance"?: string,"business_id"?: string,"color_mode"?: string,"created_at"?: string,"incarnation"?: string,"motion"?: string,"style"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_preferences_business_id_user_id_fkey"
      columns: ["business_id","user_id"]
isOneToOne: true
      referencedRelation: "business_members"
      referencedColumns: ["business_id","user_id"]
    }
                  ]
                },"pro_booking_notifications": {
                  Row: {
                    "appointment_id": string,"created_at": string,"membership_id": string,"read_at": string | null
                  }
                  Insert: {
                    "appointment_id": string,"created_at"?: string,"membership_id": string,"read_at"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string,"created_at"?: string,"membership_id"?: string,"read_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pro_booking_notifications_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pro_booking_notifications_membership_id_fkey"
      columns: ["membership_id"]
isOneToOne: false
      referencedRelation: "business_members"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "address_form": string | null,"created_at": string,"first_name": string | null,"id": string,"last_name": string | null,"updated_at": string
                  }
                  Insert: {
                    "address_form"?: string | null,"created_at"?: string,"first_name"?: string | null,"id": string,"last_name"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address_form"?: string | null,"created_at"?: string,"first_name"?: string | null,"id"?: string,"last_name"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reward_redemptions": {
                  Row: {
                    "appointment_id": string | null,"business_id": string,"cancellation_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"client_id": string,"created_by": string | null,"fulfilled_at": string | null,"fulfilled_by": string | null,"id": string,"loyalty_event_id": string,"points_spent": number,"redeemed_at": string,"refund_event_id": string | null,"request_id": string | null,"reward_currency_snapshot": string | null,"reward_id": string,"reward_name_snapshot": string,"reward_service_id_snapshot": string | null,"reward_service_name_snapshot": string | null,"reward_type_snapshot": Database["public"]['Enums']["reward_type"],"reward_value_snapshot": number | null,"status": Database["public"]['Enums']["reward_redemption_status"],"updated_at": string
                  }
                  Insert: {
                    "appointment_id"?: string | null,"business_id": string,"cancellation_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"client_id": string,"created_by"?: string | null,"fulfilled_at"?: string | null,"fulfilled_by"?: string | null,"id"?: string,"loyalty_event_id": string,"points_spent": number,"redeemed_at"?: string,"refund_event_id"?: string | null,"request_id"?: string | null,"reward_currency_snapshot"?: string | null,"reward_id": string,"reward_name_snapshot": string,"reward_service_id_snapshot"?: string | null,"reward_service_name_snapshot"?: string | null,"reward_type_snapshot": Database["public"]['Enums']["reward_type"],"reward_value_snapshot"?: number | null,"status"?: Database["public"]['Enums']["reward_redemption_status"],"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"business_id"?: string,"cancellation_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"client_id"?: string,"created_by"?: string | null,"fulfilled_at"?: string | null,"fulfilled_by"?: string | null,"id"?: string,"loyalty_event_id"?: string,"points_spent"?: number,"redeemed_at"?: string,"refund_event_id"?: string | null,"request_id"?: string | null,"reward_currency_snapshot"?: string | null,"reward_id"?: string,"reward_name_snapshot"?: string,"reward_service_id_snapshot"?: string | null,"reward_service_name_snapshot"?: string | null,"reward_type_snapshot"?: Database["public"]['Enums']["reward_type"],"reward_value_snapshot"?: number | null,"status"?: Database["public"]['Enums']["reward_redemption_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reward_redemptions_appointment_id_business_id_fkey"
      columns: ["appointment_id","business_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "reward_redemptions_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reward_redemptions_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reward_redemptions_client_id_business_id_fkey"
      columns: ["client_id","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "reward_redemptions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reward_redemptions_fulfilled_by_fkey"
      columns: ["fulfilled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reward_redemptions_loyalty_event_id_business_id_fkey"
      columns: ["loyalty_event_id","business_id"]
isOneToOne: false
      referencedRelation: "loyalty_events"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "reward_redemptions_refund_fkey"
      columns: ["refund_event_id","business_id"]
isOneToOne: false
      referencedRelation: "loyalty_events"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "reward_redemptions_reward_id_business_id_fkey"
      columns: ["reward_id","business_id"]
isOneToOne: false
      referencedRelation: "rewards"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"rewards": {
                  Row: {
                    "active": boolean,"business_id": string,"created_at": string,"creation_request_fingerprint": string | null,"creation_request_id": string | null,"currency": string | null,"description": string | null,"id": string,"name": string,"points_required": number,"reward_type": Database["public"]['Enums']["reward_type"],"reward_value": number | null,"service_id": string | null,"updated_at": string,"version": number
                  }
                  Insert: {
                    "active"?: boolean,"business_id": string,"created_at"?: string,"creation_request_fingerprint"?: string | null,"creation_request_id"?: string | null,"currency"?: string | null,"description"?: string | null,"id"?: string,"name": string,"points_required": number,"reward_type": Database["public"]['Enums']["reward_type"],"reward_value"?: number | null,"service_id"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "active"?: boolean,"business_id"?: string,"created_at"?: string,"creation_request_fingerprint"?: string | null,"creation_request_id"?: string | null,"currency"?: string | null,"description"?: string | null,"id"?: string,"name"?: string,"points_required"?: number,"reward_type"?: Database["public"]['Enums']["reward_type"],"reward_value"?: number | null,"service_id"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "rewards_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rewards_service_fkey"
      columns: ["service_id","business_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"service_categories": {
                  Row: {
                    "business_id": string,"created_at": string,"display_order": number,"id": string,"name": string,"updated_at": string,"version": number,"visible": boolean
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"display_order"?: number,"id"?: string,"name": string,"updated_at"?: string,"version"?: number,"visible"?: boolean
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"display_order"?: number,"id"?: string,"name"?: string,"updated_at"?: string,"version"?: number,"visible"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_categories_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"service_option_choices": {
                  Row: {
                    "business_id": string,"created_at": string,"display_order": number,"duration_delta_minutes": number,"id": string,"label": string,"option_id": string,"price_delta_cents": number
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"display_order"?: number,"duration_delta_minutes"?: number,"id"?: string,"label": string,"option_id": string,"price_delta_cents"?: number
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"display_order"?: number,"duration_delta_minutes"?: number,"id"?: string,"label"?: string,"option_id"?: string,"price_delta_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_option_choices_option_id_business_id_fkey"
      columns: ["option_id","business_id"]
isOneToOne: false
      referencedRelation: "service_options"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"service_options": {
                  Row: {
                    "business_id": string,"created_at": string,"display_order": number,"id": string,"question": string,"required": boolean,"service_id": string
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"display_order"?: number,"id"?: string,"question": string,"required"?: boolean,"service_id": string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"display_order"?: number,"id"?: string,"question"?: string,"required"?: boolean,"service_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_options_service_id_business_id_fkey"
      columns: ["service_id","business_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"service_photos": {
                  Row: {
                    "alt_text": string | null,"business_id": string,"created_at": string,"created_by": string | null,"id": string,"mime_type": string,"position": number,"service_id": string,"size_bytes": number,"storage_path": string
                  }
                  Insert: {
                    "alt_text"?: string | null,"business_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"mime_type": string,"position"?: number,"service_id": string,"size_bytes": number,"storage_path": string
                  }
                  Update: {
                    "alt_text"?: string | null,"business_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"mime_type"?: string,"position"?: number,"service_id"?: string,"size_bytes"?: number,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_photos_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_photos_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_photos_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"services": {
                  Row: {
                    "active": boolean,"allow_photo_upload": boolean,"business_id": string,"category_id": string | null,"created_at": string,"description": string | null,"display_order": number,"duration_minutes": number,"id": string,"is_mobile": boolean,"name": string,"options_revision": number,"photo_prompt": string | null,"price_cents": number,"requires_approval": boolean,"updated_at": string,"version": number
                  }
                  Insert: {
                    "active"?: boolean,"allow_photo_upload"?: boolean,"business_id": string,"category_id"?: string | null,"created_at"?: string,"description"?: string | null,"display_order"?: number,"duration_minutes": number,"id"?: string,"is_mobile"?: boolean,"name": string,"options_revision"?: number,"photo_prompt"?: string | null,"price_cents": number,"requires_approval"?: boolean,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "active"?: boolean,"allow_photo_upload"?: boolean,"business_id"?: string,"category_id"?: string | null,"created_at"?: string,"description"?: string | null,"display_order"?: number,"duration_minutes"?: number,"id"?: string,"is_mobile"?: boolean,"name"?: string,"options_revision"?: number,"photo_prompt"?: string | null,"price_cents"?: number,"requires_approval"?: boolean,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "services_category_fkey"
      columns: ["category_id","business_id"]
isOneToOne: false
      referencedRelation: "service_categories"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"site_assets": {
                  Row: {
                    "business_id": string,"byte_size": number | null,"content_type": string | null,"created_at": string,"created_by": string | null,"height": number | null,"id": string,"revoked_at": string | null,"revoked_reason": string | null,"status": string,"width": number | null
                  }
                  Insert: {
                    "business_id": string,"byte_size"?: number | null,"content_type"?: string | null,"created_at"?: string,"created_by"?: string | null,"height"?: number | null,"id"?: string,"revoked_at"?: string | null,"revoked_reason"?: string | null,"status"?: string,"width"?: number | null
                  }
                  Update: {
                    "business_id"?: string,"byte_size"?: number | null,"content_type"?: string | null,"created_at"?: string,"created_by"?: string | null,"height"?: number | null,"id"?: string,"revoked_at"?: string | null,"revoked_reason"?: string | null,"status"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "site_assets_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "site_assets_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"site_photo_conversions": {
                  Row: {
                    "asset_id": string,"business_id": string,"deadline": string,"started_at": string
                  }
                  Insert: {
                    "asset_id": string,"business_id": string,"deadline": string,"started_at"?: string
                  }
                  Update: {
                    "asset_id"?: string,"business_id"?: string,"deadline"?: string,"started_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"site_photo_orphans": {
                  Row: {
                    "asset_id": string,"attempts": number,"business_id": string,"first_seen_at": string,"last_attempt_at": string | null,"last_seen_at": string,"name": string
                  }
                  Insert: {
                    "asset_id": string,"attempts"?: number,"business_id": string,"first_seen_at"?: string,"last_attempt_at"?: string | null,"last_seen_at"?: string,"name": string
                  }
                  Update: {
                    "asset_id"?: string,"attempts"?: number,"business_id"?: string,"first_seen_at"?: string,"last_attempt_at"?: string | null,"last_seen_at"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"site_photo_purges": {
                  Row: {
                    "asset_id": string,"attempts": number,"business_id": string,"last_attempt_at": string | null,"last_done_at": string | null,"not_before": string,"requested_at": string,"scope": string
                  }
                  Insert: {
                    "asset_id": string,"attempts"?: number,"business_id": string,"last_attempt_at"?: string | null,"last_done_at"?: string | null,"not_before"?: string,"requested_at"?: string,"scope": string
                  }
                  Update: {
                    "asset_id"?: string,"attempts"?: number,"business_id"?: string,"last_attempt_at"?: string | null,"last_done_at"?: string | null,"not_before"?: string,"requested_at"?: string,"scope"?: string
                  }
                  Relationships: [
                    
                  ]
                },"site_photo_reconciliation": {
                  Row: {
                    "cursor": string,"id": boolean,"last_page_at": string | null,"last_pass_completed_at": string | null,"last_pass_deleted": number | null,"last_pass_failed": number | null,"last_pass_scanned": number | null,"last_pass_suspects": number | null,"last_pass_unknown": number | null,"lease_until": string | null,"pass_deleted": number,"pass_failed": number,"pass_scanned": number,"pass_started_at": string | null,"pass_suspects": number,"pass_unknown": number,"run_id": string | null
                  }
                  Insert: {
                    "cursor"?: string,"id"?: boolean,"last_page_at"?: string | null,"last_pass_completed_at"?: string | null,"last_pass_deleted"?: number | null,"last_pass_failed"?: number | null,"last_pass_scanned"?: number | null,"last_pass_suspects"?: number | null,"last_pass_unknown"?: number | null,"lease_until"?: string | null,"pass_deleted"?: number,"pass_failed"?: number,"pass_scanned"?: number,"pass_started_at"?: string | null,"pass_suspects"?: number,"pass_unknown"?: number,"run_id"?: string | null
                  }
                  Update: {
                    "cursor"?: string,"id"?: boolean,"last_page_at"?: string | null,"last_pass_completed_at"?: string | null,"last_pass_deleted"?: number | null,"last_pass_failed"?: number | null,"last_pass_scanned"?: number | null,"last_pass_suspects"?: number | null,"last_pass_unknown"?: number | null,"lease_until"?: string | null,"pass_deleted"?: number,"pass_failed"?: number,"pass_scanned"?: number,"pass_started_at"?: string | null,"pass_suspects"?: number,"pass_unknown"?: number,"run_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"site_versions": {
                  Row: {
                    "business_id": string,"config": NonNullable<Json>,"id": string,"number": number,"published_at": string,"published_by": string | null,"restored_from": string | null,"schema_version": number,"site_id": string
                  }
                  Insert: {
                    "business_id": string,"config": NonNullable<Json>,"id"?: string,"number": number,"published_at"?: string,"published_by"?: string | null,"restored_from"?: string | null,"schema_version": number,"site_id": string
                  }
                  Update: {
                    "business_id"?: string,"config"?: NonNullable<Json>,"id"?: string,"number"?: number,"published_at"?: string,"published_by"?: string | null,"restored_from"?: string | null,"schema_version"?: number,"site_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "site_versions_published_by_fkey"
      columns: ["published_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "site_versions_site_id_business_id_fkey"
      columns: ["site_id","business_id"]
isOneToOne: false
      referencedRelation: "sites"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"sites": {
                  Row: {
                    "business_id": string,"created_at": string,"draft_config": Json | null,"draft_restored_from": string | null,"draft_revision": number,"draft_schema_version": number | null,"draft_updated_at": string | null,"draft_updated_by": string | null,"id": string,"plan": string,"published_version_id": string | null
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"draft_config"?: Json | null,"draft_restored_from"?: string | null,"draft_revision"?: number,"draft_schema_version"?: number | null,"draft_updated_at"?: string | null,"draft_updated_by"?: string | null,"id"?: string,"plan"?: string,"published_version_id"?: string | null
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"draft_config"?: Json | null,"draft_restored_from"?: string | null,"draft_revision"?: number,"draft_schema_version"?: number | null,"draft_updated_at"?: string | null,"draft_updated_by"?: string | null,"id"?: string,"plan"?: string,"published_version_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sites_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sites_draft_updated_by_fkey"
      columns: ["draft_updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sites_published_version_fkey"
      columns: ["published_version_id","id"]
isOneToOne: false
      referencedRelation: "site_versions"
      referencedColumns: ["id","site_id"]
    }
                  ]
                },"sms_ledger": {
                  Row: {
                    "appointment_id": string,"bucket": string,"business_id": string,"kind": string,"outcome": string,"period_start": string,"recorded_at": string
                  }
                  Insert: {
                    "appointment_id": string,"bucket": string,"business_id": string,"kind": string,"outcome"?: string,"period_start": string,"recorded_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string,"bucket"?: string,"business_id"?: string,"kind"?: string,"outcome"?: string,"period_start"?: string,"recorded_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sms_ledger_appointment_id_kind_business_id_fkey"
      columns: ["appointment_id","kind","business_id"]
isOneToOne: false
      referencedRelation: "sms_outbox"
      referencedColumns: ["appointment_id","kind","business_id"]
    }
                  ]
                },"sms_outbox": {
                  Row: {
                    "appointment_id": string,"business_id": string,"created_at": string,"finished_at": string | null,"kind": string,"provider_message_id": string | null,"reserved_at": string | null,"state": string
                  }
                  Insert: {
                    "appointment_id": string,"business_id": string,"created_at"?: string,"finished_at"?: string | null,"kind"?: string,"provider_message_id"?: string | null,"reserved_at"?: string | null,"state"?: string
                  }
                  Update: {
                    "appointment_id"?: string,"business_id"?: string,"created_at"?: string,"finished_at"?: string | null,"kind"?: string,"provider_message_id"?: string | null,"reserved_at"?: string | null,"state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sms_outbox_appointment_id_business_id_fkey"
      columns: ["appointment_id","business_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","business_id"]
    }
                  ]
                },"staff_members": {
                  Row: {
                    "bookable": boolean,"business_id": string,"created_at": string,"display_name": string,"id": string,"revision": number,"updated_at": string,"user_id": string | null
                  }
                  Insert: {
                    "bookable"?: boolean,"business_id": string,"created_at"?: string,"display_name": string,"id"?: string,"revision"?: number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "bookable"?: boolean,"business_id"?: string,"created_at"?: string,"display_name"?: string,"id"?: string,"revision"?: number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_members_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"staff_services": {
                  Row: {
                    "business_id": string,"created_at": string,"service_id": string,"staff_id": string
                  }
                  Insert: {
                    "business_id": string,"created_at"?: string,"service_id": string,"staff_id": string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"service_id"?: string,"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_services_service_id_business_id_fkey"
      columns: ["service_id","business_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "staff_services_staff_id_business_id_fkey"
      columns: ["staff_id","business_id"]
isOneToOne: false
      referencedRelation: "staff_members"
      referencedColumns: ["id","business_id"]
    }
                  ]
                }
          }
          Views: {
            "loyalty_balances": {
                  Row: {
                    "balance": number | null,"business_id": string | null,"client_id": string | null,"last_entry_at": string | null,"points_credited": number | null,"points_debited": number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "loyalty_events_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loyalty_events_client_id_business_id_fkey"
      columns: ["client_id","business_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","business_id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_beta_invitation":
{ Args: { "p_email": string,"p_proof_session"?: string,"p_token_hash": string,"p_user_id": string }; Returns: string
                           },
"accept_group_quote":
{ Args: { "p_client_ip": unknown,"p_token_hash": string }; Returns: Json
                           },
"accept_team_invitation":
{ Args: { "p_token_hash": string }; Returns: string
                           },
"accept_team_invitation_for":
{ Args: { "p_email": string,"p_proof_session": string,"p_token_hash": string,"p_user_id": string }; Returns: string
                           },
"agenda_cancel_for_client":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_expected_version": number,"p_reason"?: string }; Returns: string
                           },
"agenda_create_appointment":
{ Args: { "p_business_id": string,"p_client_email"?: string,"p_client_first_name"?: string,"p_client_id"?: string,"p_client_last_name"?: string,"p_client_phone"?: string,"p_internal_notes"?: string,"p_option_choice_ids"?: (string)[],"p_request_id"?: string,"p_service_id": string,"p_starts_at": string }; Returns: {
              "appointment_id": string,"created": boolean
            }[]
                           },
"agenda_set_appointment_status":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_cancellation_reason"?: string,"p_expected_version": number,"p_status": Database["public"]['Enums']["appointment_status"] }; Returns: string
                           },
"agenda_update_appointment":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_client_id": string,"p_expected_version": number,"p_internal_notes"?: string,"p_option_choice_ids"?: (string)[],"p_service_id": string,"p_starts_at"?: string }; Returns: string
                           },
"appointment_history":
{ Args: { "p_appointment_id": string,"p_business_id": string }; Returns: Json
                           },
"approve_booking_request":
{ Args: { "p_booking_request_id": string,"p_business_id": string,"p_duration_minutes"?: number,"p_price_cents"?: number,"p_pro_response_note"?: string,"p_starts_at"?: string }; Returns: Json
                           },
"assign_visit_form":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_request_id": string,"p_template_version_id": string }; Returns: Json
                           },
"atelier_apply":
{ Args: { "p_expected_draft_revision": number,"p_proposal_id": string,"p_request_id": string }; Returns: Json
                           },
"atelier_create_order":
{ Args: { "p_amount_cents": number,"p_business_id": string,"p_included_corrections": number,"p_scopes": (string)[],"p_title": string }; Returns: string
                           },
"atelier_grant_operator":
{ Args: { "p_days": number,"p_operator_label": string,"p_order_id": string }; Returns: string
                           },
"atelier_read":
{ Args: { "p_order_id": string }; Returns: Json
                           },
"atelier_request_correction":
{ Args: { "p_proposal_id": string,"p_request_id": string,"p_scope": string }; Returns: Json
                           },
"atelier_request_rebase":
{ Args: { "p_proposal_id": string,"p_request_id": string }; Returns: Json
                           },
"atelier_submit_proposal":
{ Args: { "p_base_draft_revision": number,"p_changes": (string)[],"p_config": Json,"p_grant_id": string,"p_schema_version": number }; Returns: string
                           },
"attach_appointment_travel_details":
{ Args: { "p_access_notes"?: string,"p_appointment_id": string,"p_service_address": string,"p_service_city": string,"p_service_lat"?: number,"p_service_lng"?: number,"p_service_postal_code": string }; Returns: undefined
                           },
"attach_service_photo":
{ Args: { "p_alt_text"?: string,"p_business_id": string,"p_mime_type": string,"p_service_id": string,"p_size_bytes": number,"p_storage_path": string }; Returns: Json
                           },
"begin_site_photo_conversion":
{ Args: { "p_actor": string,"p_asset_id": string,"p_business_id": string }; Returns: string
                           },
"beta_invited_account":
{ Args: { "p_email": string,"p_token_hash": string }; Returns: {
              "state": string,"user_id": string
            }[]
                           },
"booking_request_claim_notices":
{ Args: { "p_request_id"?: string }; Returns: {
              "business_id": string,"business_name": string,"claimed_at": string,"currency": string,"decline_reason": string,"duration_minutes": number,"email": string,"expires_at": string,"first_name": string,"kind": string,"last_name": string,"price_cents": number,"project_brief": string,"request_id": string,"service_name": string,"slug": string,"starts_at": string,"timezone": string,"travel_fee_cents": number
            }[]
                           },
"booking_request_expire":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"booking_request_settle_notice":
{ Args: { "p_claimed_at": string,"p_done": boolean,"p_kind": string,"p_request_id": string }; Returns: boolean
                           },
"business_legal_profile":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"business_public_address":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"business_time":
{ Args: { "p_business_id": string,"p_dates"?: (string)[],"p_instants"?: (string)[],"p_locals"?: (string)[],"p_open_ranges"?: boolean }; Returns: Json
                           },
"calendar_add_write_authorization":
{ Args: { "p_access_token_ciphertext": string,"p_access_token_expires_at": string,"p_business_id": string,"p_provider_account_id": string,"p_refresh_token_ciphertext": string,"p_scopes": (string)[],"p_user_id": string }; Returns: string
                           },
"calendar_apply_events":
{ Args: { "p_calendar_id": string,"p_claim_id": string,"p_events": Json,"p_generation": number,"p_next_page_token"?: string,"p_provider_timezone": string }; Returns: Json
                           },
"calendar_begin_calendar_list_check":
{ Args: { "p_connection_id": string }; Returns: boolean
                           },
"calendar_begin_oauth":
{ Args: { "p_business_id": string,"p_code_verifier_ciphertext": string,"p_provider": string,"p_purpose"?: string,"p_state_hash": string }; Returns: undefined
                           },
"calendar_begin_revocation":
{ Args: { "p_connection_id": string,"p_generation": string }; Returns: number
                           },
"calendar_claim_sync":
{ Args: { "p_calendar_id": string,"p_lease_seconds"?: number }; Returns: Json
                           },
"calendar_conflicts":
{ Args: { "p_business_id": string,"p_from": string,"p_to": string }; Returns: {
              "appointment_ends_at": string,"appointment_id": string,"appointment_starts_at": string,"event_ends_at": string,"event_starts_at": string,"external_calendar_id": string
            }[]
                           },
"calendar_consume_oauth_state":
{ Args: { "p_state_hash": string }; Returns: {
              "business_id": string,"code_verifier_ciphertext": string,"provider": string,"purpose": string
            }[]
                           },
"calendar_disconnect":
{ Args: { "p_connection_id": string,"p_generation": string }; Returns: Json
                           },
"calendar_due_calendar_lists":
{ Args: { "p_limit"?: number }; Returns: {
              "connection_id": string
            }[]
                           },
"calendar_due_work":
{ Args: { "p_limit"?: number,"p_with_channels"?: boolean }; Returns: {
              "calendar_id": string,"reason": string
            }[]
                           },
"calendar_finish_full_sync":
{ Args: { "p_calendar_id": string,"p_claim_id": string,"p_generation": number,"p_sync_token": string }; Returns: boolean
                           },
"calendar_finish_incremental_sync":
{ Args: { "p_calendar_id": string,"p_claim_id": string,"p_sync_token": string }; Returns: boolean
                           },
"calendar_mark_reauth_required":
{ Args: { "p_connection_id": string,"p_error": string,"p_generation": string }; Returns: boolean
                           },
"calendar_outbound_adopt_calendar":
{ Args: { "p_business_id": string,"p_claim_id": string,"p_credential_generation": string,"p_generation": string,"p_provider_calendar_id": string }; Returns: string
                           },
"calendar_outbound_attributed_elsewhere":
{ Args: { "p_business_id": string,"p_provider_calendar_ids": (string)[] }; Returns: {
              "provider_calendar_id": string
            }[]
                           },
"calendar_outbound_backfill":
{ Args: { "p_businesses"?: number,"p_per_business"?: number }; Returns: Json
                           },
"calendar_outbound_begin_creation":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"calendar_outbound_claim_mirrors":
{ Args: { "p_business_id"?: string,"p_due_before"?: string,"p_exclude"?: (string)[],"p_limit"?: number,"p_per_business"?: number }; Returns: Json
                           },
"calendar_outbound_claim_reconciliation":
{ Args: { "p_exclude"?: (string)[] }; Returns: Json
                           },
"calendar_outbound_complete_mirror":
{ Args: { "p_appointment_id": string,"p_claim_id": string,"p_repair_generation"?: number,"p_revision": number }; Returns: string
                           },
"calendar_outbound_creation_failed":
{ Args: { "p_business_id": string,"p_claim_id": string,"p_credential_generation": string,"p_error": string,"p_generation": string,"p_outcome": string }; Returns: string
                           },
"calendar_outbound_disable":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"calendar_outbound_due_creations":
{ Args: { "p_limit"?: number }; Returns: {
              "business_id": string
            }[]
                           },
"calendar_outbound_enable":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"calendar_outbound_fail_mirror":
{ Args: { "p_appointment_id": string,"p_claim_id": string,"p_error": string }; Returns: boolean
                           },
"calendar_outbound_mark_action_required":
{ Args: { "p_action_code": string,"p_appointment_id": string,"p_claim_id": string,"p_error"?: string }; Returns: boolean
                           },
"calendar_outbound_mark_creation_requested":
{ Args: { "p_business_id": string,"p_claim_id": string,"p_credential_generation": string,"p_generation": string }; Returns: boolean
                           },
"calendar_outbound_now":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"calendar_outbound_reconciliation_failed":
{ Args: { "p_business_id": string,"p_claim_id": string,"p_error"?: string,"p_outcome": string }; Returns: string
                           },
"calendar_outbound_reconciliation_page":
{ Args: { "p_business_id": string,"p_claim_id": string,"p_drifted": Json,"p_next_page_token": string,"p_next_sync_token": string,"p_seen_event_ids": (string)[] }; Returns: Json
                           },
"calendar_outbound_reconciliation_release":
{ Args: { "p_business_id": string,"p_claim_id": string }; Returns: boolean
                           },
"calendar_outbound_reconciliation_snapshot":
{ Args: { "p_business_id": string,"p_claim_id": string,"p_event_ids": (string)[] }; Returns: Json
                           },
"calendar_outbound_release_mirror":
{ Args: { "p_appointment_id": string,"p_claim_id": string }; Returns: boolean
                           },
"calendar_outbound_retry":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"calendar_outbound_status":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"calendar_read_secrets":
{ Args: { "p_connection_id": string }; Returns: {
              "access_token_ciphertext": string,"access_token_expires_at": string,"business_id": string,"credential_generation": string,"provider": string,"refresh_token_ciphertext": string,"secret_version": number,"status": string
            }[]
                           },
"calendar_record_channel":
{ Args: { "p_calendar_id": string,"p_channel_id": string,"p_claim_id": string,"p_expires_at": string,"p_resource_id": string,"p_token_hash": string }; Returns: Json
                           },
"calendar_reencrypt_secrets":
{ Args: { "p_access_token_ciphertext": string,"p_connection_id": string,"p_generation": string,"p_refresh_token_ciphertext": string,"p_secret_version": number }; Returns: boolean
                           },
"calendar_release_sync":
{ Args: { "p_calendar_id": string,"p_claim_id": string,"p_error"?: string,"p_outcome": string }; Returns: boolean
                           },
"calendar_reset_sync":
{ Args: { "p_calendar_id": string,"p_claim_id": string }; Returns: boolean
                           },
"calendar_revocation_done":
{ Args: { "p_connection_id": string,"p_generation": string }; Returns: undefined
                           },
"calendar_save_calendars":
{ Args: { "p_calendars": Json,"p_connection_id": string,"p_generation": string }; Returns: boolean
                           },
"calendar_save_connection":
{ Args: { "p_access_token_ciphertext": string,"p_access_token_expires_at": string,"p_account_email": string,"p_business_id": string,"p_calendars": Json,"p_provider": string,"p_provider_account_id": string,"p_refresh_token_ciphertext": string,"p_scopes": (string)[],"p_user_id": string }; Returns: string
                           },
"calendar_set_blocking":
{ Args: { "p_business_id": string,"p_calendar_ids": (string)[] }; Returns: Json
                           },
"calendar_start_full_sync":
{ Args: { "p_calendar_id": string,"p_claim_id": string }; Returns: Json
                           },
"calendar_store_access_token":
{ Args: { "p_access_token_ciphertext": string,"p_access_token_expires_at": string,"p_connection_id": string,"p_generation": string,"p_remaining_ms": number }; Returns: string
                           },
"calendar_verify_notification":
{ Args: { "p_channel_id": string,"p_resource_id": string,"p_token_hash": string }; Returns: string
                           },
"check_beta_invitation":
{ Args: { "p_email": string,"p_token_hash": string }; Returns: string
                           },
"check_slug_availability":
{ Args: { "p_slug": string }; Returns: {
              "available": boolean,"reason": string,"slug": string
            }[]
                           },
"claim_site_photo_reconciliation":
{ Args: { "p_run": string }; Returns: string
                           },
"client_balance_bind":
{ Args: { "p_account": string,"p_id": string,"p_intent": string }; Returns: boolean
                           },
"client_balance_confirm":
{ Args: { "p_account": string,"p_event": string,"p_id": string,"p_object": Json }; Returns: string
                           },
"client_checkout_bind":
{ Args: { "p_account": string,"p_customer"?: string,"p_id": string,"p_intent": string }; Returns: boolean
                           },
"client_checkout_confirm":
{ Args: { "p_account": string,"p_event": string,"p_id": string,"p_object": Json }; Returns: string
                           },
"client_checkout_release":
{ Args: { "p_cancelled"?: boolean,"p_id": string,"p_request_id": string }; Returns: Json
                           },
"client_checkout_start":
{ Args: { "p_accepted_cents": number,"p_booking": Json,"p_ip": unknown,"p_revision": string }; Returns: Json
                           },
"client_checkout_status":
{ Args: { "p_id": string,"p_request_id": string }; Returns: Json
                           },
"client_connect_account":
{ Args: { "p_account"?: string,"p_business_id": string,"p_ready"?: boolean }; Returns: Json
                           },
"client_document_claim":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"client_document_store":
{ Args: { "p_base64": string,"p_id": string,"p_lease": string }; Returns: boolean
                           },
"client_hub_appointment":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_appointments":
{ Args: { "p_after_id"?: string,"p_after_starts_at"?: string,"p_business_id": string,"p_limit"?: number,"p_scope": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_balance":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_balance_start":
{ Args: { "p_accepted_cents": number,"p_appointment_id": string,"p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_business_review":
{ Args: { "p_comment"?: string,"p_session_token": string,"p_slug": string,"p_stars"?: number }; Returns: Json
                           },
"client_hub_cancel_appointment":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_expected_version": number,"p_request_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_create_referral_link":
{ Args: { "p_business_id": string,"p_code": string,"p_request_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_end_session":
{ Args: { "p_all"?: boolean,"p_session_token": string }; Returns: undefined
                           },
"client_hub_form":
{ Args: { "p_assignment_id": string,"p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_forms":
{ Args: { "p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_loyalty":
{ Args: { "p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_loyalty_card":
{ Args: { "p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_loyalty_ledger":
{ Args: { "p_before_position"?: number,"p_business_id": string,"p_limit"?: number,"p_session_token": string }; Returns: Json
                           },
"client_hub_profile":
{ Args: { "p_session_token": string }; Returns: Json
                           },
"client_hub_receipt":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_kind": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_referral_link":
{ Args: { "p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_request_code":
{ Args: { "p_client_ip": unknown,"p_email": string }; Returns: {
              "challenge_id": string,"code": string,"email": string,"expires_at": string
            }[]
                           },
"client_hub_reschedule_appointment":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_expected_version": number,"p_request_id": string,"p_session_token": string,"p_starts_at": string }; Returns: Json
                           },
"client_hub_reschedule_slots":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_date": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_resolve_session":
{ Args: { "p_sessions": (string)[],"p_tokens": (string)[] }; Returns: {
              "account_id": string,"session_id": string,"session_token": string,"status": string
            }[]
                           },
"client_hub_set_access":
{ Args: { "p_business_id": string,"p_client_id": string,"p_expected_email"?: string,"p_granted": boolean }; Returns: {
              "email": string,"granted": boolean,"granted_at": string
            }[]
                           },
"client_hub_sign_in":
{ Args: { "p_challenge_id": string,"p_client_ip": unknown,"p_code": string,"p_email": string,"p_sessions": (string)[],"p_tokens": (string)[] }; Returns: {
              "account_id": string,"email": string,"expires_at": string,"session_id": string,"session_token": string,"status": string
            }[]
                           },
"client_hub_sign_out":
{ Args: { "p_all"?: boolean,"p_sessions": (string)[],"p_tokens": (string)[] }; Returns: undefined
                           },
"client_hub_submit_form":
{ Args: { "p_answers": Json,"p_assignment_id": string,"p_business_id": string,"p_request_id": string,"p_session_token": string,"p_template_version_id": string }; Returns: Json
                           },
"client_hub_tier_progress":
{ Args: { "p_business_id": string,"p_session_token": string }; Returns: Json
                           },
"client_hub_verify_code":
{ Args: { "p_challenge_id": string,"p_client_ip": unknown,"p_code": string,"p_email": string }; Returns: {
              "account_id": string,"email": string,"expires_at": string,"session_token": string,"status": string
            }[]
                           },
"client_online_money":
{ Args: { "p_appointment_id"?: string,"p_business_id": string }; Returns: Json
                           },
"client_payment_claim":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"client_payment_policy":
{ Args: { "p_service_id": string,"p_slug": string }; Returns: Json
                           },
"client_payment_rule":
{ Args: { "p_business_id": string,"p_rule"?: Json,"p_service_id": string }; Returns: Json
                           },
"client_payment_rule_all":
{ Args: { "p_business_id": string,"p_rule": Json }; Returns: Json
                           },
"client_payment_settle":
{ Args: { "p_id": string,"p_ref": string,"p_success": boolean }; Returns: boolean
                           },
"client_payout_claim":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"client_phone_resolve":
{ Args: { "p_accept": boolean,"p_business_id": string,"p_client_id": string,"p_expected_version": number,"p_source_id": string }; Returns: undefined
                           },
"client_phone_suggestion":
{ Args: { "p_business_id": string,"p_client_id": string }; Returns: Json
                           },
"client_refund_event":
{ Args: { "p_account": string,"p_object": Json }; Returns: string
                           },
"client_refund_given":
{ Args: { "p_business_id": string,"p_id": string,"p_method": string }; Returns: boolean
                           },
"client_refund_retry":
{ Args: { "p_business_id": string,"p_id": string }; Returns: boolean
                           },
"client_request_fee":
{ Args: { "p_appointment_id": string,"p_business_id": string }; Returns: boolean
                           },
"closure_commit":
{ Args: { "p_business_id": string,"p_decisions": Json,"p_end_date": string,"p_message": string,"p_reason": string,"p_request_id": string,"p_start_date": string }; Returns: Json
                           },
"closure_preview":
{ Args: { "p_business_id": string,"p_end_date": string,"p_start_date": string }; Returns: Json
                           },
"commit_appointment_series":
{ Args: { "p_business_id": string,"p_preview_version": string,"p_request_id": string,"p_selected": Json }; Returns: Json
                           },
"commit_crm_import":
{ Args: { "p_business_id": string,"p_job_id": string,"p_mapping_version": string,"p_request_id": string }; Returns: Json
                           },
"complete_onboarding":
{ Args: { "p_buffer_minutes"?: number,"p_business_name": string,"p_cancellation_policy"?: string,"p_contact_email"?: string,"p_description"?: string,"p_first_name": string,"p_last_name": string,"p_location"?: string,"p_maximum_booking_advance_days"?: number,"p_minimum_booking_notice_minutes"?: number,"p_phone"?: string,"p_slug": string,"p_timezone"?: string }; Returns: {
              "business_id": string,"business_name": string,"slug": string,"timezone": string
            }[]
                           },
"complete_site_photo_purge":
{ Args: { "p_asset_id": string,"p_business_id": string,"p_scope": string }; Returns: undefined
                           },
"confirm_site_asset":
{ Args: { "p_actor": string,"p_asset_id": string,"p_business_id": string,"p_byte_size": number,"p_content_type": string,"p_height": number,"p_width": number }; Returns: undefined
                           },
"consent_confirm":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"consent_confirmation_read":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"consent_confirmation_sent":
{ Args: { "p_token_hash": string }; Returns: undefined
                           },
"consent_notice":
{ Args: { "p_slug": string }; Returns: Json
                           },
"consent_request_from_booking":
{ Args: { "p_appointment_id": string,"p_channels": Json,"p_information_version": string,"p_notice_version": string,"p_token_hash": string }; Returns: Json
                           },
"consent_text_activate":
{ Args: { "p_expected_sha256": string,"p_note": string,"p_version": string }; Returns: Json
                           },
"consent_text_register":
{ Args: { "p_body": string,"p_kind": string,"p_version": string }; Returns: Json
                           },
"consent_text_show":
{ Args: { "p_version": string }; Returns: Json
                           },
"consent_texts_current":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"consent_texts_list":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"create_beta_invitation":
{ Args: { "p_email": string,"p_expires_at": string,"p_note"?: string,"p_token_hash": string }; Returns: string
                           },
"create_booking_request":
{ Args: { "p_booking": Json,"p_brief": string,"p_client_ip": unknown,"p_photos": Json }; Returns: Json
                           },
"create_form_template":
{ Args: { "p_business_id": string,"p_draft": Json,"p_request_id": string }; Returns: Json
                           },
"create_group_quote":
{ Args: { "p_business_id": string,"p_draft": Json,"p_request_id": string,"p_token_hash": string }; Returns: Json
                           },
"create_public_booking":
{ Args: { "p_client_ip": unknown,"p_email": string,"p_expected_duration_minutes"?: number,"p_expected_price_cents"?: number,"p_first_name": string,"p_last_name"?: string,"p_option_choice_ids"?: (string)[],"p_phone"?: string,"p_quote_ref"?: string,"p_request_id": string,"p_service_id": string,"p_slug": string,"p_starts_at": string }; Returns: {
              "appointment_id": string,"business_name": string,"currency": string,"duration_minutes": number,"ends_at": string,"options": Json,"price_cents": number,"replayed": boolean,"service_name": string,"starts_at": string,"status": string,"timezone": string
            }[]
                           },
"create_public_booking_with_travel":
{ Args: { "p_access_notes"?: string,"p_client_ip": unknown,"p_email": string,"p_expected_duration_minutes"?: number,"p_expected_price_cents"?: number,"p_first_name": string,"p_last_name"?: string,"p_option_choice_ids"?: (string)[],"p_phone"?: string,"p_quote_ref"?: string,"p_request_id": string,"p_service_address"?: string,"p_service_city"?: string,"p_service_id": string,"p_service_lat"?: number,"p_service_lng"?: number,"p_service_postal_code"?: string,"p_slug": string,"p_starts_at": string }; Returns: {
              "appointment_id": string,"business_name": string,"currency": string,"duration_minutes": number,"ends_at": string,"options": Json,"price_cents": number,"replayed": boolean,"service_name": string,"starts_at": string,"status": string,"timezone": string
            }[]
                           },
"create_service":
{ Args: { "p_active"?: boolean,"p_business_id": string,"p_category_id"?: string,"p_description"?: string,"p_display_order"?: number,"p_duration_minutes": number,"p_name": string,"p_price_cents": number,"p_request_id": string }; Returns: {
              "service_id": string,"status": string
            }[]
                           },
"create_service_category":
{ Args: { "p_business_id": string,"p_name": string,"p_request_id": string,"p_visible"?: boolean }; Returns: {
              "category_id": string,"status": string
            }[]
                           },
"create_site_asset":
{ Args: { "p_actor": string,"p_business_id": string,"p_byte_size": number,"p_content_type": string }; Returns: string
                           },
"create_staff_member":
{ Args: { "p_bookable": boolean,"p_business_id": string,"p_display_name": string,"p_operation_id": string,"p_service_ids": (string)[] }; Returns: Json
                           },
"crm_assert_member":
{ Args: { "p_business_id": string }; Returns: undefined
                           },
"crm_canonical_email":
{ Args: { "p_value": string }; Returns: string
                           },
"crm_canonical_note_content":
{ Args: { "p_value": string }; Returns: string
                           },
"crm_client_activity":
{ Args: { "p_as_of": string,"p_business_id": string,"p_client_id"?: string }; Returns: {
              "cancelled_count": number,"client_id": string,"completed_count": number,"first_completed_at": string,"last_completed_at": string,"next_appointment_id": string,"next_starts_at": string,"no_show_count": number,"past_confirmed_count": number,"upcoming_count": number
            }[]
                           },
"crm_client_profile":
{ Args: { "p_business_id": string,"p_client_id": string,"p_upcoming_limit"?: number }; Returns: Json
                           },
"crm_client_timeline":
{ Args: { "p_as_of"?: string,"p_before_at"?: string,"p_before_id"?: string,"p_business_id": string,"p_client_id": string,"p_limit"?: number }; Returns: {
              "as_of": string,"data": Json,"event_id": string,"kind": string,"occurred_at": string
            }[]
                           },
"crm_create_client":
{ Args: { "p_business_id": string,"p_email"?: string,"p_first_name": string,"p_last_name"?: string,"p_phone"?: string,"p_request_id"?: string }; Returns: {
              "client_id": string,"status": string
            }[]
                           },
"crm_create_client_note":
{ Args: { "p_business_id": string,"p_client_id": string,"p_content": string,"p_request_id": string }; Returns: {
              "note_id": string,"status": string
            }[]
                           },
"crm_delete_client_note":
{ Args: { "p_business_id": string,"p_client_id": string,"p_expected_version": number,"p_note_id": string }; Returns: {
              "note_id": string,"status": string
            }[]
                           },
"crm_duplicate_candidates":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"crm_export_assert_owner":
{ Args: { "p_business_id": string }; Returns: undefined
                           },
"crm_export_count":
{ Args: { "p_business_id": string,"p_scope": string }; Returns: number
                           },
"crm_export_job_json":
{ Args: { "p_job": Database["public"]['Tables']["crm_export_jobs"]['Row'],"p_now": string }; Returns: Json
                           },
"crm_export_list":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"crm_export_request":
{ Args: { "p_business_id": string,"p_request_id": string,"p_scope": string }; Returns: Json
                           },
"crm_export_revoke":
{ Args: { "p_business_id": string,"p_job_id": string }; Returns: Json
                           },
"crm_export_rows":
{ Args: { "p_business_id": string,"p_job_id": string }; Returns: Json
                           },
"crm_list_client_notes":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_business_id": string,"p_client_id": string,"p_limit"?: number }; Returns: Json
                           },
"crm_list_clients":
{ Args: { "p_after_at"?: string,"p_after_count"?: number,"p_after_id"?: string,"p_after_text"?: string,"p_as_of"?: string,"p_business_id": string,"p_filter"?: string,"p_limit"?: number,"p_query"?: string,"p_sort"?: string }; Returns: Json
                           },
"crm_name_key":
{ Args: { "p_first_name": string,"p_last_name": string }; Returns: string
                           },
"crm_phone_key":
{ Args: { "p_phone": string }; Returns: string
                           },
"crm_set_duplicate_dismissed":
{ Args: { "p_business_id": string,"p_client_id": string,"p_dismissed": boolean,"p_other_id": string }; Returns: Json
                           },
"crm_update_client":
{ Args: { "p_business_id": string,"p_client_id": string,"p_email"?: string,"p_expected_version": number,"p_first_name": string,"p_last_name"?: string,"p_phone"?: string }; Returns: {
              "client_id": string,"queued_emails_to_other_address": number,"status": string,"upcoming_with_other_email": number
            }[]
                           },
"crm_update_client_note":
{ Args: { "p_business_id": string,"p_client_id": string,"p_content": string,"p_expected_version": number,"p_note_id": string }; Returns: {
              "note_id": string,"status": string
            }[]
                           },
"decline_booking_request":
{ Args: { "p_booking_request_id": string,"p_business_id": string,"p_reason"?: string }; Returns: Json
                           },
"delete_service_category":
{ Args: { "p_business_id": string,"p_category_id": string }; Returns: undefined
                           },
"delete_service_photo":
{ Args: { "p_business_id": string,"p_photo_id": string }; Returns: Json
                           },
"delete_site_asset":
{ Args: { "p_actor": string,"p_asset_id": string,"p_business_id": string }; Returns: string
                           },
"discard_abandoned_site_assets":
{ Args: { "p_limit": number }; Returns: number
                           },
"discard_site_asset":
{ Args: { "p_actor": string,"p_asset_id": string,"p_business_id": string }; Returns: undefined
                           },
"duplicate_service":
{ Args: { "p_business_id": string,"p_name"?: string,"p_request_id": string,"p_service_id": string }; Returns: {
              "service_id": string,"status": string
            }[]
                           },
"email_image_add":
{ Args: { "p_business_id": string,"p_kind": string }; Returns: string
                           },
"email_images_purged":
{ Args: { "p_ids": (string)[] }; Returns: undefined
                           },
"email_images_to_purge":
{ Args: { "p_limit": number }; Returns: string[]
                           },
"email_look":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"email_look_to_send":
{ Args: { "p_business_id"?: string,"p_offer_id"?: string }; Returns: Json
                           },
"email_outbox_claim":
{ Args: { "p_business_id"?: string,"p_limit"?: number,"p_per_business"?: number }; Returns: Json
                           },
"email_outbox_complete":
{ Args: { "p_claim_id": string,"p_id": string,"p_provider_message_id"?: string }; Returns: boolean
                           },
"email_outbox_fail":
{ Args: { "p_claim_id": string,"p_error_code": string,"p_id": string,"p_outcome"?: string }; Returns: string
                           },
"email_outbox_prepare":
{ Args: { "p_appointment_version": number,"p_claim_id": string,"p_id": string,"p_message": Json }; Returns: Json
                           },
"email_outbox_release":
{ Args: { "p_claim_id": string,"p_id": string }; Returns: boolean
                           },
"email_set_look":
{ Args: { "p_business_id": string,"p_expected_version": number,"p_look": Json }; Returns: Json
                           },
"erase_group_quote_personal_data":
{ Args: { "p_business_id": string,"p_quote_id": string }; Returns: Json
                           },
"expire_site_photo_conversions":
{ Args: { "p_limit": number }; Returns: number
                           },
"fail_site_photo_purge":
{ Args: { "p_asset_id": string,"p_business_id": string,"p_scope": string }; Returns: undefined
                           },
"get_available_slots":
{ Args: { "p_date": string,"p_option_choice_ids"?: (string)[],"p_service_id": string,"p_slug": string }; Returns: {
              "ends_at": string,"local_ends_at": string,"local_starts_at": string,"starts_at": string
            }[]
                           },
"get_catalog":
{ Args: { "p_business_id": string,"p_service_id"?: string }; Returns: Json
                           },
"get_ical_feed_appointments":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"get_public_availability":
{ Args: { "p_date": string,"p_option_choice_ids"?: (string)[],"p_service_id": string,"p_slug": string }; Returns: Json
                           },
"get_public_availability_calendar":
{ Args: { "p_from": string,"p_option_choice_ids"?: (string)[],"p_service_id": string,"p_slug": string,"p_to": string }; Returns: Json
                           },
"get_public_booking_paused":
{ Args: { "p_slug": string }; Returns: boolean
                           },
"get_public_business":
{ Args: { "p_slug": string }; Returns: {
              "cancellation_policy": string,"client_term": string,"currency": string,"description": string,"location": string,"logo_path": string,"maximum_booking_advance_days": number,"minimum_booking_notice_minutes": number,"name": string,"require_client_phone": boolean,"slot_interval_minutes": number,"slug": string,"timezone": string,"today": string,"waitlist_enabled": boolean
            }[]
                           },
"get_public_business_hours":
{ Args: { "p_slug": string }; Returns: {
              "ends_at": string,"starts_at": string,"weekday": number
            }[]
                           },
"get_public_business_reviews":
{ Args: { "p_offset"?: number,"p_slug": string }; Returns: Json
                           },
"get_public_catalog":
{ Args: { "p_slug": string }; Returns: Json
                           },
"get_public_clients_word":
{ Args: { "p_slug": string }; Returns: string
                           },
"get_public_group_quote":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"get_public_next_slots":
{ Args: { "p_slug": string }; Returns: {
              "ends_at": string,"local_ends_at": string,"local_starts_at": string,"service_id": string,"starts_at": string
            }[]
                           },
"get_public_service_photos":
{ Args: { "p_slug": string }; Returns: {
              "alt_text": string,"id": string,"position": number,"service_id": string
            }[]
                           },
"get_public_services":
{ Args: { "p_slug": string }; Returns: {
              "currency": string,"description": string,"display_order": number,"duration_minutes": number,"id": string,"name": string,"price_cents": number
            }[]
                           },
"get_public_site":
{ Args: { "p_slug": string }; Returns: {
              "config": Json,"number": number,"plan": string,"published_at": string,"schema_version": number,"unavailable_assets": (string)[],"version_id": string
            }[]
                           },
"get_public_travel_config":
{ Args: { "p_slug": string }; Returns: Json
                           },
"get_team":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"group_quote_claim_acceptance":
{ Args: { "p_quote_id": string }; Returns: {
              "business_name": string,"claimed_at": string,"client_name": string,"currency": string,"email": string,"quote_id": string,"title": string,"total_cents": number
            }[]
                           },
"group_quote_settle_acceptance":
{ Args: { "p_claimed_at": string,"p_quote_id": string,"p_sent": boolean }; Returns: boolean
                           },
"group_quotes_purge":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"growth_authorize":
{ Args: { "p_fence": number,"p_occurrence_id": string,"p_unsubscribe_token_hash": string }; Returns: Json
                           },
"growth_claim":
{ Args: { "p_lease_seconds": number,"p_limit": number }; Returns: {
              "fence": number,"occurrence_id": string
            }[]
                           },
"growth_estimate":
{ Args: { "p_business_id": string,"p_channel": string,"p_criteria": Json,"p_message": string }; Returns: Json
                           },
"growth_read":
{ Args: { "p_business_id": string,"p_campaign_id": string }; Returns: Json
                           },
"growth_report":
{ Args: { "p_actual_units"?: number,"p_fence": number,"p_occurrence_id": string,"p_outcome": string,"p_provider_ref"?: string }; Returns: string
                           },
"growth_schedule":
{ Args: { "p_business_id": string,"p_estimate_id": string,"p_max_units": number,"p_request_id": string }; Returns: Json
                           },
"growth_set_state":
{ Args: { "p_action": string,"p_business_id": string,"p_campaign_id": string,"p_expected_version": number,"p_request_id": string }; Returns: Json
                           },
"growth_uncertain":
{ Args: { "p_limit": number }; Returns: {
              "channel": string,"fence": number,"occurrence_id": string
            }[]
                           },
"has_business_role":
{ Args: { "accepted_roles": (Database["public"]['Enums']["business_member_role"])[],"target_business_id": string }; Returns: boolean
                           },
"is_business_member":
{ Args: { "target_business_id": string }; Returns: boolean
                           },
"issue_gift_card":
{ Args: { "p_amount_cents": number,"p_business_id": string,"p_buyer_name": string,"p_code": string,"p_personal_message"?: string,"p_recipient_email"?: string,"p_recipient_name": string,"p_request_id"?: string,"p_valid_months"?: number }; Returns: Json
                           },
"issue_unsubscribe_link":
{ Args: { "p_business_id": string,"p_channel": string,"p_client_id": string,"p_token_hash": string }; Returns: string
                           },
"list_form_templates":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"list_group_quotes":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"loyalty_adjust_points":
{ Args: { "p_business_id": string,"p_client_id": string,"p_points_delta": number,"p_reason": string,"p_request_id": string }; Returns: string
                           },
"loyalty_cancel_redemption":
{ Args: { "p_business_id": string,"p_reason"?: string,"p_redemption_id": string }; Returns: undefined
                           },
"loyalty_card_look":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"loyalty_client_ledger":
{ Args: { "p_before_seq"?: number,"p_business_id": string,"p_client_id": string,"p_limit"?: number }; Returns: {
              "appointment_id": string,"award_generation": number,"balance_after": number,"created_at": string,"created_by": string,"details": Json,"id": string,"points_delta": number,"reason": string,"redemption": Json,"reversed_by_event_id": string,"reverses_event_id": string,"seq": number,"type": Database["public"]['Enums']["loyalty_event_type"]
            }[]
                           },
"loyalty_client_summary":
{ Args: { "p_business_id": string,"p_client_id": string }; Returns: Json
                           },
"loyalty_client_tier_progress":
{ Args: { "p_business_id": string,"p_client_id": string }; Returns: Json
                           },
"loyalty_configure_program":
{ Args: { "p_accrual_mode": Database["public"]['Enums']["loyalty_accrual_mode"],"p_active": boolean,"p_business_id": string,"p_expected_version": number,"p_points_per_completed_appointment": number,"p_points_per_euro"?: number }; Returns: number
                           },
"loyalty_create_reward":
{ Args: { "p_active": boolean,"p_business_id": string,"p_description": string,"p_name": string,"p_points_required": number,"p_request_id": string,"p_reward_type": Database["public"]['Enums']["reward_type"],"p_reward_value": number,"p_service_id": string }; Returns: string
                           },
"loyalty_fulfil_redemption":
{ Args: { "p_appointment_id"?: string,"p_business_id": string,"p_redemption_id": string }; Returns: undefined
                           },
"loyalty_get_growth_rules":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"loyalty_redeem_reward":
{ Args: { "p_business_id": string,"p_client_id": string,"p_request_id": string,"p_reward_id": string }; Returns: string
                           },
"loyalty_reverse_adjustment":
{ Args: { "p_business_id": string,"p_entry_id": string,"p_reason"?: string }; Returns: string
                           },
"loyalty_set_card_look":
{ Args: { "p_business_id": string,"p_expected_version": number,"p_look": Json }; Returns: Json
                           },
"loyalty_set_growth_rules":
{ Args: { "p_business_id": string,"p_expected_version": number,"p_referral_points": number,"p_tiers": Json,"p_window_days": number }; Returns: Json
                           },
"loyalty_set_service_rule":
{ Args: { "p_business_id": string,"p_points": number,"p_service_id": string }; Returns: undefined
                           },
"loyalty_update_reward":
{ Args: { "p_active": boolean,"p_business_id": string,"p_description": string,"p_expected_version": number,"p_name": string,"p_points_required": number,"p_reward_id": string,"p_reward_value": number,"p_service_id": string }; Returns: number
                           },
"mark_appointment_en_route":
{ Args: { "p_appointment_id": string,"p_business_id": string }; Returns: string
                           },
"marketing_client_consent_history":
{ Args: { "p_business_id": string,"p_client_id": string }; Returns: Json
                           },
"marketing_client_consents":
{ Args: { "p_business_id": string,"p_client_id": string }; Returns: Json
                           },
"marketing_set_consent":
{ Args: { "p_action": string,"p_business_id": string,"p_channel": string,"p_client_id": string,"p_proof_version": string,"p_purpose": string,"p_request_id": string }; Returns: Json
                           },
"member_site_photo":
{ Args: { "p_actor": string,"p_asset_id": string,"p_business_id": string }; Returns: boolean
                           },
"money_book":
{ Args: { "p_business_id": string,"p_month"?: string }; Returns: Json
                           },
"money_correct":
{ Args: { "p_business_id": string,"p_id": string }; Returns: boolean
                           },
"money_receive":
{ Args: { "p_amount": number,"p_appointment_id"?: string,"p_business_id": string,"p_day"?: string,"p_due"?: number,"p_kind": string,"p_label"?: string,"p_method": string,"p_request_id": string }; Returns: string
                           },
"money_spend":
{ Args: { "p_amount": number,"p_business_id": string,"p_day"?: string,"p_label": string,"p_monthly"?: boolean,"p_request_id": string }; Returns: string
                           },
"money_spend_end":
{ Args: { "p_business_id": string,"p_id": string,"p_remove": boolean }; Returns: boolean
                           },
"move_service_category":
{ Args: { "p_business_id": string,"p_category_id": string,"p_offset": number }; Returns: undefined
                           },
"my_beta_access":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"offer_quote":
{ Args: { "p_client_ip": unknown,"p_coupon": string,"p_option_choice_ids": (string)[],"p_service_id": string,"p_slug": string,"p_starts_at": string }; Returns: Json
                           },
"package_book":
{ Args: { "p_business_id": string,"p_package_id": string,"p_request_id": string,"p_starts_at": string }; Returns: Json
                           },
"package_issue":
{ Args: { "p_business_id": string,"p_client_id": string,"p_request_id": string,"p_service_id": string,"p_sessions": number,"p_title": string }; Returns: string
                           },
"package_list":
{ Args: { "p_business_id": string,"p_client_id": string }; Returns: Json
                           },
"pending_site_photo_purges":
{ Args: { "p_before": string,"p_limit": number }; Returns: {
              "asset_id": string,"attempts": number,"business_id": string,"scope": string
            }[]
                           },
"platform_billing_summary":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"platform_cancel_scheduled":
{ Args: { "p_business_id": string,"p_command_id": string,"p_operation_id": string }; Returns: Json
                           },
"platform_checkout_target":
{ Args: { "p_business_id": string,"p_command_id": string }; Returns: Json
                           },
"platform_claim_trial_emails":
{ Args: Record<PropertyKey, never>; Returns: {
              "business_id": string,"email": string,"ends_at": string,"kind": string
            }[]
                           },
"platform_claim_welcome":
{ Args: { "p_business_id": string }; Returns: {
              "business_id": string,"claimed_at": string,"email": string
            }[]
                           },
"platform_confirm_change":
{ Args: { "p_business_id": string,"p_expected_revision": number,"p_operation_id": string,"p_quote_id": string }; Returns: Json
                           },
"platform_due_renewals":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"platform_forget_stripe_subscription":
{ Args: { "p_business_id": string,"p_subscription_id": string }; Returns: undefined
                           },
"platform_give_feedback":
{ Args: { "p_answer": string,"p_business_id": string,"p_disliked": string,"p_kind": string,"p_liked": string,"p_note": string }; Returns: undefined
                           },
"platform_ingest_event":
{ Args: { "p_event": Json }; Returns: string
                           },
"platform_link_stripe_customer":
{ Args: { "p_business_id": string,"p_customer_id": string }; Returns: string
                           },
"platform_list_invoices":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"platform_list_offers":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"platform_quote_change":
{ Args: { "p_business_id": string,"p_expected_revision": number,"p_promo_code": string,"p_target_cadence": string,"p_target_plan": string }; Returns: Json
                           },
"platform_request_cancellation":
{ Args: { "p_business_id": string,"p_expected_revision": number,"p_operation_id": string }; Returns: Json
                           },
"platform_reserve_renewal_charge":
{ Args: { "p_amount_minor": number,"p_business_id": string,"p_period_end": string }; Returns: string
                           },
"platform_run_due":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"platform_set_flag":
{ Args: { "p_enabled": boolean,"p_key": string,"p_note": string }; Returns: Json
                           },
"platform_settle_trial_email":
{ Args: { "p_business_id": string,"p_kind": string }; Returns: undefined
                           },
"platform_settle_welcome":
{ Args: { "p_business_id": string,"p_claimed_at": string,"p_sent": boolean }; Returns: boolean
                           },
"platform_stripe_customer":
{ Args: { "p_business_id": string }; Returns: string
                           },
"platform_stripe_subscriptions":
{ Args: { "p_business_id"?: string }; Returns: Json
                           },
"platform_undo_cancellation":
{ Args: { "p_business_id": string,"p_expected_revision": number,"p_operation_id": string }; Returns: Json
                           },
"practitioner_agenda":
{ Args: { "p_business_id": string,"p_from": string,"p_to": string }; Returns: Json
                           },
"practitioner_agenda_days":
{ Args: { "p_business_id": string,"p_days"?: number,"p_from_date"?: string }; Returns: Json
                           },
"preview_appointment_series":
{ Args: { "p_business_id": string,"p_client_id": string,"p_count": number,"p_first_local_start": string,"p_option_choice_ids": (string)[],"p_repeat_every_weeks": number,"p_service_id": string,"p_until_local_date": string }; Returns: Json
                           },
"preview_crm_import":
{ Args: { "p_business_id": string,"p_file_name": string,"p_mapping_version": string,"p_rows": Json }; Returns: Json
                           },
"privacy_erase_client":
{ Args: { "p_business_id": string,"p_client_id": string,"p_expected_version": number }; Returns: Json
                           },
"privacy_export_client":
{ Args: { "p_business_id": string,"p_client_id": string }; Returns: Json
                           },
"pro_booking_notification_feed":
{ Args: { "p_membership_id": string }; Returns: {
              "appointment_id": string,"created_at": string,"is_read": boolean,"service": string,"starts_at": string
            }[]
                           },
"promotion_create":
{ Args: { "p_business_id": string,"p_input": Json }; Returns: Json
                           },
"promotion_list":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"promotion_set_state":
{ Args: { "p_business_id": string,"p_expected_version": number,"p_promotion_id": string,"p_state": string }; Returns: Json
                           },
"public_site_photo":
{ Args: { "p_asset_id": string,"p_slug": string }; Returns: string
                           },
"publish_form_template":
{ Args: { "p_business_id": string,"p_expected_draft_version": number,"p_request_id": string,"p_template_id": string }; Returns: Json
                           },
"publish_site":
{ Args: { "p_actor": string,"p_business_id": string,"p_expected_revision": number }; Returns: {
              "created": boolean,"number": number,"published_at": string,"version_id": string
            }[]
                           },
"quote_public_service":
{ Args: { "p_option_choice_ids"?: (string)[],"p_service_id": string,"p_slug": string }; Returns: {
              "currency": string,"duration_minutes": number,"options": Json,"price_cents": number,"service_name": string
            }[]
                           },
"read_form_template":
{ Args: { "p_business_id": string,"p_template_id": string }; Returns: Json
                           },
"read_member_preferences":
{ Args: { "p_business_id": string }; Returns: {
              "accent": string,"ambiance": string,"color_mode": string,"incarnation": string,"membership_id": string,"motion": string,"style": string,"version": number
            }[]
                           },
"read_visit_forms":
{ Args: { "p_appointment_id": string,"p_business_id": string }; Returns: Json
                           },
"receipt_history":
{ Args: { "p_business_id": string,"p_client_id": string,"p_offset"?: number }; Returns: {
              "appointment_id": string,"document_id": string,"issued_at": string,"kind": string,"serial": number,"state": string
            }[]
                           },
"receipt_profile":
{ Args: { "p_business_id": string,"p_client_id"?: string,"p_profile": Json }; Returns: undefined
                           },
"receipt_read":
{ Args: { "p_appointment_id": string,"p_business_id": string,"p_kind": string }; Returns: Json
                           },
"receipt_settings":
{ Args: { "p_business_id": string,"p_client_id"?: string }; Returns: Json
                           },
"record_site_photo_orphan_deletions":
{ Args: { "p_deleted": (string)[],"p_failed": (string)[],"p_run": string }; Returns: undefined
                           },
"record_team_invitation_signup":
{ Args: { "p_email": string,"p_token_hash": string,"p_user_id": string }; Returns: string
                           },
"redeem_gift_card":
{ Args: { "p_amount_cents": number,"p_appointment_id"?: string,"p_business_id": string,"p_gift_card_id": string,"p_note"?: string,"p_request_id": string }; Returns: Json
                           },
"referral_claim":
{ Args: { "p_appointment_id": string,"p_code": string }; Returns: string
                           },
"release_site_photo_reconciliation":
{ Args: { "p_run": string }; Returns: undefined
                           },
"rename_business_slug":
{ Args: { "p_business_id": string,"p_expected_slug": string,"p_slug": string }; Returns: string
                           },
"reorder_service_categories":
{ Args: { "p_business_id": string,"p_category_ids": (string)[] }; Returns: undefined
                           },
"reorder_service_photos":
{ Args: { "p_business_id": string,"p_photo_ids": (string)[],"p_service_id": string }; Returns: undefined
                           },
"reorder_services":
{ Args: { "p_business_id": string,"p_service_ids": (string)[] }; Returns: undefined
                           },
"replace_business_hours":
{ Args: { "p_business_id": string,"p_expected": Json,"p_hours": Json }; Returns: {
              "business_id": string,
"created_at": string,
"ends_at": string,
"id": string,
"starts_at": string,
"updated_at": string,
"weekday": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "business_hours"
        isOneToOne: false
        isSetofReturn: true
      } },
"replace_business_travel_settings":
{ Args: { "p_arrival_window_minutes": number,"p_business_id": string,"p_en_route_eta_minutes": number,"p_enabled": boolean,"p_require_access_notes": boolean,"p_travel_buffer_minutes": number,"p_travel_fee_cents": number,"p_zones"?: Json }; Returns: Json
                           },
"resolve_public_code":
{ Args: { "p_code": string }; Returns: {
              "hostname": string,"slug": string
            }[]
                           },
"resolve_public_service_photo":
{ Args: { "p_photo_id": string,"p_slug": string }; Returns: {
              "mime_type": string,"size_bytes": number,"storage_path": string
            }[]
                           },
"restore_site_version":
{ Args: { "p_actor": string,"p_business_id": string,"p_expected_revision": number,"p_version_id": string }; Returns: number
                           },
"review_visit_form":
{ Args: { "p_assignment_id": string,"p_business_id": string,"p_expected_version": number,"p_request_id": string }; Returns: Json
                           },
"revoke_beta_invitation":
{ Args: { "p_invitation_id": string }; Returns: undefined
                           },
"revoke_business_ical_feed":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"revoke_group_quote":
{ Args: { "p_business_id": string,"p_quote_id": string }; Returns: Json
                           },
"revoke_site_asset":
{ Args: { "p_actor": string,"p_asset_id": string,"p_business_id": string }; Returns: undefined
                           },
"revoke_site_asset_for_privacy":
{ Args: { "p_asset_id": string,"p_business_id": string }; Returns: undefined
                           },
"revoke_team_access":
{ Args: { "p_business_id": string,"p_expected_revision": number,"p_operation_id": string,"p_staff_id": string }; Returns: Json
                           },
"revoke_visit_form":
{ Args: { "p_assignment_id": string,"p_business_id": string,"p_expected_version": number,"p_request_id": string }; Returns: Json
                           },
"rotate_business_ical_feed":
{ Args: { "p_business_id": string,"p_token_hash": string }; Returns: Json
                           },
"rotate_team_invitation_token":
{ Args: { "p_business_id": string,"p_operation_id": string,"p_token_hash": string }; Returns: boolean
                           },
"save_form_draft":
{ Args: { "p_business_id": string,"p_draft": Json,"p_expected_draft_version": number,"p_request_id": string,"p_template_id": string }; Returns: Json
                           },
"save_member_preferences":
{ Args: { "p_business_id": string,"p_changes": Json,"p_expected_incarnation": string,"p_expected_version": number,"p_membership_id": string }; Returns: {
              "accent": string,"ambiance": string,"color_mode": string,"incarnation": string,"membership_id": string,"motion": string,"status": string,"style": string,"version": number
            }[]
                           },
"save_site_draft":
{ Args: { "p_actor": string,"p_business_id": string,"p_config": Json,"p_expected_revision": number,"p_schema_version": number }; Returns: number
                           },
"search_clients":
{ Args: { "p_business_id": string,"p_limit"?: number,"p_query": string }; Returns: {
              "email": string,"first_name": string,"id": string,"last_name": string,"phone": string
            }[]
                           },
"send_team_invitation":
{ Args: { "p_business_id": string,"p_email": string,"p_expected_revision": number,"p_operation_id": string,"p_role": string,"p_staff_id": string,"p_token_hash": string }; Returns: Json
                           },
"service_processing":
{ Args: { "p_business_id": string,"p_phases"?: Json,"p_service_id": string }; Returns: Json
                           },
"set_booking_policy":
{ Args: { "p_business_id": string,"p_cancellation_lead_minutes": number,"p_reschedule_lead_minutes": number }; Returns: Json
                           },
"set_business_date_hours":
{ Args: { "p_business_id": string,"p_date": string,"p_ends_at"?: string,"p_expected_ends_at"?: string,"p_expected_starts_at"?: string,"p_starts_at"?: string }; Returns: undefined
                           },
"set_business_date_ranges":
{ Args: { "p_business_id": string,"p_date": string,"p_expected": Json,"p_ranges": Json }; Returns: {
              "business_id": string,
"date": string,
"ends_at": string,
"starts_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "business_date_hours"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_business_legal_profile":
{ Args: { "p_address": string,"p_business_id": string,"p_contact_email": string,"p_legal_name": string,"p_registration_number": string }; Returns: Json
                           },
"set_reminder_settings":
{ Args: { "p_business_id": string,"p_email"?: boolean,"p_sms"?: boolean }; Returns: Json
                           },
"set_service_options":
{ Args: { "p_business_id": string,"p_deleted_choice_ids"?: (string)[],"p_deleted_option_ids"?: (string)[],"p_expected_version": number,"p_options": Json,"p_service_id": string }; Returns: number
                           },
"set_site_plan":
{ Args: { "p_business_id": string,"p_plan": string }; Returns: undefined
                           },
"set_waitlist_enabled":
{ Args: { "p_business_id": string,"p_enabled": boolean }; Returns: boolean
                           },
"sign_in_begin":
{ Args: { "p_client_ip": unknown,"p_email": string }; Returns: number
                           },
"sign_in_settle":
{ Args: { "p_client_ip": unknown,"p_email": string,"p_proven": boolean }; Returns: undefined
                           },
"site_domain_begin_check":
{ Args: { "p_business_id": string,"p_domain_id": string,"p_expected_generation": number,"p_fallback": string,"p_target": string }; Returns: Json
                           },
"site_domain_detach":
{ Args: { "p_business_id": string,"p_domain_id": string,"p_expected_generation": number,"p_request_id": string }; Returns: Json
                           },
"site_domain_read":
{ Args: { "p_business_id": string,"p_fallback": string,"p_target": string }; Returns: Json
                           },
"site_domain_report":
{ Args: { "p_domain_id": string,"p_generation": number,"p_outcome": string,"p_reason": string }; Returns: string
                           },
"site_domain_request":
{ Args: { "p_business_id": string,"p_fallback": string,"p_hostname": string,"p_request_id": string,"p_target": string }; Returns: Json
                           },
"site_domain_route":
{ Args: { "p_hostname": string }; Returns: {
              "domain_id": string,"generation": number,"slug": string,"state": string
            }[]
                           },
"site_domain_tls_allowed":
{ Args: { "p_hostname": string }; Returns: boolean
                           },
"site_domains_claim":
{ Args: { "p_every_seconds": number,"p_limit": number }; Returns: {
              "challenge": string,"domain_id": string,"generation": number,"hostname": string,"state": string
            }[]
                           },
"site_domains_due":
{ Args: { "p_limit": number }; Returns: {
              "challenge": string,"domain_id": string,"generation": number,"hostname": string,"state": string
            }[]
                           },
"site_photo_conversion_writable":
{ Args: { "p_asset_id": string,"p_business_id": string }; Returns: boolean
                           },
"site_photo_reconciliation_page":
{ Args: { "p_limit": number,"p_run": string }; Returns: Json
                           },
"site_photo_reconciliation_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"sms_finish_reminder":
{ Args: { "p_appointment_id": string,"p_outcome": string,"p_provider_message_id"?: string }; Returns: boolean
                           },
"sms_next_candidates":
{ Args: { "p_business_id"?: string,"p_limit"?: number }; Returns: Json
                           },
"sms_reserve_reminder":
{ Args: { "p_appointment_id": string }; Returns: Json
                           },
"sms_set_sender":
{ Args: { "p_business_id": string,"p_sender"?: string }; Returns: Json
                           },
"sms_usage":
{ Args: { "p_business_id": string }; Returns: Json
                           },
"team_invitation_email":
{ Args: { "p_token_hash": string }; Returns: {
              "business_name": string,"email": string,"expires_at": string,"inviter_name": string,"role": string
            }[]
                           },
"team_invited_account":
{ Args: { "p_email": string,"p_token_hash": string }; Returns: {
              "state": string,"user_id": string
            }[]
                           },
"unsubscribe_read":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"unsubscribe_undo":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"unsubscribe_withdraw":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"update_service_category":
{ Args: { "p_business_id": string,"p_category_id": string,"p_expected_version": number,"p_name"?: string,"p_visible"?: boolean }; Returns: {
              "display_order": number,"id": string,"name": string,"version": number,"visible": boolean
            }[]
                           },
"update_staff_member":
{ Args: { "p_bookable": boolean,"p_business_id": string,"p_display_name": string,"p_expected_revision": number,"p_operation_id": string,"p_service_ids": (string)[],"p_staff_id": string }; Returns: Json
                           },
"upsert_business_review_settings":
{ Args: { "p_business_id": string,"p_custom_message": string,"p_delay_hours": number,"p_enabled": boolean,"p_google_review_url": string }; Returns: Json
                           },
"void_gift_card":
{ Args: { "p_business_id": string,"p_gift_card_id": string }; Returns: Json
                           },
"waitlist_claim":
{ Args: { "p_client_ip": unknown,"p_expected_quote_revision": string,"p_expected_version": number,"p_offer_id": string,"p_request_id": string,"p_token_hash": string }; Returns: Json
                           },
"waitlist_confirm_request":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"waitlist_create_request":
{ Args: { "p_any_time": boolean,"p_client_ip": unknown,"p_confirm_token_hash": string,"p_email": string,"p_first_name": string,"p_option_choice_ids": (string)[],"p_request_id": string,"p_service_id": string,"p_slug": string,"p_windows": Json }; Returns: Json
                           },
"waitlist_match":
{ Args: { "p_budget"?: number }; Returns: Json
                           },
"waitlist_offer":
{ Args: { "p_offer_id": string,"p_token_hash": string }; Returns: Json
                           }
          }
          Enums: {
            "appointment_status": "confirmed"|"completed"|"cancelled"|"no_show","availability_exception_kind": "closed"|"blocked"|"open_override","business_member_role": "owner"|"admin"|"practitioner","email_event_status": "pending"|"processing"|"sent"|"failed"|"cancelled","email_event_type": "booking_confirmation"|"appointment_reminder"|"appointment_changed"|"appointment_cancelled"|"points_earned"|"reward_unlocked"|"reactivation"|"payment_refunded","loyalty_accrual_mode": "appointment"|"spend","loyalty_event_type": "appointment_completed"|"manual_adjustment"|"reward_redeemed"|"correction"|"referral_reward","reward_redemption_status": "issued"|"fulfilled"|"cancelled","reward_type": "percentage_discount"|"fixed_discount"|"free_service"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "appointment_status": ["confirmed", "completed", "cancelled", "no_show"],"availability_exception_kind": ["closed", "blocked", "open_override"],"business_member_role": ["owner", "admin", "practitioner"],"email_event_status": ["pending", "processing", "sent", "failed", "cancelled"],"email_event_type": ["booking_confirmation", "appointment_reminder", "appointment_changed", "appointment_cancelled", "points_earned", "reward_unlocked", "reactivation", "payment_refunded"],"loyalty_accrual_mode": ["appointment", "spend"],"loyalty_event_type": ["appointment_completed", "manual_adjustment", "reward_redeemed", "correction", "referral_reward"],"reward_redemption_status": ["issued", "fulfilled", "cancelled"],"reward_type": ["percentage_discount", "fixed_discount", "free_service"]
          }
        }
} as const


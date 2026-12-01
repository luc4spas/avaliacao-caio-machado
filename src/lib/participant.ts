import type { Tables } from "@/integrations/supabase/types";

export const PARTICIPANT_PRIVACY_CONSENT_VERSION = "2026-12-01-v1";

export function isValidParticipantEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function getBrazilianWhatsAppDigits(value: string): string {
  let digits = value.replace(/\D/g, "");
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 11);
}

export function formatBrazilianWhatsApp(value: string): string {
  const digits = getBrazilianWhatsAppDigits(value);
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;

  const areaCode = digits.slice(0, 2);
  const number = digits.slice(2);
  if (digits.length <= 6) return `(${areaCode}) ${number}`;
  if (digits.length <= 10) {
    return `(${areaCode}) ${number.slice(0, 4)}-${number.slice(4)}`;
  }
  return `(${areaCode}) ${number.slice(0, 5)}-${number.slice(5)}`;
}

export function isValidBrazilianWhatsApp(value: string): boolean {
  const digits = getBrazilianWhatsAppDigits(value);
  return (digits.length === 10 || digits.length === 11) && digits[0] !== "0";
}

export type ParticipantProfile = Pick<
  Tables<"assessment_profiles">,
  | "email"
  | "email_confirmed_at"
  | "full_name"
  | "registration_consent_at"
  | "registration_consent_version"
  | "user_id"
  | "whatsapp"
>;

export function isParticipantProfileComplete(
  profile: ParticipantProfile | null | undefined,
): profile is ParticipantProfile {
  return Boolean(
    profile?.full_name.trim() &&
    profile.email.trim() &&
    profile.whatsapp.trim() &&
    profile.email_confirmed_at &&
    profile.registration_consent_at &&
    profile.registration_consent_version === PARTICIPANT_PRIVACY_CONSENT_VERSION,
  );
}

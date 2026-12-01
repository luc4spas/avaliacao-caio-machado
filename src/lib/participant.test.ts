import { describe, expect, it } from "vitest";
import {
  formatBrazilianWhatsApp,
  isParticipantProfileComplete,
  isValidBrazilianWhatsApp,
  isValidParticipantEmail,
  PARTICIPANT_PRIVACY_CONSENT_VERSION,
  type ParticipantProfile,
} from "./participant";

const profile: ParticipantProfile = {
  email: "participant@example.com",
  email_confirmed_at: "2026-12-01T10:00:00Z",
  full_name: "Participante",
  registration_consent_at: "2026-12-01T10:00:00Z",
  registration_consent_version: PARTICIPANT_PRIVACY_CONSENT_VERSION,
  user_id: "user-1",
  whatsapp: "+5511999999999",
};

describe("isParticipantProfileComplete", () => {
  it("requires verified contact data and the current privacy consent", () => {
    expect(isParticipantProfileComplete(profile)).toBe(true);
    expect(isParticipantProfileComplete(null)).toBe(false);
    expect(isParticipantProfileComplete({ ...profile, whatsapp: "" })).toBe(false);
    expect(isParticipantProfileComplete({ ...profile, email_confirmed_at: null })).toBe(false);
    expect(isParticipantProfileComplete({ ...profile, registration_consent_version: null })).toBe(
      false,
    );
  });
});

describe("participant registration fields", () => {
  it("accepts common email addresses and rejects incomplete addresses", () => {
    expect(isValidParticipantEmail("participant@example.com")).toBe(true);
    expect(isValidParticipantEmail(" participant@example.com ")).toBe(true);
    expect(isValidParticipantEmail("participant@localhost")).toBe(false);
    expect(isValidParticipantEmail("not-an-email")).toBe(false);
  });

  it("formats Brazilian WhatsApp numbers with DDD and validates 10 or 11 digits", () => {
    expect(formatBrazilianWhatsApp("11987654321")).toBe("(11) 98765-4321");
    expect(formatBrazilianWhatsApp("(11) 3456-7890")).toBe("(11) 3456-7890");
    expect(formatBrazilianWhatsApp("+55 11 98765-4321")).toBe("(11) 98765-4321");
    expect(isValidBrazilianWhatsApp("(11) 98765-4321")).toBe(true);
    expect(isValidBrazilianWhatsApp("(11) 3456-7890")).toBe(true);
    expect(isValidBrazilianWhatsApp("98765-4321")).toBe(false);
  });
});

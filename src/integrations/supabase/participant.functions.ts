import { supabase } from "./client";
import {
  isParticipantProfileComplete,
  PARTICIPANT_PRIVACY_CONSENT_VERSION,
  type ParticipantProfile,
} from "@/lib/participant";
import type { Tables } from "./types";
import type { User } from "@supabase/supabase-js";

export type ParticipantAccess = {
  user: User;
  profile: ParticipantProfile | null;
};

export type ClinicParticipantContact = Pick<
  Tables<"assessment_profiles">,
  "created_at" | "email" | "email_confirmed_at" | "full_name" | "user_id" | "whatsapp"
>;

export async function getCurrentParticipantAccess(): Promise<ParticipantAccess | null> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const session = sessionData.session;
  if (!session) return null;

  const { data: profile, error: profileError } = await supabase
    .from("assessment_profiles")
    .select("*")
    .eq("user_id", session.user.id)
    .maybeSingle();
  if (profileError) throw profileError;

  return { user: session.user, profile };
}

export async function getPostLoginDestination(): Promise<"/admin" | "/" | "/completar-perfil"> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("A sessão de acesso não foi encontrada.");

  for (const role of ["admin", "equipe"] as const) {
    const { data: hasRole, error } = await supabase.rpc("has_role", {
      _user_id: userData.user.id,
      _role: role,
    });
    if (error) throw error;
    if (hasRole) return "/admin";
  }

  const participant = await getCurrentParticipantAccess();
  if (!participant) throw new Error("A sessão de acesso não foi encontrada.");
  return isParticipantProfileComplete(participant.profile) ? "/" : "/completar-perfil";
}

export async function completeParticipantProfile(input: {
  fullName: string;
  whatsapp: string;
}): Promise<void> {
  const { error } = await supabase.rpc("complete_assessment_profile", {
    _full_name: input.fullName.trim(),
    _whatsapp: input.whatsapp.trim(),
    _consent_accepted: true,
    _consent_version: PARTICIPANT_PRIVACY_CONSENT_VERSION,
  });
  if (error) throw error;
}

export async function listClinicParticipantContacts(): Promise<ClinicParticipantContact[]> {
  const contacts: ClinicParticipantContact[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("assessment_profiles")
      .select("created_at, email, email_confirmed_at, full_name, user_id, whatsapp")
      .not("email_confirmed_at", "is", null)
      .not("registration_consent_at", "is", null)
      .eq("registration_consent_version", PARTICIPANT_PRIVACY_CONSENT_VERSION)
      .neq("full_name", "")
      .neq("whatsapp", "")
      .order("created_at", { ascending: false })
      .order("user_id", { ascending: false })
      .range(offset, offset + 999);
    if (error) throw error;
    contacts.push(...data);
    if (data.length < 1000) return contacts;
  }
}

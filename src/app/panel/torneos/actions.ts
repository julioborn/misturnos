"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveEstablishment } from "@/lib/panel/establishment";
import { buildBracket, nextMatchTarget } from "@/lib/tournament/bracket";

export async function createTournament(formData: FormData) {
  const { establishment } = await getActiveEstablishment();
  if (!establishment) redirect("/panel");

  const name = String(formData.get("name") ?? "").trim();
  const maxPairs = Number(formData.get("max_pairs") ?? 8);
  const tournamentDate = String(formData.get("tournament_date") ?? "").trim() || null;
  const entryFeeRaw = String(formData.get("entry_fee") ?? "").trim();
  const entryFee = entryFeeRaw ? Number(entryFeeRaw) : null;

  if (!name) {
    redirect(`/panel/torneos/nuevo?error=${encodeURIComponent("Ingresá un nombre")}`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tournaments")
    .insert({
      establishment_id: establishment.id,
      name,
      max_pairs: maxPairs,
      tournament_date: tournamentDate,
      entry_fee: entryFee,
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`/panel/torneos/nuevo?error=${encodeURIComponent(error?.message ?? "No se pudo crear el torneo")}`);
  }

  revalidatePath("/panel/torneos");
  redirect(`/panel/torneos/${data.id}`);
}

export async function setTournamentStatus(
  tournamentId: string,
  status: "open" | "closed" | "cancelled",
) {
  const supabase = await createClient();
  const { error } = await supabase.from("tournaments").update({ status }).eq("id", tournamentId);
  if (error) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent(error.message)}`);
  }
  revalidatePath(`/panel/torneos/${tournamentId}`);
}

export async function addManualPair(tournamentId: string, formData: FormData) {
  const captainName = String(formData.get("captain_name") ?? "").trim();
  const captainPhone = String(formData.get("captain_phone") ?? "").trim() || null;
  const partnerName = String(formData.get("partner_name") ?? "").trim();
  const partnerPhone = String(formData.get("partner_phone") ?? "").trim() || null;

  if (!captainName || !partnerName) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Completá los dos nombres")}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.from("tournament_pairs").insert({
    tournament_id: tournamentId,
    captain_name: captainName,
    captain_phone: captainPhone,
    partner_name: partnerName,
    partner_phone: partnerPhone,
  });

  if (error) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath(`/panel/torneos/${tournamentId}`);
}

export async function removePair(tournamentId: string, pairId: string) {
  const supabase = await createClient();
  await supabase.from("tournament_pairs").delete().eq("id", pairId);
  revalidatePath(`/panel/torneos/${tournamentId}`);
}

export async function generateBracketAction(tournamentId: string) {
  const supabase = await createClient();

  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id, status, max_pairs")
    .eq("id", tournamentId)
    .single();

  if (!tournament) redirect("/panel/torneos");
  if (tournament.status !== "closed") {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Cerrá las inscripciones antes de generar el cuadro")}`);
  }

  const { data: pairs } = await supabase
    .from("tournament_pairs")
    .select("id")
    .eq("tournament_id", tournamentId)
    .eq("status", "registered")
    .order("seed", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });

  const pairIds = (pairs ?? []).map((p) => p.id);
  if (pairIds.length < 2) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Necesitás al menos 2 parejas anotadas")}`);
  }

  const matches = buildBracket(pairIds).map((m) => ({
    tournament_id: tournamentId,
    round: m.round,
    match_number: m.matchNumber,
    pair_a_id: m.pairAId,
    pair_b_id: m.pairBId,
    winner_pair_id: m.winnerPairId,
    is_bye: m.isBye,
  }));

  const { error: insertError } = await supabase.from("tournament_matches").insert(matches);
  if (insertError) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent(insertError.message)}`);
  }

  await supabase.from("tournaments").update({ status: "in_progress" }).eq("id", tournamentId);

  revalidatePath(`/panel/torneos/${tournamentId}`);
}

export async function scheduleMatch(
  tournamentId: string,
  matchId: string,
  courtId: string,
  startsAt: string,
  endsAt: string,
) {
  const { establishment } = await getActiveEstablishment();
  if (!establishment) redirect("/panel");

  const supabase = await createClient();

  const { data: tournament } = await supabase
    .from("tournaments")
    .select("name")
    .eq("id", tournamentId)
    .single();

  const { data: match } = await supabase
    .from("tournament_matches")
    .select("round")
    .eq("id", matchId)
    .single();

  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .insert({
      court_id: courtId,
      establishment_id: establishment.id,
      starts_at: startsAt,
      ends_at: endsAt,
      status: "blocked",
      source: "manual",
      tournament_id: tournamentId,
      note: `Torneo: ${tournament?.name ?? ""} — Ronda ${match?.round ?? ""}`,
    })
    .select("id")
    .single();

  if (bookingError || !booking) {
    redirect(
      `/panel/torneos/${tournamentId}/partidos/${matchId}?error=${encodeURIComponent(bookingError?.message ?? "No se pudo programar el partido")}`,
    );
  }

  const { error: updateError } = await supabase
    .from("tournament_matches")
    .update({ booking_id: booking.id })
    .eq("id", matchId);

  if (updateError) {
    redirect(
      `/panel/torneos/${tournamentId}/partidos/${matchId}?error=${encodeURIComponent(updateError.message)}`,
    );
  }

  revalidatePath(`/panel/torneos/${tournamentId}`);
  redirect(`/panel/torneos/${tournamentId}`);
}

export async function reportMatchResult(tournamentId: string, matchId: string, formData: FormData) {
  const winnerPairId = String(formData.get("winner_pair_id") ?? "").trim();
  const score = String(formData.get("score") ?? "").trim() || null;

  if (!winnerPairId) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Elegí quién ganó")}`);
  }

  const supabase = await createClient();

  const { data: match } = await supabase
    .from("tournament_matches")
    .select("round, match_number")
    .eq("id", matchId)
    .single();

  if (!match) redirect(`/panel/torneos/${tournamentId}`);

  const { error: updateError } = await supabase
    .from("tournament_matches")
    .update({ winner_pair_id: winnerPairId, score })
    .eq("id", matchId);

  if (updateError) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent(updateError.message)}`);
  }

  const target = nextMatchTarget(match.round, match.match_number);
  const { data: nextMatch } = await supabase
    .from("tournament_matches")
    .select("id")
    .eq("tournament_id", tournamentId)
    .eq("round", target.round)
    .eq("match_number", target.matchNumber)
    .maybeSingle();

  if (nextMatch) {
    const slotUpdate =
      target.slot === "pair_a_id" ? { pair_a_id: winnerPairId } : { pair_b_id: winnerPairId };
    await supabase.from("tournament_matches").update(slotUpdate).eq("id", nextMatch.id);
  } else {
    // No hay ronda siguiente: esto era la final.
    await supabase.from("tournaments").update({ status: "completed" }).eq("id", tournamentId);
  }

  revalidatePath(`/panel/torneos/${tournamentId}`);
}

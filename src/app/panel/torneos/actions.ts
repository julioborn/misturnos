"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveEstablishment } from "@/lib/panel/establishment";
import { buildBracket, nextMatchTarget } from "@/lib/tournament/bracket";
import { distributeGroups, roundRobinPairs, computeStandings, buildGroupQualifiers } from "@/lib/tournament/groups";

export async function createTournament(formData: FormData) {
  const { establishment } = await getActiveEstablishment();
  if (!establishment) redirect("/panel");

  const name = String(formData.get("name") ?? "").trim();
  const maxPairs = Number(formData.get("max_pairs") ?? 8);
  const tournamentDate = String(formData.get("tournament_date") ?? "").trim() || null;
  const entryFeeRaw = String(formData.get("entry_fee") ?? "").trim();
  const entryFee = entryFeeRaw ? Number(entryFeeRaw) : null;
  const format = formData.get("format") === "groups" ? "groups" : "knockout";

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
      format,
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

export async function drawGroups(tournamentId: string, formData: FormData) {
  const numGroups = Number(formData.get("num_groups") ?? 0);
  const advancePerGroup = Number(formData.get("advance_per_group") ?? 2);

  if (!numGroups || numGroups < 1) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Ingresá un número de grupos válido")}`);
  }

  const supabase = await createClient();

  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id,status,format")
    .eq("id", tournamentId)
    .single();

  if (!tournament) redirect("/panel/torneos");
  if (tournament.status !== "closed" || tournament.format !== "groups") {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Cerrá las inscripciones antes de sortear los grupos")}`);
  }

  const { data: pairs } = await supabase
    .from("tournament_pairs")
    .select("id")
    .eq("tournament_id", tournamentId)
    .eq("status", "registered")
    .order("created_at", { ascending: true });

  const pairIds = (pairs ?? []).map((p) => p.id);
  if (pairIds.length < numGroups * 2) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Hacen falta al menos 2 parejas por grupo")}`);
  }

  const distributed = distributeGroups(pairIds, numGroups);
  const groupNames = distributed.map((_, i) => `Grupo ${String.fromCharCode(65 + i)}`);

  const { data: groups, error: groupsError } = await supabase
    .from("tournament_groups")
    .insert(groupNames.map((name) => ({ tournament_id: tournamentId, name })))
    .select("id,name");

  if (groupsError || !groups) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent(groupsError?.message ?? "No se pudo crear los grupos")}`);
  }

  for (let i = 0; i < distributed.length; i++) {
    const group = groups.find((g) => g.name === groupNames[i])!;
    if (distributed[i].length === 0) continue;
    await supabase.from("tournament_pairs").update({ group_id: group.id }).in("id", distributed[i]);
  }

  await supabase.from("tournaments").update({ advance_per_group: advancePerGroup }).eq("id", tournamentId);

  revalidatePath(`/panel/torneos/${tournamentId}`);
}

export async function moveGroupPair(tournamentId: string, pairId: string, formData: FormData) {
  const newGroupId = String(formData.get("group_id") ?? "");
  if (!newGroupId) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Elegí un grupo")}`);
  }

  const supabase = await createClient();

  const { data: tournament } = await supabase
    .from("tournaments")
    .select("status")
    .eq("id", tournamentId)
    .single();

  if (!tournament || tournament.status !== "closed") {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Ya no se pueden reacomodar los grupos")}`);
  }

  await supabase.from("tournament_pairs").update({ group_id: newGroupId }).eq("id", pairId);
  revalidatePath(`/panel/torneos/${tournamentId}`);
}

export async function redrawGroups(tournamentId: string) {
  const supabase = await createClient();

  const { data: tournament } = await supabase
    .from("tournaments")
    .select("status")
    .eq("id", tournamentId)
    .single();

  if (!tournament || tournament.status !== "closed") {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Ya no se puede rehacer el sorteo")}`);
  }

  await supabase.from("tournament_groups").delete().eq("tournament_id", tournamentId);
  revalidatePath(`/panel/torneos/${tournamentId}`);
}

export async function confirmGroupsAction(tournamentId: string) {
  const supabase = await createClient();

  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id,status,format")
    .eq("id", tournamentId)
    .single();

  if (!tournament) redirect("/panel/torneos");
  if (tournament.status !== "closed" || tournament.format !== "groups") {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("No hay grupos para confirmar")}`);
  }

  const { data: groups } = await supabase
    .from("tournament_groups")
    .select("id")
    .eq("tournament_id", tournamentId);

  if (!groups || groups.length === 0) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Todavía no sorteaste los grupos")}`);
  }

  const { count: existingGroupMatches } = await supabase
    .from("tournament_matches")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId)
    .eq("phase", "group");

  if (existingGroupMatches && existingGroupMatches > 0) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Los partidos de grupo ya fueron generados")}`);
  }

  const { data: pairs } = await supabase
    .from("tournament_pairs")
    .select("id,group_id")
    .eq("tournament_id", tournamentId)
    .eq("status", "registered");

  let matchNumber = 1;
  const rows: {
    tournament_id: string;
    phase: "group";
    group_id: string;
    round: number;
    match_number: number;
    pair_a_id: string;
    pair_b_id: string;
  }[] = [];

  for (const group of groups) {
    const pairIdsInGroup = (pairs ?? []).filter((p) => p.group_id === group.id).map((p) => p.id);
    for (const [pairAId, pairBId] of roundRobinPairs(pairIdsInGroup)) {
      rows.push({
        tournament_id: tournamentId,
        phase: "group",
        group_id: group.id,
        round: 0,
        match_number: matchNumber++,
        pair_a_id: pairAId,
        pair_b_id: pairBId,
      });
    }
  }

  if (rows.length === 0) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Ningún grupo tiene suficientes parejas")}`);
  }

  const { error: insertError } = await supabase.from("tournament_matches").insert(rows);
  if (insertError) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent(insertError.message)}`);
  }

  await supabase.from("tournaments").update({ status: "groups" }).eq("id", tournamentId);

  revalidatePath(`/panel/torneos/${tournamentId}`);
}

export async function closeGroupsAction(tournamentId: string) {
  const supabase = await createClient();

  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id,status,advance_per_group")
    .eq("id", tournamentId)
    .single();

  if (!tournament) redirect("/panel/torneos");
  if (tournament.status !== "groups") {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("La fase de grupos no está en curso")}`);
  }

  const { data: groups } = await supabase
    .from("tournament_groups")
    .select("id")
    .eq("tournament_id", tournamentId)
    .order("name", { ascending: true });

  const { data: pairs } = await supabase
    .from("tournament_pairs")
    .select("id,group_id")
    .eq("tournament_id", tournamentId)
    .eq("status", "registered");

  const { data: matches } = await supabase
    .from("tournament_matches")
    .select("group_id,pair_a_id,pair_b_id,winner_pair_id,sets_a,sets_b")
    .eq("tournament_id", tournamentId)
    .eq("phase", "group");

  const unresolved = (matches ?? []).some((m) => !m.winner_pair_id);
  if (unresolved) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Faltan cargar resultados de la fase de grupos")}`);
  }

  const advancePerGroup = tournament.advance_per_group ?? 2;
  const groupStandings = (groups ?? []).map((g) => {
    const pairIds = (pairs ?? []).filter((p) => p.group_id === g.id).map((p) => p.id);
    const groupMatches = (matches ?? [])
      .filter((m) => m.group_id === g.id)
      .map((m) => ({
        pairAId: m.pair_a_id,
        pairBId: m.pair_b_id,
        winnerPairId: m.winner_pair_id,
        setsA: m.sets_a,
        setsB: m.sets_b,
      }));
    return computeStandings(pairIds, groupMatches);
  });

  const qualifiers = buildGroupQualifiers(groupStandings, advancePerGroup);
  if (qualifiers.length < 2) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("No hay suficientes parejas clasificadas")}`);
  }

  const bracketMatches = buildBracket(qualifiers).map((m) => ({
    tournament_id: tournamentId,
    phase: "knockout" as const,
    round: m.round,
    match_number: m.matchNumber,
    pair_a_id: m.pairAId,
    pair_b_id: m.pairBId,
    winner_pair_id: m.winnerPairId,
    is_bye: m.isBye,
  }));

  const { error: insertError } = await supabase.from("tournament_matches").insert(bracketMatches);
  if (insertError) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent(insertError.message)}`);
  }

  await supabase.from("tournaments").update({ status: "in_progress" }).eq("id", tournamentId);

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
    .select("round, phase, group_id")
    .eq("id", matchId)
    .single();

  let noteSuffix = `Ronda ${match?.round ?? ""}`;
  if (match?.phase === "group" && match.group_id) {
    const { data: group } = await supabase
      .from("tournament_groups")
      .select("name")
      .eq("id", match.group_id)
      .single();
    noteSuffix = `Fase de grupos${group?.name ? ` — ${group.name}` : ""}`;
  }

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
      note: `Torneo: ${tournament?.name ?? ""} — ${noteSuffix}`,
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
  const setsARaw = String(formData.get("sets_a") ?? "").trim();
  const setsBRaw = String(formData.get("sets_b") ?? "").trim();
  const setsA = setsARaw ? Number(setsARaw) : null;
  const setsB = setsBRaw ? Number(setsBRaw) : null;

  if (!winnerPairId) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent("Elegí quién ganó")}`);
  }

  const supabase = await createClient();

  const { data: match } = await supabase
    .from("tournament_matches")
    .select("round, match_number, phase")
    .eq("id", matchId)
    .single();

  if (!match) redirect(`/panel/torneos/${tournamentId}`);

  const { error: updateError } = await supabase
    .from("tournament_matches")
    .update({ winner_pair_id: winnerPairId, score, sets_a: setsA, sets_b: setsB })
    .eq("id", matchId);

  if (updateError) {
    redirect(`/panel/torneos/${tournamentId}?error=${encodeURIComponent(updateError.message)}`);
  }

  if (match.phase === "group") {
    revalidatePath(`/panel/torneos/${tournamentId}`);
    return;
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

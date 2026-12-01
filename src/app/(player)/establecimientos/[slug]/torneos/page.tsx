import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { utcToLocal } from "@/lib/time/argentina";
import { RegisterPairDialog } from "@/components/player/register-pair-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const STATUS_LABEL: Record<string, string> = {
  open: "Inscripción abierta",
  closed: "Inscripción cerrada",
  in_progress: "En curso",
  completed: "Finalizado",
  cancelled: "Cancelado",
};

type Pair = { id: string; captain_name: string; partner_name: string };

function pairLabel(pair: Pair | undefined | null) {
  if (!pair) return null;
  return `${pair.captain_name} / ${pair.partner_name}`;
}

export default async function TorneosEstablecimientoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const supabase = await createClient();
  const { data: establishment } = await supabase
    .from("establishments")
    .select("id,name")
    .eq("slug", slug)
    .eq("active", true)
    .single();

  if (!establishment) notFound();

  const { data: tournaments } = await supabase
    .from("tournaments")
    .select("id,name,status,tournament_date,max_pairs,entry_fee")
    .eq("establishment_id", establishment.id)
    .neq("status", "draft")
    .order("created_at", { ascending: false });

  const tournamentIds = (tournaments ?? []).map((t) => t.id);

  const { data: pairs } = tournamentIds.length
    ? await supabase
        .from("tournament_pairs")
        .select("id,tournament_id,captain_name,partner_name,status")
        .in("tournament_id", tournamentIds)
    : { data: [] as { id: string; tournament_id: string; captain_name: string; partner_name: string; status: string }[] };

  const { data: matches } = tournamentIds.length
    ? await supabase
        .from("tournament_matches")
        .select("id,tournament_id,round,match_number,pair_a_id,pair_b_id,winner_pair_id,is_bye,booking_id")
        .in("tournament_id", tournamentIds)
        .order("round", { ascending: true })
        .order("match_number", { ascending: true })
    : { data: [] as { id: string; tournament_id: string; round: number; match_number: number; pair_a_id: string | null; pair_b_id: string | null; winner_pair_id: string | null; is_bye: boolean; booking_id: string | null }[] };

  const bookingIds = (matches ?? []).map((m) => m.booking_id).filter((v): v is string => !!v);
  const { data: bookings } = bookingIds.length
    ? await supabase.from("bookings").select("id,starts_at").in("id", bookingIds)
    : { data: [] as { id: string; starts_at: string }[] };

  const pairById = new Map((pairs ?? []).map((p) => [p.id, p as Pair]));
  const bookingById = new Map((bookings ?? []).map((b) => [b.id, b]));

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 bg-[#F2F2F7] p-4 sm:p-6">
      <div className="relative flex items-center justify-center">
        <Link
          href={`/establecimientos/${slug}`}
          className="absolute left-0 flex size-9 items-center justify-center rounded-full text-[#111111] active:bg-[#E5E5EA]"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <h1 className="text-[18px] font-semibold text-[#111111]">Torneos</h1>
      </div>

      {(tournaments ?? []).map((t) => {
        const tournamentPairs = (pairs ?? []).filter((p) => p.tournament_id === t.id && p.status === "registered");
        const tournamentMatches = (matches ?? []).filter((m) => m.tournament_id === t.id);
        const totalRounds = tournamentMatches.length
          ? Math.max(...tournamentMatches.map((m) => m.round))
          : 0;

        return (
          <Card key={t.id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{t.name}</CardTitle>
                <Badge variant="secondary">{STATUS_LABEL[t.status] ?? t.status}</Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                {t.tournament_date ?? "Sin fecha confirmada"} · hasta {t.max_pairs} parejas
                {t.entry_fee ? ` · $${t.entry_fee}` : ""}
              </p>

              {t.status === "open" && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    {tournamentPairs.length} pareja{tournamentPairs.length === 1 ? "" : "s"} anotada{tournamentPairs.length === 1 ? "" : "s"}
                  </span>
                  <RegisterPairDialog tournamentId={t.id} tournamentName={t.name} />
                </div>
              )}

              {t.status === "closed" && (
                <p className="text-sm text-muted-foreground">
                  Inscripción cerrada — a la espera de que se arme el cuadro.
                </p>
              )}

              {(t.status === "in_progress" || t.status === "completed") && totalRounds > 0 && (
                <div className="flex flex-col gap-3">
                  {Array.from({ length: totalRounds }, (_, i) => i + 1).map((round) => {
                    const roundMatches = tournamentMatches.filter((m) => m.round === round);
                    const remaining = totalRounds - round + 1;
                    const roundLabel =
                      remaining === 1 ? "Final" : remaining === 2 ? "Semifinal" : remaining === 3 ? "Cuartos de final" : `Ronda ${round}`;

                    return (
                      <div key={round} className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-muted-foreground">{roundLabel}</span>
                        {roundMatches.map((m) => {
                          const pairA = m.pair_a_id ? pairById.get(m.pair_a_id) : null;
                          const pairB = m.pair_b_id ? pairById.get(m.pair_b_id) : null;
                          const booking = m.booking_id ? bookingById.get(m.booking_id) : null;
                          return (
                            <div key={m.id} className="rounded-lg border px-3 py-2 text-sm">
                              <div className="flex flex-col">
                                <span className={m.winner_pair_id === m.pair_a_id ? "font-semibold" : ""}>
                                  {pairLabel(pairA) ?? "A definir"}
                                </span>
                                <span className={m.winner_pair_id === m.pair_b_id ? "font-semibold" : ""}>
                                  {pairLabel(pairB) ?? (m.is_bye ? "— (bye)" : "A definir")}
                                </span>
                              </div>
                              {booking && (
                                <span className="text-xs text-muted-foreground">
                                  {utcToLocal(new Date(booking.starts_at)).date} · {utcToLocal(new Date(booking.starts_at)).time} hs
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {(tournaments ?? []).length === 0 && (
        <p className="py-10 text-center text-sm text-muted-foreground">
          Este establecimiento todavía no tiene torneos.
        </p>
      )}
    </div>
  );
}

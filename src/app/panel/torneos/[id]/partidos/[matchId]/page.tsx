import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { todayLocal, addDaysLocal } from "@/lib/time/argentina";
import { fetchAvailability } from "@/lib/booking/availability";
import { scheduleMatch } from "../../../actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default async function ProgramarPartidoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; matchId: string }>;
  searchParams: Promise<{ court?: string; date?: string; error?: string }>;
}) {
  const { id: tournamentId, matchId } = await params;
  const { court: courtParam, date: dateParam, error } = await searchParams;

  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id,name,establishment_id,sport")
    .eq("id", tournamentId)
    .single();

  if (!tournament) notFound();

  const { data: match } = await supabase
    .from("tournament_matches")
    .select("id,round,pair_a_id,pair_b_id")
    .eq("id", matchId)
    .single();

  if (!match) notFound();

  const pairIds = [match.pair_a_id, match.pair_b_id].filter((v): v is string => !!v);
  const { data: pairs } = await supabase
    .from("tournament_pairs")
    .select("id,captain_name,partner_name")
    .in("id", pairIds);

  const pairLabel = (id: string | null) => {
    const p = (pairs ?? []).find((x) => x.id === id);
    return p ? `${p.captain_name} / ${p.partner_name}` : "A definir";
  };

  const { data: courts } = await supabase
    .from("courts")
    .select("id,name,variant")
    .eq("establishment_id", tournament.establishment_id)
    .eq("sport", tournament.sport)
    .eq("active", true)
    .order("sort_order");

  const courtId = courtParam && (courts ?? []).some((c) => c.id === courtParam)
    ? courtParam
    : courts?.[0]?.id;

  const date = dateParam ?? todayLocal();
  const slots = courtId ? await fetchAvailability(courtId, date) : [];

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold">Programar partido</h2>
        <p className="text-sm text-muted-foreground">
          {pairLabel(match.pair_a_id)} vs {pairLabel(match.pair_b_id)}
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!courts || courts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay canchas activas de {tournament.sport} en este establecimiento.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {courts.map((c) => (
              <Link key={c.id} href={`?court=${c.id}&date=${date}`}>
                <Badge
                  variant={c.id === courtId ? "default" : "outline"}
                  className="h-11 cursor-pointer px-4 text-base"
                >
                  {c.name}
                  {c.variant ? ` (${c.variant})` : ""}
                </Badge>
              </Link>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button variant="outline" size="icon" render={<Link href={`?court=${courtId}&date=${addDaysLocal(date, -1)}`} />}>
              <ChevronLeft className="size-5" />
            </Button>
            <span className="text-sm font-medium">{date}</span>
            <Button variant="outline" size="icon" render={<Link href={`?court=${courtId}&date=${addDaysLocal(date, 1)}`} />}>
              <ChevronRight className="size-5" />
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            {slots.map((slot) => {
              const scheduleWithArgs = scheduleMatch.bind(
                null,
                tournamentId,
                matchId,
                courtId!,
                slot.startsAt,
                slot.endsAt,
              );
              return (
                <Card key={slot.startsAt} className="flex-row items-center justify-between gap-3 px-4 py-3">
                  <span className="text-base">
                    {slot.startTime} – {slot.endTime}
                  </span>
                  {slot.isFree ? (
                    <form action={scheduleWithArgs}>
                      <Button type="submit" className="h-10 px-5">
                        Programar acá
                      </Button>
                    </form>
                  ) : (
                    <Button variant="secondary" className="h-10 px-5" disabled>
                      Ocupado
                    </Button>
                  )}
                </Card>
              );
            })}

            {slots.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No hay horarios cargados para este día.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

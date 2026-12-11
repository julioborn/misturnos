import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { computeStandings, type StandingRow } from "@/lib/tournament/groups";
import {
  setTournamentStatus,
  addManualPair,
  removePair,
  generateBracketAction,
  reportMatchResult,
  drawGroups,
  moveGroupPair,
  redrawGroups,
  confirmGroupsAction,
  closeGroupsAction,
} from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";

const STATUS_LABEL: Record<string, string> = {
  draft: "Borrador",
  open: "Inscripción abierta",
  closed: "Inscripción cerrada",
  groups: "Fase de grupos",
  in_progress: "En curso",
  completed: "Finalizado",
  cancelled: "Cancelado",
};

type Pair = { id: string; captain_name: string; partner_name: string; status: string; group_id: string | null };
type Group = { id: string; name: string };
type Match = {
  id: string;
  round: number;
  match_number: number;
  pair_a_id: string | null;
  pair_b_id: string | null;
  winner_pair_id: string | null;
  is_bye: boolean;
  booking_id: string | null;
  score: string | null;
  phase: string;
  group_id: string | null;
  sets_a: number | null;
  sets_b: number | null;
};

function pairLabel(pair: Pair | undefined | null) {
  if (!pair) return null;
  return `${pair.captain_name} / ${pair.partner_name}`;
}

export default async function TorneoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;

  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id,name,status,tournament_date,max_pairs,entry_fee,sport,format,advance_per_group")
    .eq("id", id)
    .single();

  if (!tournament) notFound();

  const { data: pairs } = await supabase
    .from("tournament_pairs")
    .select("id,captain_name,partner_name,status,group_id")
    .eq("tournament_id", id)
    .order("created_at", { ascending: true });

  const registeredPairs = ((pairs ?? []) as Pair[]).filter((p) => p.status === "registered");
  const pairById = new Map(((pairs ?? []) as Pair[]).map((p) => [p.id, p]));

  const { data: groups } = await supabase
    .from("tournament_groups")
    .select("id,name")
    .eq("tournament_id", id)
    .order("name", { ascending: true });

  const { data: allMatches } = await supabase
    .from("tournament_matches")
    .select("id,round,match_number,pair_a_id,pair_b_id,winner_pair_id,is_bye,booking_id,score,phase,group_id,sets_a,sets_b")
    .eq("tournament_id", id)
    .order("round", { ascending: true })
    .order("match_number", { ascending: true });

  const matches = (allMatches ?? []) as Match[];
  const groupMatches = matches.filter((m) => m.phase === "group");
  const knockoutMatches = matches.filter((m) => m.phase === "knockout");

  const rounds = new Map<number, Match[]>();
  for (const m of knockoutMatches) {
    if (!rounds.has(m.round)) rounds.set(m.round, []);
    rounds.get(m.round)!.push(m);
  }
  const totalRounds = rounds.size;
  const roundLabel = (round: number) => {
    const remaining = totalRounds - round + 1;
    if (remaining === 1) return "Final";
    if (remaining === 2) return "Semifinal";
    if (remaining === 3) return "Cuartos de final";
    if (remaining === 4) return "Octavos de final";
    if (remaining === 5) return "Dieciseisavos de final";
    return `Ronda ${round}`;
  };

  const isGroupsFormat = tournament.format === "groups";
  const groupsList = (groups ?? []) as Group[];
  const groupsExist = groupsList.length > 0;
  const groupMatchesExist = groupMatches.length > 0;
  const allGroupMatchesReported = groupMatchesExist && groupMatches.every((m) => m.winner_pair_id);

  const groupStandings = new Map<string, StandingRow[]>();
  for (const g of groupsList) {
    const pairIds = registeredPairs.filter((p) => p.group_id === g.id).map((p) => p.id);
    const gMatches = groupMatches
      .filter((m) => m.group_id === g.id)
      .map((m) => ({
        pairAId: m.pair_a_id,
        pairBId: m.pair_b_id,
        winnerPairId: m.winner_pair_id,
        setsA: m.sets_a,
        setsB: m.sets_b,
      }));
    groupStandings.set(g.id, computeStandings(pairIds, gMatches));
  }

  const openWithId = setTournamentStatus.bind(null, id, "open");
  const closeWithId = setTournamentStatus.bind(null, id, "closed");
  const cancelWithId = setTournamentStatus.bind(null, id, "cancelled");
  const addPairWithId = addManualPair.bind(null, id);
  const generateWithId = generateBracketAction.bind(null, id);
  const drawGroupsWithId = drawGroups.bind(null, id);
  const redrawGroupsWithId = redrawGroups.bind(null, id);
  const confirmGroupsWithId = confirmGroupsAction.bind(null, id);
  const closeGroupsWithId = closeGroupsAction.bind(null, id);

  function renderMatchCard(m: Match, options: { showSets: boolean }) {
    const pairA = m.pair_a_id ? pairById.get(m.pair_a_id) : null;
    const pairB = m.pair_b_id ? pairById.get(m.pair_b_id) : null;
    const winner = m.winner_pair_id ? pairById.get(m.winner_pair_id) : null;
    const reportWithId = reportMatchResult.bind(null, id, m.id);
    const canPlay = pairA && pairB && !m.is_bye;

    return (
      <Card key={m.id} className="px-4 py-3">
        <div className="flex flex-col gap-1 text-sm">
          <span className={winner?.id === pairA?.id ? "font-semibold" : ""}>
            {pairLabel(pairA) ?? "A definir"}
          </span>
          <span className="text-xs text-muted-foreground">vs</span>
          <span className={winner?.id === pairB?.id ? "font-semibold" : ""}>
            {pairLabel(pairB) ?? (m.is_bye ? "— (bye)" : "A definir")}
          </span>
        </div>

        {m.is_bye && <p className="mt-2 text-xs text-muted-foreground">Pasa directo por bye.</p>}

        {canPlay && !m.winner_pair_id && !m.booking_id && (
          <Button
            className="mt-2 w-full"
            size="sm"
            variant="outline"
            render={<Link href={`/panel/torneos/${id}/partidos/${m.id}`} />}
          >
            Programar
          </Button>
        )}

        {canPlay && m.booking_id && !m.winner_pair_id && (
          <form action={reportWithId} className="mt-2 flex flex-col gap-2">
            <select
              name="winner_pair_id"
              required
              className="h-9 rounded-md border bg-background px-2 text-sm"
            >
              <option value="">Ganador...</option>
              <option value={pairA!.id}>{pairLabel(pairA)}</option>
              <option value={pairB!.id}>{pairLabel(pairB)}</option>
            </select>
            {options.showSets ? (
              <div className="grid grid-cols-2 gap-2">
                <Input name="sets_a" type="number" min={0} placeholder={`Sets ${pairLabel(pairA)}`} className="h-9" />
                <Input name="sets_b" type="number" min={0} placeholder={`Sets ${pairLabel(pairB)}`} className="h-9" />
              </div>
            ) : null}
            <Input name="score" placeholder="Resultado (opcional)" className="h-9" />
            <Button type="submit" size="sm">Cargar resultado</Button>
          </form>
        )}

        {m.winner_pair_id && (
          <p className="mt-2 text-xs text-muted-foreground">
            Ganó {pairLabel(winner)}
            {m.score ? ` (${m.score})` : ""}
          </p>
        )}
      </Card>
    );
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold">{tournament.name}</h2>
          <p className="text-xs text-muted-foreground">
            {tournament.tournament_date ?? "Sin fecha"} · hasta {tournament.max_pairs} parejas
            {tournament.entry_fee ? ` · $${tournament.entry_fee}` : ""}
          </p>
        </div>
        <Badge variant="secondary">{STATUS_LABEL[tournament.status] ?? tournament.status}</Badge>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        {tournament.status === "draft" && (
          <form action={openWithId}>
            <Button type="submit" size="sm">Abrir inscripciones</Button>
          </form>
        )}
        {tournament.status === "open" && (
          <form action={closeWithId}>
            <Button type="submit" size="sm" variant="outline">Cerrar inscripciones</Button>
          </form>
        )}
        {tournament.status === "closed" && !isGroupsFormat && (
          <form action={generateWithId}>
            <Button type="submit" size="sm">Generar cuadro</Button>
          </form>
        )}
        {(tournament.status === "draft" || tournament.status === "open") && (
          <form action={cancelWithId}>
            <Button type="submit" size="sm" variant="outline" className="text-destructive">
              Cancelar torneo
            </Button>
          </form>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Parejas anotadas ({registeredPairs.length})</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {registeredPairs.map((p) => {
            const removeWithId = removePair.bind(null, id, p.id);
            return (
              <div key={p.id} className="flex items-center justify-between gap-2 text-sm">
                <span>{pairLabel(p)}</span>
                {(tournament.status === "draft" || tournament.status === "open") && (
                  <form action={removeWithId}>
                    <Button type="submit" variant="ghost" size="sm" className="text-destructive">
                      Quitar
                    </Button>
                  </form>
                )}
              </div>
            );
          })}
          {registeredPairs.length === 0 && (
            <p className="text-sm text-muted-foreground">Todavía no se anotó ninguna pareja.</p>
          )}

          {(tournament.status === "draft" || tournament.status === "open") && (
            <form action={addPairWithId} className="mt-2 flex flex-col gap-2 border-t pt-3">
              <p className="text-xs font-medium text-muted-foreground">Anotar pareja manual (walk-in)</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="captain_name" className="text-xs">Jugador 1</Label>
                  <Input id="captain_name" name="captain_name" required />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="captain_phone" className="text-xs">Teléfono (opc.)</Label>
                  <Input id="captain_phone" name="captain_phone" />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="partner_name" className="text-xs">Jugador 2</Label>
                  <Input id="partner_name" name="partner_name" required />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="partner_phone" className="text-xs">Teléfono (opc.)</Label>
                  <Input id="partner_phone" name="partner_phone" />
                </div>
              </div>
              <Button type="submit" variant="outline" size="sm" className="mt-1">
                Agregar pareja
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {isGroupsFormat && tournament.status === "closed" && !groupsExist && (
        <Card>
          <CardHeader>
            <CardTitle>Sortear grupos</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={drawGroupsWithId} className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="num_groups" className="text-xs">Cantidad de grupos</Label>
                  <Input id="num_groups" name="num_groups" type="number" min={1} defaultValue={4} required />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="advance_per_group" className="text-xs">Clasifican por grupo</Label>
                  <Input id="advance_per_group" name="advance_per_group" type="number" min={1} defaultValue={2} required />
                </div>
              </div>
              <Button type="submit" size="sm">Sortear</Button>
            </form>
          </CardContent>
        </Card>
      )}

      {isGroupsFormat && tournament.status === "closed" && groupsExist && (
        <Card>
          <CardHeader>
            <CardTitle>Revisar grupos</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {groupsList.map((g) => (
              <div key={g.id} className="flex flex-col gap-2">
                <p className="text-xs font-semibold text-muted-foreground">{g.name}</p>
                {registeredPairs.filter((p) => p.group_id === g.id).map((p) => {
                  const moveWithId = moveGroupPair.bind(null, id, p.id);
                  return (
                    <form key={p.id} action={moveWithId} className="flex items-center gap-2">
                      <span className="flex-1 text-sm">{pairLabel(p)}</span>
                      <select name="group_id" defaultValue={g.id} className="h-9 rounded-md border bg-background px-2 text-sm">
                        {groupsList.map((opt) => (
                          <option key={opt.id} value={opt.id}>{opt.name}</option>
                        ))}
                      </select>
                      <Button type="submit" size="sm" variant="outline">Mover</Button>
                    </form>
                  );
                })}
              </div>
            ))}
            <div className="flex flex-wrap gap-2 border-t pt-3">
              <form action={redrawGroupsWithId}>
                <Button type="submit" size="sm" variant="outline">Rehacer sorteo</Button>
              </form>
              <form action={confirmGroupsWithId}>
                <Button type="submit" size="sm">Confirmar grupos y generar partidos</Button>
              </form>
            </div>
          </CardContent>
        </Card>
      )}

      {isGroupsFormat && tournament.status === "groups" && (
        <div className="flex flex-col gap-4">
          {groupsList.map((g) => {
            const standings = groupStandings.get(g.id) ?? [];
            const gMatches = groupMatches.filter((m) => m.group_id === g.id);
            return (
              <Card key={g.id}>
                <CardHeader>
                  <CardTitle>{g.name}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    {standings.map((row, i) => (
                      <div key={row.pairId} className="flex items-center justify-between text-sm">
                        <span>{i + 1}. {pairLabel(pairById.get(row.pairId))}</span>
                        <span className="text-xs text-muted-foreground">
                          {row.wins}G · dif. sets {row.setDiff >= 0 ? "+" : ""}{row.setDiff}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col gap-2 border-t pt-3">
                    {gMatches.map((m) => renderMatchCard(m, { showSets: true }))}
                  </div>
                </CardContent>
              </Card>
            );
          })}

          <Card>
            <CardContent className="flex flex-col gap-2 pt-4">
              {!allGroupMatchesReported && (
                <p className="text-xs text-muted-foreground">
                  Faltan cargar resultados de la fase de grupos para poder armar la llave.
                </p>
              )}
              <form action={closeGroupsWithId}>
                <Button type="submit" size="sm" disabled={!allGroupMatchesReported} className="w-full">
                  Cerrar fase de grupos y armar llave
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {totalRounds > 0 && (
        <div className="flex flex-col gap-4">
          <h3 className="text-sm font-semibold">Cuadro</h3>
          {Array.from(rounds.entries()).map(([round, roundMatches]) => (
            <div key={round} className="flex flex-col gap-2">
              <p className="text-xs font-medium text-muted-foreground">{roundLabel(round)}</p>
              {roundMatches.map((m) => renderMatchCard(m, { showSets: false }))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

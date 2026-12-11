// Fase de grupos (todos contra todos) previa a la llave de eliminación
// directa. Lógica pura, sin acceso a la base — se prueba sola, igual que
// bracket.ts.

export function distributeGroups(pairIds: string[], numGroups: number): string[][] {
  if (numGroups < 1) throw new Error("Tiene que haber al menos 1 grupo");
  if (pairIds.length < numGroups * 2) {
    throw new Error("Hacen falta al menos 2 parejas por grupo");
  }

  const shuffled = [...pairIds];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const groups: string[][] = Array.from({ length: numGroups }, () => []);
  shuffled.forEach((pairId, i) => {
    groups[i % numGroups].push(pairId);
  });
  return groups;
}

// Todos los partidos posibles dentro de un grupo (todos contra todos, una vez).
export function roundRobinPairs(pairIds: string[]): [string, string][] {
  const matches: [string, string][] = [];
  for (let i = 0; i < pairIds.length; i++) {
    for (let j = i + 1; j < pairIds.length; j++) {
      matches.push([pairIds[i], pairIds[j]]);
    }
  }
  return matches;
}

export type GroupMatchResult = {
  pairAId: string | null;
  pairBId: string | null;
  winnerPairId: string | null;
  setsA: number | null;
  setsB: number | null;
};

export type StandingRow = {
  pairId: string;
  wins: number;
  setsFor: number;
  setsAgainst: number;
  setDiff: number;
};

// Orden: más victorias primero, después mejor diferencia de sets. Si sigue
// empatado, se mantiene el orden de llegada (estable) — no hay desempate por
// enfrentamiento directo en esta versión; el organizador puede reacomodar a
// mano antes de cerrar la fase de grupos si no está de acuerdo.
export function computeStandings(pairIds: string[], matches: GroupMatchResult[]): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    pairIds.map((id) => [id, { pairId: id, wins: 0, setsFor: 0, setsAgainst: 0, setDiff: 0 }]),
  );

  for (const m of matches) {
    if (!m.winnerPairId || !m.pairAId || !m.pairBId) continue;
    const rowA = rows.get(m.pairAId);
    const rowB = rows.get(m.pairBId);
    if (!rowA || !rowB) continue;

    if (m.winnerPairId === m.pairAId) rowA.wins += 1;
    else if (m.winnerPairId === m.pairBId) rowB.wins += 1;

    if (m.setsA != null && m.setsB != null) {
      rowA.setsFor += m.setsA;
      rowA.setsAgainst += m.setsB;
      rowB.setsFor += m.setsB;
      rowB.setsAgainst += m.setsA;
    }
  }

  for (const row of rows.values()) {
    row.setDiff = row.setsFor - row.setsAgainst;
  }

  const order = pairIds.map((id, i) => [id, i] as const);
  const indexOf = new Map(order);

  return [...rows.values()].sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.setDiff !== a.setDiff) return b.setDiff - a.setDiff;
    return (indexOf.get(a.pairId) ?? 0) - (indexOf.get(b.pairId) ?? 0);
  });
}

// Arma la lista ordenada de clasificados: todos los 1°s (en orden de grupo),
// después todos los 2°s, etc. Este orden, pasado tal cual a buildBracket(),
// evita que dos parejas del mismo grupo se crucen en primera ronda.
export function buildGroupQualifiers(
  groupStandings: StandingRow[][],
  advancePerGroup: number,
): string[] {
  const qualifiers: string[] = [];
  for (let rank = 0; rank < advancePerGroup; rank++) {
    for (const standings of groupStandings) {
      const row = standings[rank];
      if (row) qualifiers.push(row.pairId);
    }
  }
  return qualifiers;
}

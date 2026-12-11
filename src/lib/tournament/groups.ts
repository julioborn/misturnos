// Fase de grupos (todos contra todos) previa a la llave de eliminación
// directa. Lógica pura, sin acceso a la base — se prueba sola, igual que
// bracket.ts.

import { nextPowerOfTwo, seedOrder } from "./bracket";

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

// Arma la lista ordenada de clasificados (uno por número de seed, lista para
// pasarle directo a buildBracket()) evitando que dos parejas del mismo grupo
// se crucen en primera ronda. No alcanza con poner "todos los 1°s y después
// todos los 2°s" — el enfrentamiento real de primera ronda depende de cómo
// seedOrder() empareja los números de seed (p.ej. para una llave de 8 empareja
// 1vs8, 4vs5, 2vs7, 3vs6), y esos pares no siempre separan limpiamente "1°s"
// de "2°s" cuando la cantidad de grupos no es justo la mitad del tamaño de la
// llave (p.ej. 3 grupos). Por eso se arma un hueco por cada par de seeds real
// de primera ronda y se completa con un algoritmo goloso: en cada hueco se
// usan las dos parejas de los grupos con más clasificados restantes, así
// nunca se juntan dos del mismo grupo salvo que sea matemáticamente
// imposible (un grupo concentra más clasificados que todos los demás juntos).
export function buildGroupQualifiers(
  groupStandings: StandingRow[][],
  advancePerGroup: number,
): string[] {
  const queues = groupStandings.map((standings) => standings.slice(0, advancePerGroup).map((r) => r.pairId));
  const n = queues.reduce((sum, q) => sum + q.length, 0);
  if (n === 0) return [];

  function takeFromLargestExcept(excludeGroup: number | null): string | null {
    let best = -1;
    for (let i = 0; i < queues.length; i++) {
      if (queues[i].length === 0 || i === excludeGroup) continue;
      if (best === -1 || queues[i].length > queues[best].length) best = i;
    }
    return best === -1 ? null : (queues[best].shift() ?? null);
  }

  const groupIndexByPairId = new Map<string, number>();
  groupStandings.forEach((standings, i) =>
    standings.slice(0, advancePerGroup).forEach((r) => groupIndexByPairId.set(r.pairId, i)),
  );

  const size = nextPowerOfTwo(n);
  const order = seedOrder(size);
  const seedPairs: [number, number][] = [];
  for (let i = 0; i < order.length; i += 2) seedPairs.push([order[i], order[i + 1]]);

  const realPairs = seedPairs.filter(([a, b]) => a <= n && b <= n);
  const byePairs = seedPairs.filter(([a, b]) => (a <= n) !== (b <= n));

  const assignment = new Map<number, string>();

  for (const [seedA, seedB] of realPairs) {
    const first = takeFromLargestExcept(null);
    if (!first) continue;
    const firstGroup = groupIndexByPairId.get(first)!;
    const second = takeFromLargestExcept(firstGroup) ?? takeFromLargestExcept(null);
    assignment.set(seedA, first);
    if (second) assignment.set(seedB, second);
  }

  for (const [seedA, seedB] of byePairs) {
    const realSeed = seedA <= n ? seedA : seedB;
    const entry = takeFromLargestExcept(null);
    if (entry) assignment.set(realSeed, entry);
  }

  const qualifiers: string[] = [];
  for (let seed = 1; seed <= n; seed++) {
    const pairId = assignment.get(seed);
    if (pairId) qualifiers.push(pairId);
  }
  return qualifiers;
}

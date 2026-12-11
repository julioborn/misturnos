// Armado de un cuadro de eliminación directa con "seeding" estándar, de
// forma que ningún "bye" (cupo vacío) quede enfrentado contra otro bye en
// la primera ronda. Lógica pura, sin acceso a la base — se prueba sola.

export type BracketMatch = {
  round: number;
  matchNumber: number;
  pairAId: string | null;
  pairBId: string | null;
  winnerPairId: string | null;
  isBye: boolean;
};

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

// Orden de siembra estándar: para size=8 da [1,8,4,5,2,7,3,6], o sea que
// en la primera ronda enfrenta 1vs8, 4vs5, 2vs7, 3vs6. Los seeds que no
// existen (> cantidad real de parejas) terminan siempre en esta posición
// enfrentando a un seed real, nunca a otro hueco — por eso no hace falta
// lógica especial para "dos byes juntos". Exportada para que
// src/lib/tournament/groups.ts pueda calcular, sin duplicar esta lógica,
// qué pares de seed van a enfrentarse en la primera ronda.
export function seedOrder(size: number): number[] {
  if (size === 1) return [1];
  const prev = seedOrder(size / 2);
  const result: number[] = [];
  for (const s of prev) result.push(s, size + 1 - s);
  return result;
}

export function bracketSizeFor(pairCount: number, maxPairs: number): number {
  return Math.min(nextPowerOfTwo(pairCount), maxPairs);
}

// pairIds ya vienen ordenados por seed (manual) y después por orden de
// anotación — ver "ORDER BY seed ASC NULLS LAST, created_at ASC" en el
// server action que llama a esto.
export function buildBracket(pairIds: string[]): BracketMatch[] {
  const n = pairIds.length;
  if (n < 2) throw new Error("Hacen falta al menos 2 parejas para armar un cuadro");

  const size = nextPowerOfTwo(n);
  const order = seedOrder(size);
  const slots: (string | null)[] = order.map((seed) => (seed <= n ? pairIds[seed - 1] : null));

  const totalRounds = Math.log2(size);
  const matches: BracketMatch[] = [];

  // Ronda 1: acá sí puede haber un bye real (cupo vacío desde el arranque).
  const matchesInRound1 = size / 2;
  let feeders: (string | null)[] = [];
  for (let m = 0; m < matchesInRound1; m++) {
    const a = slots[2 * m];
    const b = slots[2 * m + 1];
    const isBye = (a == null) !== (b == null);
    const winner = isBye ? (a ?? b) : null;
    matches.push({ round: 1, matchNumber: m + 1, pairAId: a, pairBId: b, winnerPairId: winner, isBye });
    feeders.push(winner);
  }

  // Rondas siguientes: nunca se auto-deciden acá. Si un cupo ya llegó
  // resuelto por un bye de la ronda anterior se precarga; si no, queda
  // null hasta que se juegue el partido que lo alimenta.
  for (let round = 2; round <= totalRounds; round++) {
    const matchesInRound = feeders.length / 2;
    const winners: (string | null)[] = [];
    for (let m = 0; m < matchesInRound; m++) {
      const a = feeders[2 * m];
      const b = feeders[2 * m + 1];
      matches.push({ round, matchNumber: m + 1, pairAId: a, pairBId: b, winnerPairId: null, isBye: false });
      winners.push(null);
    }
    feeders = winners;
  }

  return matches;
}

// A dónde avanza el ganador de (round, matchNumber): a qué partido de la
// ronda siguiente, y a qué cupo (impar -> pair_a, par -> pair_b).
export function nextMatchTarget(
  round: number,
  matchNumber: number,
): { round: number; matchNumber: number; slot: "pair_a_id" | "pair_b_id" } {
  return {
    round: round + 1,
    matchNumber: Math.ceil(matchNumber / 2),
    slot: matchNumber % 2 === 1 ? "pair_a_id" : "pair_b_id",
  };
}

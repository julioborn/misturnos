// color: acento propio por deporte (fondo cuando está seleccionado), para
// que la app no se sienta un blanco y negro plano — el resto de la UI
// sigue siendo neutro, esto es la única excepción a propósito.
export const SPORT_META: Record<string, { label: string; emoji: string; color: string }> = {
  padel: { label: "Pádel", emoji: "🎾", color: "#7CB342" },
  futbol: { label: "Fútbol", emoji: "⚽", color: "#1E88E5" },
  basquet: { label: "Básquet", emoji: "🏀", color: "#FB8C00" },
  voley: { label: "Vóley", emoji: "🏐", color: "#00ACC1" },
};

export function sportLabel(sport: string): string {
  return SPORT_META[sport]?.label ?? sport;
}

export function sportEmoji(sport: string): string {
  return SPORT_META[sport]?.emoji ?? "🏟️";
}

export function sportColor(sport: string): string {
  return SPORT_META[sport]?.color ?? "#111111";
}

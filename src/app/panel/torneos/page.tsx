import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getActiveEstablishment } from "@/lib/panel/establishment";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CardLink } from "@/components/ui/card-link";

const STATUS_LABEL: Record<string, string> = {
  draft: "Borrador",
  open: "Inscripción abierta",
  closed: "Inscripción cerrada",
  in_progress: "En curso",
  completed: "Finalizado",
  cancelled: "Cancelado",
};

export default async function TorneosPage() {
  const { establishment } = await getActiveEstablishment();
  if (!establishment) return null;

  const supabase = await createClient();
  const { data: tournaments } = await supabase
    .from("tournaments")
    .select("id,name,status,tournament_date,max_pairs")
    .eq("establishment_id", establishment.id)
    .order("created_at", { ascending: false });

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Torneos</h2>
        <Button size="sm" render={<Link href="/panel/torneos/nuevo" />}>
          <Plus className="size-4" />
          Nuevo
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {(tournaments ?? []).map((t) => (
          <CardLink key={t.id} href={`/panel/torneos/${t.id}`}>
            <Card className="flex-row items-center justify-between gap-3 px-4 py-3">
              <div className="flex flex-col">
                <span className="font-medium">{t.name}</span>
                <span className="text-xs text-muted-foreground">
                  {t.tournament_date ?? "Sin fecha"} · hasta {t.max_pairs} parejas
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{STATUS_LABEL[t.status] ?? t.status}</Badge>
                <ChevronRight className="size-4 text-muted-foreground" />
              </div>
            </Card>
          </CardLink>
        ))}

        {(tournaments ?? []).length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Todavía no creaste ningún torneo.
          </p>
        )}
      </div>
    </div>
  );
}

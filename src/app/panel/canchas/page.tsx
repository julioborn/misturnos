import Link from "next/link";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getActiveEstablishment } from "@/lib/panel/establishment";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CardLink } from "@/components/ui/card-link";

export default async function CanchasPage() {
  const { establishment, role } = await getActiveEstablishment();
  if (!establishment) return null;

  const supabase = await createClient();
  const { data: courts } = await supabase
    .from("courts")
    .select("id,name,sport,variant,slot_minutes,default_price,active")
    .eq("establishment_id", establishment.id)
    .order("sort_order");

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Canchas</h2>
        {role === "owner" && (
          <Button className="h-11 px-4 text-base" render={<Link href="/panel/canchas/nueva" />}>
            <Plus className="size-5" />
            Nueva
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2">
        {(courts ?? []).map((c) => (
          <CardLink key={c.id} href={`/panel/canchas/${c.id}`}>
            <Card className="flex-row items-center justify-between gap-3 px-4 py-3.5">
              <div className="flex flex-col">
                <span className="text-base font-semibold">{c.name}</span>
                <span className="text-base text-muted-foreground">
                  {c.sport === "padel" ? "Pádel" : "Fútbol"}
                  {c.variant ? ` · ${c.variant}` : ""} · {c.slot_minutes} min · ${c.default_price}
                </span>
              </div>
              <Badge variant={c.active ? "default" : "secondary"} className="h-7 px-3 text-sm">
                {c.active ? "Activa" : "Inactiva"}
              </Badge>
            </Card>
          </CardLink>
        ))}

        {(courts ?? []).length === 0 && (
          <p className="py-8 text-center text-base text-muted-foreground">Todavía no cargaste canchas.</p>
        )}
      </div>
    </div>
  );
}

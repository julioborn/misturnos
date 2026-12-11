import { createTournament } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default async function NuevoTorneoPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <h2 className="text-base font-semibold">Nuevo torneo</h2>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form action={createTournament} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="name">Nombre</Label>
          <Input id="name" name="name" placeholder="Torneo de verano" required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="format">Formato</Label>
          <Select name="format" defaultValue="groups">
            <SelectTrigger id="format" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="groups">Grupos + eliminación directa</SelectItem>
              <SelectItem value="knockout">Eliminación directa</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="max_pairs">Tamaño del cuadro</Label>
          <Select name="max_pairs" defaultValue="8">
            <SelectTrigger id="max_pairs" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="4">4 parejas</SelectItem>
              <SelectItem value="8">8 parejas</SelectItem>
              <SelectItem value="16">16 parejas</SelectItem>
              <SelectItem value="32">32 parejas</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tournament_date">Fecha (opcional)</Label>
          <Input id="tournament_date" name="tournament_date" type="date" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="entry_fee">Costo de inscripción (opcional)</Label>
          <Input id="entry_fee" name="entry_fee" type="number" min={0} placeholder="5000" />
        </div>
        <Button type="submit" className="mt-1 w-full">
          Crear torneo
        </Button>
      </form>
    </div>
  );
}

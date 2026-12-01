"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { registerPairAction } from "@/app/(player)/actions";

export function RegisterPairDialog({ tournamentId, tournamentName }: { tournamentId: string; tournamentName: string }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const { error } = await registerPairAction(tournamentId, formData);
      if (error) {
        toast.error(error);
      } else {
        toast.success("¡Pareja anotada!");
        setOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Anotarme</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Anotarse — {tournamentName}</DialogTitle>
          <DialogDescription>
            Vos ya quedás anotado con tu cuenta. Decinos quién es tu compañero/a.
          </DialogDescription>
        </DialogHeader>
        <form action={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="partner_name">Nombre del compañero/a</Label>
            <Input id="partner_name" name="partner_name" required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="partner_phone">Teléfono (opcional)</Label>
            <Input id="partner_phone" name="partner_phone" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? "Anotando..." : "Confirmar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

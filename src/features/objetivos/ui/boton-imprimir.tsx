"use client";

import { Printer } from "lucide-react";

import { Button } from "@/shared/ui/button";

export function BotonImprimir() {
  return (
    <Button type="button" onClick={() => window.print()}>
      <Printer className="size-4" /> Imprimir
    </Button>
  );
}

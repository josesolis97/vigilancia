import { ChevronRight, Palette } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/shared/ui/card";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Configuración" };

export default function PaginaConfiguracion() {
  return (
    <>
      <PageHeader
        titulo="Configuración"
        descripcion="Ajustes de tu empresa en la plataforma."
      />
      <Link
        href="/panel/configuracion/marca"
        className="block max-w-xl focus-visible:rounded-xl"
      >
        <Card className="hover:border-primary/40 flex-row items-center gap-4 px-5 py-4 transition-colors">
          <span className="bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-lg">
            <Palette className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">Marca</p>
            <p className="text-muted-foreground text-sm">
              Nombre visible, logo y colores del panel y de la app del guardia.
            </p>
          </div>
          <ChevronRight
            className="text-muted-foreground size-4"
            aria-hidden="true"
          />
        </Card>
      </Link>
    </>
  );
}

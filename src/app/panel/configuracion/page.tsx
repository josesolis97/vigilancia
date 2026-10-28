import { ChevronRight, Megaphone, Palette } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Card } from "@/shared/ui/card";
import { PageHeader } from "@/shared/ui/page-header";

export const metadata: Metadata = { title: "Configuración" };

const SECCIONES = [
  {
    href: "/panel/configuracion/marca",
    titulo: "Marca",
    descripcion:
      "Nombre visible, logo y colores del panel y de la app del guardia.",
    Icono: Palette,
  },
  {
    href: "/panel/configuracion/novedades",
    titulo: "Tipos de novedad",
    descripcion:
      "Categorías que usan los guardias, su gravedad y si exigen foto.",
    Icono: Megaphone,
  },
];

export default function PaginaConfiguracion() {
  return (
    <>
      <PageHeader
        titulo="Configuración"
        descripcion="Ajustes de tu empresa en la plataforma."
      />
      <div className="grid max-w-xl gap-3">
        {SECCIONES.map(({ href, titulo, descripcion, Icono }) => (
          <Link
            key={href}
            href={href}
            className="block focus-visible:rounded-xl"
          >
            <Card className="hover:border-primary/40 flex-row items-center gap-4 px-5 py-4 transition-colors">
              <span className="bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-lg">
                <Icono className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{titulo}</p>
                <p className="text-muted-foreground text-sm">{descripcion}</p>
              </div>
              <ChevronRight
                className="text-muted-foreground size-4"
                aria-hidden="true"
              />
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { Button } from "@/shared/ui/button";

export function PaginacionFichajes({
  pagina,
  paginas,
  total,
  tamano,
  hrefDe,
}: {
  pagina: number;
  paginas: number;
  total: number;
  tamano: number;
  hrefDe: (pagina: number) => string;
}) {
  if (paginas <= 1) return null;
  const desde = (pagina - 1) * tamano + 1;
  const hasta = Math.min(pagina * tamano, total);
  return (
    <nav
      aria-label="Paginación"
      className="flex items-center justify-between gap-3"
    >
      <p className="text-muted-foreground text-sm">
        {desde}–{hasta} de {total} turnos
      </p>
      <div className="flex gap-2">
        {pagina > 1 && (
          <Button asChild variant="outline" size="sm">
            <Link href={hrefDe(pagina - 1)}>
              <ChevronLeft className="size-4" /> Anterior
            </Link>
          </Button>
        )}
        {pagina < paginas && (
          <Button asChild variant="outline" size="sm">
            <Link href={hrefDe(pagina + 1)}>
              Siguiente <ChevronRight className="size-4" />
            </Link>
          </Button>
        )}
      </div>
    </nav>
  );
}

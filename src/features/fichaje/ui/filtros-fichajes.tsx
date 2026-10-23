import { Filter } from "lucide-react";
import Link from "next/link";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";

import type { Opcion } from "../application/consulta-panel";
import type { FiltrosFichajes as Filtros } from "../domain/panel";

/**
 * Filtros por GET (sin JS): la URL es el estado, asi se comparte y funciona con «atras».
 * Las fechas son dias LOCALES de la empresa.
 */
export function FiltrosFichajes({
  objetivos,
  guardias,
  filtros,
  aviso,
}: {
  objetivos: Opcion[];
  guardias: Opcion[];
  filtros: Filtros;
  aviso: string | null;
}) {
  return (
    <div className="space-y-3">
      <form
        role="search"
        method="get"
        action="/panel/fichajes"
        className="bg-card grid gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_auto]"
      >
        <div className="space-y-1.5">
          <Label htmlFor="objetivo">Objetivo</Label>
          <SelectNativo
            id="objetivo"
            name="objetivo"
            defaultValue={filtros.objetivoId ?? ""}
          >
            <option value="">Todos los objetivos</option>
            {objetivos.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="guardia">Guardia</Label>
          <SelectNativo
            id="guardia"
            name="guardia"
            defaultValue={filtros.guardiaId ?? ""}
          >
            <option value="">Todos los guardias</option>
            {guardias.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nombre}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="desde">Desde</Label>
          <Input
            id="desde"
            name="desde"
            type="date"
            defaultValue={filtros.desde}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="hasta">Hasta</Label>
          <Input
            id="hasta"
            name="hasta"
            type="date"
            defaultValue={filtros.hasta}
            required
          />
        </div>
        <div className="flex items-end gap-2">
          <Button type="submit">
            <Filter className="size-4" /> Filtrar
          </Button>
          <Button asChild variant="ghost">
            <Link href="/panel/fichajes">Limpiar</Link>
          </Button>
        </div>
      </form>
      {aviso && (
        <p
          role="alert"
          className="border-advertencia/30 bg-advertencia-suave text-advertencia rounded-lg border px-3 py-2 text-sm"
        >
          {aviso}
        </p>
      )}
    </div>
  );
}

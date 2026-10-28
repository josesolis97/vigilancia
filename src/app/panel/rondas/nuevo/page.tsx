import type { Metadata } from "next";
import { Suspense } from "react";

import { crearPlan } from "@/features/rondas/application/acciones";
import { objetivosActivos } from "@/features/rondas/application/consultas";
import { FormularioPlan } from "@/features/rondas/ui/formulario-plan";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Nuevo plan de ronda" };

async function Contenido() {
  const objetivos = await objetivosActivos();
  return (
    <>
      <PageHeader
        titulo="Nuevo plan de ronda"
        descripcion="Definí cuándo se hace la ronda. Los puntos a recorrer se cargan en el paso siguiente."
      />
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>
            <h2>Datos del plan</h2>
          </CardTitle>
          <CardDescription>
            Cada ejecución tendrá una ventana para completarse más una
            tolerancia antes de darse por vencida.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormularioPlan
            accion={crearPlan}
            etiquetaGuardar="Crear plan"
            objetivos={objetivos}
          />
        </CardContent>
      </Card>
    </>
  );
}

export default function PaginaNuevoPlan() {
  return (
    <Suspense fallback={<Skeleton className="h-96 max-w-2xl" />}>
      <Contenido />
    </Suspense>
  );
}

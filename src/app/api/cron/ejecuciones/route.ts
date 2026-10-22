import { generarTodas } from "@/features/rondas/application/generacion-servidor";
import { manejarCronEjecuciones } from "@/features/rondas/application/manejar-cron";

// Lo dispara pg_cron + pg_net cada 15 minutos con `Authorization: Bearer $CRON_SECRET`.
export async function POST(request: Request) {
  return manejarCronEjecuciones(request, {
    secreto: process.env.CRON_SECRET,
    generar: generarTodas,
  });
}

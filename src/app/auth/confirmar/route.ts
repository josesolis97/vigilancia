import { NextResponse, type NextRequest } from "next/server";

import { APP_URL } from "@/shared/supabase/entorno";
import { crearClienteServidor } from "@/shared/supabase/servidor";

/**
 * Destino del enlace del mail de recuperacion: canjea el token_hash por una sesion (cookies)
 * y manda a elegir la clave nueva. Si el enlace es invalido o vencio, vuelve a pedir uno.
 * Las redirecciones usan APP_URL: detras de Traefik, request.nextUrl trae el host interno.
 */
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const tipo = request.nextUrl.searchParams.get("type");

  if (tokenHash && tipo === "recovery") {
    const supabase = await crearClienteServidor();
    const { error } = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: tokenHash,
    });
    if (!error) {
      return NextResponse.redirect(new URL("/restablecer-clave", APP_URL));
    }
  }
  return NextResponse.redirect(
    new URL("/recuperar-clave?error=enlace", APP_URL),
  );
}

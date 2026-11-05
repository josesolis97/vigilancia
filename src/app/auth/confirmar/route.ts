import { NextResponse, type NextRequest } from "next/server";

import { crearClienteServidor } from "@/shared/supabase/servidor";

/**
 * Destino del enlace del mail de recuperacion: canjea el token_hash por una sesion (cookies)
 * y manda a elegir la clave nueva. Si el enlace es invalido o vencio, vuelve a pedir uno.
 */
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const tipo = request.nextUrl.searchParams.get("type");
  const destino = request.nextUrl.clone();
  destino.search = "";

  if (tokenHash && tipo === "recovery") {
    const supabase = await crearClienteServidor();
    const { error } = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: tokenHash,
    });
    if (!error) {
      destino.pathname = "/restablecer-clave";
      return NextResponse.redirect(destino);
    }
  }
  destino.pathname = "/recuperar-clave";
  destino.searchParams.set("error", "enlace");
  return NextResponse.redirect(destino);
}

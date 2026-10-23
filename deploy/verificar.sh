#!/usr/bin/env bash
# Chequeos de salud de solo lectura. Correr EN EL SERVIDOR cuando quieras:
#   bash /opt/vigilancia/src/deploy/verificar.sh
# Variables opcionales: DB_CONTAINER (supabase-db), DB_USER (postgres), DB_NAME (postgres),
#   SUPA_DIR, APP_DOMINIO, API_URL (se lee SUPABASE_PUBLIC_URL del .env de Supabase si no se define)
# Salida: 0 si todo OK, 1 si algo fallo. Los AVISOS no hacen fallar.
set -uo pipefail

DB_CONTAINER="${DB_CONTAINER:-supabase-db}"
DB_USER="${DB_USER:-postgres}"
DB_NAME="${DB_NAME:-postgres}"
SUPA_DIR="${SUPA_DIR:-/root/supabase-projec/supabase-project}"
APP_DOMINIO="${APP_DOMINIO:-app.castecnologia.com.ar}"
SUPA_ENV="$SUPA_DIR/.env"
FALLOS=0

ok()    { printf '  [OK] %s\n' "$*"; }
aviso() { printf '  [!!] %s\n' "$*"; }
falla() { printf '  [XX] %s\n' "$*"; FALLOS=$((FALLOS + 1)); }
sql()   { docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -X -At -c "$1" 2>/dev/null; }
leer_env() { grep -E "^$1=" "$SUPA_ENV" 2>/dev/null | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'\$//"; }
http() { curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$@" 2>/dev/null || echo 000; }

echo "== Contenedores =="
for c in vigilancia-app traefik supabase-db supabase-auth supabase-rest realtime-dev.supabase-realtime supabase-storage supabase-envoy; do
  estado="$(docker inspect -f '{{.State.Status}}{{if .State.Health}}/{{.State.Health.Status}}{{end}}' "$c" 2>/dev/null || echo ausente)"
  case "$estado" in
    running|running/healthy) ok "$c: $estado" ;;
    running/*) aviso "$c: $estado" ;;
    *) falla "$c: $estado" ;;
  esac
done

echo "== App =="
c="$(http "https://$APP_DOMINIO/login")"
[ "$c" = "200" ] && ok "GET /login -> $c" || falla "GET /login -> $c (esperado 200)"
c="$(http "https://$APP_DOMINIO/sw.js")"
[ "$c" = "200" ] && ok "GET /sw.js -> $c" || falla "GET /sw.js -> $c (esperado 200)"

echo "== API de Supabase =="
API_URL="${API_URL:-$(leer_env SUPABASE_PUBLIC_URL)}"
ANON="$(leer_env ANON_KEY)"
if [ -z "$API_URL" ] || [ -z "$ANON" ]; then
  falla "no pude leer SUPABASE_PUBLIC_URL / ANON_KEY de $SUPA_ENV"
else
  c="$(http -H "apikey: $ANON" "$API_URL/auth/v1/health")"
  [ "$c" = "200" ] && ok "auth /health -> $c" || falla "auth /health -> $c"
  c="$(http -H "apikey: $ANON" "$API_URL/rest/v1/")"
  [ "$c" = "200" ] && ok "rest /rest/v1/ -> $c" || falla "rest /rest/v1/ -> $c"
  # Con DISABLE_SIGNUP=true debe rechazar (422). Si respondiera 200 estaria CREANDO un usuario.
  c="$(http -X POST -H "apikey: $ANON" -H 'Content-Type: application/json' \
        -d '{"email":"verificar-registro-cerrado@invalid.example","password":"No-Se-Crea-123!"}' "$API_URL/auth/v1/signup")"
  if [ "$c" = "422" ]; then ok "signup cerrado (422)"
  elif [ "$c" = "200" ]; then falla "SIGNUP ABIERTO (200): se creo un usuario de prueba verificar-registro-cerrado@invalid.example. Borralo y revisa DISABLE_SIGNUP"
  else falla "signup respondio $c (esperado 422)"; fi
fi

echo "== pg_cron =="
jobs="$(sql "select jobname || ' ' || schedule || ' activo=' || active from cron.job order by jobname")"
for j in generar-ejecuciones cerrar-vencidas; do
  if printf '%s\n' "$jobs" | grep -q "^$j "; then ok "job $(printf '%s\n' "$jobs" | grep "^$j ")"; else falla "falta el job $j"; fi
done
for j in generar-ejecuciones cerrar-vencidas; do
  ult="$(sql "select d.status || ' | ' || to_char(d.start_time, 'YYYY-MM-DD HH24:MI:SS') || ' | ' || coalesce(left(d.return_message, 60), '') || ' | hace ' || round(extract(epoch from (now() - d.start_time)) / 60) || ' min' from cron.job_run_details d join cron.job jb using (jobid) where jb.jobname = '$j' order by d.start_time desc limit 1")"
  if [ -z "$ult" ]; then aviso "job $j: todavia sin ejecuciones en cron.job_run_details"
  elif printf '%s' "$ult" | grep -q '^succeeded'; then ok "ultima corrida $j: $ult"
  else falla "ultima corrida $j: $ult"; fi
done
resp="$(sql "select status_code || ' | ' || created from net._http_response order by created desc limit 1")"
[ -n "$resp" ] && echo "  [..] ultima respuesta HTTP del cron (pg_net): $resp (esperado 200)"
if ! sql "select count(*) from vault.secrets where name in ('cron_ejecuciones_url', 'cron_secret')" | grep -qx 2; then
  falla "faltan secretos de Vault cron_ejecuciones_url / cron_secret"
else ok "secretos de Vault presentes (valores no se muestran)"; fi

echo
if [ "$FALLOS" -eq 0 ]; then echo "TODO OK"; exit 0; fi
echo "$FALLOS chequeo(s) fallaron"; exit 1

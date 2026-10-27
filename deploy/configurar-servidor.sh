#!/usr/bin/env bash
# Prepara el servidor para vigilancia. Correr UNA VEZ como root EN EL SERVIDOR (y repetible: es idempotente).
#
#   bash /opt/vigilancia/src/deploy/configurar-servidor.sh --dry-run   # 1) solo mira e informa; no cambia nada
#   bash /opt/vigilancia/src/deploy/configurar-servidor.sh             # 2) aplica
#
# Que hace:
#   1. Crea /opt/vigilancia/app.secrets (chmod 600) con SUPABASE_SERVICE_ROLE_KEY y CRON_SECRET si faltan.
#   2. Detecta que migraciones de supabase/migrations ya estan aplicadas (supabase_migrations.schema_migrations
#      y sondeo de objetos), hace pg_dump y aplica SOLO las que faltan, cada una en su transaccion.
#      Si el estado es ambiguo, se DETIENE e informa (no adivina).
#   3. Upsert de los secretos de Vault cron_ejecuciones_url / cron_secret.
#   4. Verifica jobs de pg_cron, pg_net, publicacion realtime, buckets y politicas de Storage.
#
# Variables (todas opcionales):
#   DB_CONTAINER (supabase-db)  DB_USER (postgres)  DB_NAME (postgres)
#   SUPA_DIR (/root/supabase-projec/supabase-project)  BASE_DIR (/opt/vigilancia)
#   BACKUP_DIR (/root/backups-vigilancia)  APP_DOMINIO (app.castecnologia.com.ar)
# Opciones: --dry-run   --migraciones DIR
#
# Codigos de salida: 0 ok | 1 error o verificacion fallida | 2 estado ambiguo (abortado sin cambios)
set -euo pipefail
export LC_ALL=C

DB_CONTAINER="${DB_CONTAINER:-supabase-db}"
DB_USER="${DB_USER:-postgres}"
DB_NAME="${DB_NAME:-postgres}"
SUPA_DIR="${SUPA_DIR:-/root/supabase-projec/supabase-project}"
BASE_DIR="${BASE_DIR:-/opt/vigilancia}"
BACKUP_DIR="${BACKUP_DIR:-/root/backups-vigilancia}"
APP_DOMINIO="${APP_DOMINIO:-app.castecnologia.com.ar}"
DIR_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIG_DIR="$DIR_SCRIPT/../supabase/migrations"
DRY_RUN=0

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --migraciones) shift; MIG_DIR="${1:?falta el directorio}" ;;
    -h|--help) sed -n '2,24p' "$0"; exit 0 ;;
    *) echo "Opcion desconocida: $1" >&2; exit 2 ;;
  esac
  shift
done

SUPA_ENV="$SUPA_DIR/.env"
SECRETS="$BASE_DIR/app.secrets"
URL_CRON="https://$APP_DOMINIO/api/cron/ejecuciones"
FALLOS=0

titulo() { printf '\n== %s ==\n' "$*"; }
info()   { printf '  [..] %s\n' "$*"; }
ok()     { printf '  [OK] %s\n' "$*"; }
aviso()  { printf '  [!!] %s\n' "$*"; }
falla()  { printf '  [XX] %s\n' "$*"; FALLOS=$((FALLOS + 1)); }
accion() { if [ "$DRY_RUN" = 1 ]; then printf '  [DRY] se haria: %s\n' "$*"; else printf '  [>>] %s\n' "$*"; fi; }

[ "$DRY_RUN" = 1 ] && echo "MODO DRY-RUN: no se modifica nada (ni archivos, ni base de datos)."

# ---------- helpers de base de datos ----------
psql_base() { docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -X -v ON_ERROR_STOP=1 "$@"; }
sql() { psql_base -At -c "$1"; }          # devuelve filas crudas
sql_stdin() { psql_base -At; }            # SQL por stdin (para valores secretos: no quedan en argv)

# Expresiones de sondeo
T() { echo "to_regclass('public.$1') is not null"; }
F() { echo "exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = '$1')"; }
BUCKET() { echo "exists(select 1 from storage.buckets where id = '$1')"; }
POL_STORAGE() { echo "exists(select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = '$1')"; }
EXT() { echo "exists(select 1 from pg_extension where extname = '$1')"; }
COL() { echo "exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = '$1' and column_name = '$2')"; }
PUB() { echo "exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = '$1')"; }

# Objetos "firma" de cada migracion. TODOS presentes = aplicada; NINGUNO = falta; mezcla = ambiguo.
# Si agregas una migracion nueva, agrega aca su caso (sin caso: se confia en schema_migrations).
sondas() {
  case "$1" in
    20261021000100) T empresa; T perfil; F custom_access_token_hook; F auth_empresa_id; F auth_rol ;;
    20261021000200) T objetivo; T asignacion_objetivo; T punto_control; F generar_token_qr; F regenerar_token ;;
    20261021000300) T fichaje; T turno_abierto; F registrar_fichaje; F corregir_fichaje; F distancia_haversine_m ;;
    20261021000400) T empresa_marca; BUCKET marca; POL_STORAGE marca_select ;;
    20261021000500) T plan_ronda; T plan_ronda_punto; T ronda_ejecucion; F guardar_puntos_plan; F insertar_ejecuciones ;;
    20261021000600) F disparar_generacion_ejecuciones; EXT pg_cron; EXT pg_net ;;
    20261021000700) T escaneo; F registrar_escaneo; F cerrar_vencidas; F recalcular_estado; F baja_ejecuciones_futuras ;;
    20261021000800) F puntos_escaneados ;;
    20261022000100) T tipo_novedad ;;
    20261022000200) T novedad; F registrar_novedad; F corregir_novedad ;;
    20261022000300) T novedad_adjunto; F registrar_adjunto; F puede_subir_adjunto; BUCKET novedades; POL_STORAGE novedades_select ;;
    20261022000400)
      echo "exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'registrar_escaneo' and p.pronargs >= 8)"
      echo "not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'registrar_escaneo' and p.pronargs = 7)" ;;
    20261023000100) T panel_guardias_en_turno; T panel_rondas_hoy; T panel_novedades_recientes; T panel_escaneos_invalidos_hoy ;;
    20261023000200) PUB novedad; PUB escaneo; PUB fichaje; PUB ronda_ejecucion ;;
    20261024000100) F listar_usuarios; F proteger_ultimo_admin; COL perfil debe_cambiar_clave ;;
    20261024000200) T panel_fichajes; F fichaje_vigente; COL fichaje motivo_correccion ;;
    20261027000100)
      COL punto_control interior; COL escaneo origen_ubicacion; COL escaneo ubicacion_en
      echo "exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'registrar_escaneo' and p.pronargs = 10)" ;;
    20261028000100) T operador_plataforma; COL empresa activa; F listar_empresas; F cambiar_estado_empresa; F es_operador_plataforma ;;
    *) return 0 ;;
  esac
}

leer_env_supabase() {
  grep -E "^$1=" "$SUPA_ENV" | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'\$//" || true
}
valor_secrets() {
  [ -f "$SECRETS" ] || return 0
  grep -E "^$1=" "$SECRETS" | tail -n 1 | cut -d= -f2- || true
}

# ---------- 0. prechecks ----------
titulo "0. Prechecks"
command -v docker >/dev/null || { echo "docker no esta instalado/en PATH" >&2; exit 1; }
if [ "$(docker inspect -f '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null || echo false)" != "true" ]; then
  echo "El contenedor '$DB_CONTAINER' no esta corriendo (DB_CONTAINER=...)." >&2; exit 1
fi
sql "select 1" >/dev/null || { echo "No se pudo conectar a la base ($DB_USER@$DB_NAME)." >&2; exit 1; }
ok "base accesible via contenedor $DB_CONTAINER ($DB_USER@$DB_NAME)"
[ -d "$MIG_DIR" ] || { echo "No existe el directorio de migraciones: $MIG_DIR" >&2; exit 1; }
MIG_DIR="$(cd "$MIG_DIR" && pwd)"
mapfile -t ARCHIVOS < <(printf '%s\n' "$MIG_DIR"/*.sql | sort)
[ -f "${ARCHIVOS[0]}" ] || { echo "No hay .sql en $MIG_DIR" >&2; exit 1; }
ok "${#ARCHIVOS[@]} migraciones en $MIG_DIR"
if [ "$(sql "select to_regclass('vault.secrets') is not null")" != "t" ]; then
  aviso "no existe el schema vault (extension supabase_vault): los secretos del cron no se podran guardar"
fi

# ---------- 1. app.secrets ----------
titulo "1. Secretos de la app ($SECRETS)"
if [ -f "$SECRETS" ]; then ok "ya existe (no se sobrescribe)"; else accion "crear $SECRETS (chmod 600)"; fi

FALTA_SRK=0; FALTA_CRON=0
[ -n "$(valor_secrets SUPABASE_SERVICE_ROLE_KEY)" ] || FALTA_SRK=1
[ -n "$(valor_secrets CRON_SECRET)" ] || FALTA_CRON=1

if [ "$FALTA_SRK" = 1 ]; then
  if [ -f "$SUPA_ENV" ] && [ -n "$(leer_env_supabase SERVICE_ROLE_KEY)" ]; then
    accion "agregar SUPABASE_SERVICE_ROLE_KEY (leida de $SUPA_ENV; no se imprime)"
  elif [ "$DRY_RUN" = 1 ]; then
    aviso "no se encontro SERVICE_ROLE_KEY en $SUPA_ENV (en una corrida real esto es un error)"
  else
    echo "ERROR: no se pudo leer SERVICE_ROLE_KEY de $SUPA_ENV" >&2; exit 1
  fi
else ok "SUPABASE_SERVICE_ROLE_KEY presente"; fi
if [ "$FALTA_CRON" = 1 ]; then accion "agregar CRON_SECRET (openssl rand -hex 32; no se imprime)"; else ok "CRON_SECRET presente"; fi

if [ "$DRY_RUN" = 0 ] && [ "$((FALTA_SRK + FALTA_CRON))" -gt 0 ]; then
  mkdir -p "$BASE_DIR"
  ( umask 077; touch "$SECRETS" )
  chmod 600 "$SECRETS"
  [ -s "$SECRETS" ] && [ -n "$(tail -c1 "$SECRETS")" ] && echo >> "$SECRETS"
  if [ "$FALTA_SRK" = 1 ]; then
    printf 'SUPABASE_SERVICE_ROLE_KEY=%s\n' "$(leer_env_supabase SERVICE_ROLE_KEY)" >> "$SECRETS"
  fi
  if [ "$FALTA_CRON" = 1 ]; then
    printf 'CRON_SECRET=%s\n' "$(openssl rand -hex 32)" >> "$SECRETS"
  fi
  chmod 600 "$SECRETS"
  ok "app.secrets actualizado (permisos 600)"
fi

# ---------- 2. migraciones ----------
titulo "2. Migraciones"
TABLA_MIG=$(sql "select to_regclass('supabase_migrations.schema_migrations') is not null")
REGISTRADAS=""
if [ "$TABLA_MIG" = "t" ]; then
  REGISTRADAS="$(sql "select version from supabase_migrations.schema_migrations")"
  N_REG=$(printf '%s\n' "$REGISTRADAS" | grep -c . || true)
  info "supabase_migrations.schema_migrations existe con $N_REG versiones registradas"
else
  info "supabase_migrations.schema_migrations NO existe: el estado se deduce solo por sondeo de objetos"
fi
AUTORITATIVA=0
if [ "$TABLA_MIG" = "t" ] && [ "${N_REG:-0}" -gt 0 ]; then AUTORITATIVA=1; fi

declare -a VERS NOMBRES ESTADOS DETALLES
AMBIGUO=0
VISTO_AUSENTE=""
printf '  %-16s %-26s %-9s %-11s %s\n' VERSION NOMBRE OBJETOS REGISTRADA ACCION
for f in "${ARCHIVOS[@]}"; do
  base="$(basename "$f" .sql)"
  ver="${base%%_*}"
  nom="${base#*_}"
  mapfile -t EXPRS < <(sondas "$ver")
  total=${#EXPRS[@]}
  ok_n=0
  if [ "$total" -gt 0 ]; then
    suma=""
    for e in "${EXPRS[@]}"; do suma="${suma:+$suma + }($e)::int"; done
    ok_n="$(sql "select $suma")"
  fi
  if printf '%s\n' "$REGISTRADAS" | grep -qx "$ver"; then reg="si"; else reg="no"; fi

  estado=""; detalle=""
  if [ "$total" -eq 0 ]; then
    if [ "$reg" = "si" ]; then estado="aplicada"
    elif [ "$AUTORITATIVA" = 1 ]; then estado="aplicar"; detalle="sin sondas; no figura en schema_migrations"
    else estado="ambiguo"; detalle="sin sondas definidas y sin schema_migrations confiable"; fi
  elif [ "$ok_n" -eq "$total" ]; then
    estado="aplicada"
    [ "$reg" = "no" ] && estado="adoptar"
  elif [ "$ok_n" -eq 0 ]; then
    if [ "$reg" = "si" ]; then estado="ambiguo"; detalle="figura registrada pero no existe ningun objeto"
    else estado="aplicar"; fi
  else
    estado="ambiguo"; detalle="aplicada a medias ($ok_n de $total objetos existen)"
  fi

  # Coherencia de orden: una migracion aplicada no puede venir despues de una faltante.
  if [ "$estado" = "aplicada" ] || [ "$estado" = "adoptar" ]; then
    if [ -n "$VISTO_AUSENTE" ] && [ "$total" -gt 0 ]; then
      estado="ambiguo"; detalle="existe, pero la anterior $VISTO_AUSENTE falta"
    fi
  fi
  [ "$estado" = "aplicar" ] && [ -z "$VISTO_AUSENTE" ] && VISTO_AUSENTE="$ver"
  [ "$estado" = "ambiguo" ] && AMBIGUO=1

  case "$estado" in
    aplicada) accion_txt="nada (ya aplicada)" ;;
    adoptar)  accion_txt="registrar en schema_migrations (sin ejecutar)" ;;
    aplicar)  accion_txt="APLICAR" ;;
    ambiguo)  accion_txt="AMBIGUO: $detalle" ;;
  esac
  printf '  %-16s %-26s %-9s %-11s %s\n' "$ver" "${nom:0:26}" "$ok_n/$total" "$reg" "$accion_txt"
  VERS+=("$ver"); NOMBRES+=("$nom"); ESTADOS+=("$estado"); DETALLES+=("$f")
done

# Versiones registradas sin archivo (informativo)
if [ -n "$REGISTRADAS" ]; then
  while IFS= read -r v; do
    [ -n "$v" ] || continue
    ls "$MIG_DIR"/"${v}"_*.sql >/dev/null 2>&1 || aviso "schema_migrations tiene $v pero no hay archivo local (se ignora)"
  done <<< "$REGISTRADAS"
fi

if [ "$AMBIGUO" = 1 ]; then
  titulo "ESTADO AMBIGUO: me detengo sin cambiar nada"
  cat <<'TXT'
  Hay migraciones aplicadas a medias o en un orden incoherente. No adivino.
  Que hacer: revisa las filas AMBIGUO de la tabla de arriba, compara con la base
  (docker exec -it supabase-db psql -U postgres) y resolve a mano esa migracion;
  despues volve a correr este script con --dry-run.
TXT
  exit 2
fi

APLICAR=(); ADOPTAR=()
for i in "${!VERS[@]}"; do
  case "${ESTADOS[$i]}" in aplicar) APLICAR+=("$i") ;; adoptar) ADOPTAR+=("$i") ;; esac
done
info "a aplicar: ${#APLICAR[@]} | a registrar sin ejecutar: ${#ADOPTAR[@]}"

SQL_TABLA_MIG="create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);"
registrar_sql() { echo "insert into supabase_migrations.schema_migrations (version, name) values ('$1', '$2') on conflict (version) do nothing;"; }

HAY_CAMBIOS_DB=$(( ${#APLICAR[@]} + ${#ADOPTAR[@]} ))
if [ "$HAY_CAMBIOS_DB" -gt 0 ]; then
  if [ "$DRY_RUN" = 1 ]; then
    accion "pg_dump en $BACKUP_DIR antes de tocar la base"
    for i in "${APLICAR[@]}"; do accion "aplicar ${VERS[$i]}_${NOMBRES[$i]} (transaccion unica + registro)"; done
    for i in "${ADOPTAR[@]}"; do accion "registrar ${VERS[$i]} en schema_migrations"; done
  else
    mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
    DUMP="$BACKUP_DIR/pre-deploy-$(date +%Y%m%d-%H%M%S).dump"
    accion "pg_dump -> $DUMP"
    ( umask 077; docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$DUMP" )
    [ -s "$DUMP" ] || { echo "El backup quedo vacio; aborto sin tocar la base." >&2; rm -f "$DUMP"; exit 1; }
    ok "backup listo ($(du -h "$DUMP" | cut -f1))"

    for i in "${ADOPTAR[@]}"; do
      { echo "$SQL_TABLA_MIG"; registrar_sql "${VERS[$i]}" "${NOMBRES[$i]}"; } | psql_base -q --single-transaction -f - >/dev/null
      ok "registrada ${VERS[$i]} (ya estaba aplicada)"
    done
    for i in "${APLICAR[@]}"; do
      accion "aplicando ${VERS[$i]}_${NOMBRES[$i]}"
      {
        echo "$SQL_TABLA_MIG"
        tr -d '\r' < "${DETALLES[$i]}"
        printf '\n'
        registrar_sql "${VERS[$i]}" "${NOMBRES[$i]}"
      } | psql_base -q --single-transaction -f - >/dev/null || {
        echo "FALLO al aplicar ${VERS[$i]}; su transaccion se revirtio. Backup: $DUMP" >&2; exit 1; }
      ok "aplicada ${VERS[$i]}"
    done
  fi
else
  ok "nada que aplicar ni registrar"
fi

# ---------- 3. jobs de pg_cron (idempotente: cron.schedule por nombre reemplaza) ----------
titulo "3. Jobs de pg_cron"
job_existe() { sql "select coalesce((select schedule from cron.job where jobname = '$1'), '')" 2>/dev/null || echo ""; }
if [ "$(sql "select to_regclass('cron.job') is not null")" = "t" ]; then HAY_CRON=1; else HAY_CRON=0; fi
reparar_job() {
  local nombre="$1" horario="$2" funcion="$3" prerequisito="$4"
  local actual=""
  [ "$HAY_CRON" = 1 ] && actual="$(job_existe "$nombre")"
  if [ -n "$actual" ]; then
    if [ "$actual" = "$horario" ]; then ok "job $nombre presente ($actual)"
    else aviso "job $nombre existe con horario '$actual' (esperado '$horario'); no lo toco"; fi
    return
  fi
  if [ "$DRY_RUN" = 1 ]; then
    accion "agendar job $nombre ($horario) si falta tras las migraciones"
  elif [ "$(sql "select exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = '$prerequisito')")" = "t" ]; then
    # Mismas sentencias que las migraciones 20261021000600 y 20261021000700.
    sql "select cron.schedule('$nombre', '$horario', \$job\$select public.$funcion()\$job\$)" >/dev/null
    ok "job $nombre agendado ($horario)"
  else
    falla "job $nombre falta y la funcion public.$prerequisito no existe"
  fi
}
reparar_job generar-ejecuciones '*/15 * * * *' disparar_generacion_ejecuciones disparar_generacion_ejecuciones
reparar_job cerrar-vencidas '*/5 * * * *' cerrar_vencidas cerrar_vencidas

# ---------- 4. Vault ----------
titulo "4. Secretos de Vault (cron_ejecuciones_url / cron_secret)"
CRON_SECRET_VAL="$(valor_secrets CRON_SECRET)"
estado_vault() {  # nombre valor -> ausente|igual|distinto|error
  local esc="${2//\'/\'\'}"
  printf "select case when not exists(select 1 from vault.secrets where name = '%s') then 'ausente' when (select decrypted_secret from vault.decrypted_secrets where name = '%s') = '%s' then 'igual' else 'distinto' end;" "$1" "$1" "$esc" | sql_stdin 2>/dev/null || echo error
}
vault_upsert() {  # nombre valor
  local esc="${2//\'/\'\'}" salida
  if ! salida="$(printf "do \$do\$ declare v uuid; begin select id into v from vault.secrets where name = '%s'; if v is null then perform vault.create_secret('%s', '%s'); else perform vault.update_secret(v, '%s'); end if; end \$do\$;" "$1" "$esc" "$1" "$esc" | sql_stdin 2>&1)"; then
    echo "${salida//"$2"/***}" >&2
    return 1
  fi
}
manejar_secreto() {
  local nombre="$1" valor="$2" est
  if [ -z "$valor" ]; then
    if [ "$DRY_RUN" = 1 ]; then accion "guardar $nombre en Vault (el valor se genera en la corrida real)"; else falla "no hay valor para $nombre"; fi
    return
  fi
  est="$(estado_vault "$nombre" "$valor")"
  case "$est" in
    igual) ok "$nombre ya esta en Vault con el valor correcto" ;;
    ausente|distinto)
      if [ "$DRY_RUN" = 1 ]; then accion "guardar $nombre en Vault ($est)"
      elif vault_upsert "$nombre" "$valor"; then ok "$nombre guardado en Vault ($est -> igual)"
      else falla "no se pudo guardar $nombre en Vault"; fi ;;
    *) falla "no se pudo consultar Vault para $nombre" ;;
  esac
}
manejar_secreto cron_ejecuciones_url "$URL_CRON"
manejar_secreto cron_secret "$CRON_SECRET_VAL"

# ---------- 5. verificaciones (solo lectura) ----------
titulo "5. Verificaciones"
chequear() {  # descripcion expresion_sql
  local r
  r="$(sql "select ($2)" 2>/dev/null || echo error)"
  if [ "$r" = "t" ]; then ok "$1"
  elif [ "$DRY_RUN" = 1 ]; then aviso "$1: NO (puede corregirse en la corrida real)"
  else falla "$1"; fi
}
chequear "extension pg_cron" "$(EXT pg_cron)"
chequear "extension pg_net" "$(EXT pg_net)"
chequear "job generar-ejecuciones agendado" "exists(select 1 from cron.job where jobname = 'generar-ejecuciones')"
chequear "job cerrar-vencidas agendado" "exists(select 1 from cron.job where jobname = 'cerrar-vencidas')"
chequear "Vault: cron_ejecuciones_url y cron_secret" "(select count(*) from vault.secrets where name in ('cron_ejecuciones_url', 'cron_secret')) = 2"
for t in novedad escaneo fichaje ronda_ejecucion; do
  chequear "publicacion supabase_realtime incluye public.$t" "$(PUB "$t")"
done
chequear "bucket marca" "$(BUCKET marca)"
chequear "bucket novedades" "$(BUCKET novedades)"
for p in marca_select marca_insert_admin marca_update_admin marca_delete_admin novedades_select novedades_insert; do
  chequear "politica storage.objects.$p" "$(POL_STORAGE "$p")"
done
chequear "hook custom_access_token_hook existe" "$(F custom_access_token_hook)"
# Deriva de permisos: con la anon key (publica) nadie debe poder ejecutar funciones de la app.
chequear "ninguna funcion de public ejecutable por anon" "not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and not exists(select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'))"
chequear "anon sin acceso a tablas de public" "not exists(select 1 from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public')"

echo
info "jobs actuales de cron:"
sql "select '     ' || jobname || '  ' || schedule || '  activo=' || active from cron.job order by jobname" 2>/dev/null || true
info "(GoTrue ya tiene el hook configurado segun el .env de Supabase; este script no lo toca)"

titulo "Resultado"
if [ "$DRY_RUN" = 1 ]; then
  echo "  DRY-RUN terminado: no se cambio nada. Si el plan te cierra, corre el script sin --dry-run."
  exit 0
fi
if [ "$FALLOS" -gt 0 ]; then echo "  $FALLOS verificacion(es) fallaron. Revisa arriba." >&2; exit 1; fi
echo "  Servidor configurado. Siguiente paso: deploy/subir.sh desde tu PC."

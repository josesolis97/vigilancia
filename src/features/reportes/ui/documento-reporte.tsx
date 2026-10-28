/* eslint-disable jsx-a11y/alt-text -- el <Image> de @react-pdf no es un <img> del DOM */
import {
  Document,
  Font,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactNode } from "react";

// Sin guiones de corte: un motivo o un nombre partido a mitad de palabra se lee mal impreso.
Font.registerHyphenationCallback((palabra) => [palabra]);

import { colorSobre } from "@/features/marca/domain/contraste";
import {
  ETIQUETA_GRAVEDAD,
  GRAVEDADES,
  type Gravedad,
} from "@/features/novedades/domain/tipo-novedad";
import {
  formatearDiaISO,
  formatearFechaHoraCompleta,
} from "@/shared/tiempo/formato";

import {
  ETIQUETA_ESTADO,
  formatearDuracion,
  formatearPorcentaje,
  resumenFotos,
} from "../domain/formato";
import type {
  CadenaNovedad,
  EscaneoReporte,
  ModeloReporte,
  RondaReporte,
  TurnoReporte,
} from "../domain/reporte";

/**
 * Dibujo del reporte (R8.2). Solo recibe el modelo ya armado: sin coordenadas ni datos
 * personales por construccion. Usa la fuente Helvetica incorporada (cubre acentos y la enie).
 * Los marcadores importantes van tambien como TEXTO (no solo color) para que se lean impresos
 * en blanco y negro.
 */

export type LogoPdf = { data: Uint8Array; formato: "png" | "jpg" };

const TEXTO = "#111827";
const APAGADO = "#6b7280";
const BORDE = "#d1d5db";
const FONDO_SUAVE = "#f3f4f6";

const COLOR_GRAVEDAD: Record<Gravedad, string> = {
  critica: "#b91c1c",
  alta: "#c2410c",
  media: "#a16207",
  info: "#475569",
};

const e = StyleSheet.create({
  pagina: {
    paddingTop: 34,
    paddingHorizontal: 34,
    paddingBottom: 52,
    fontFamily: "Helvetica",
    fontSize: 9,
    color: TEXTO,
  },
  // lineHeight en la pagina rompe los textos con `render` (numero de pagina): va en el contenido.
  contenido: { lineHeight: 1.35 },
  banda: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 4,
    marginBottom: 12,
  },
  logo: { height: 38, width: 90, objectFit: "contain", marginRight: 12 },
  tituloBanda: { fontSize: 17, fontFamily: "Helvetica-Bold" },
  subtituloBanda: { fontSize: 10, marginTop: 2 },
  metaFila: { flexDirection: "row", marginBottom: 2 },
  metaEtiqueta: { width: 62, color: APAGADO },
  metaValor: { flex: 1, fontFamily: "Helvetica-Bold" },
  aviso: {
    marginTop: 10,
    padding: 8,
    backgroundColor: FONDO_SUAVE,
    borderRadius: 3,
    fontFamily: "Helvetica-Bold",
  },
  seccion: { marginTop: 16 },
  tituloSeccion: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    paddingBottom: 3,
    marginBottom: 6,
    borderBottomWidth: 1,
  },
  subtitulo: { fontSize: 10, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  vacio: { color: APAGADO, fontStyle: "italic" },
  datos: { flexDirection: "row", flexWrap: "wrap" },
  dato: {
    width: "50%",
    flexDirection: "row",
    paddingRight: 12,
    marginBottom: 2,
  },
  datoEtiqueta: { width: 105, color: APAGADO },
  datoValor: { flex: 1, fontFamily: "Helvetica-Bold" },
  tabla: { borderWidth: 1, borderColor: BORDE, borderRadius: 2 },
  filaCab: {
    flexDirection: "row",
    backgroundColor: FONDO_SUAVE,
    borderBottomWidth: 1,
    borderBottomColor: BORDE,
  },
  fila: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: BORDE,
  },
  celdaCab: { padding: 4, fontFamily: "Helvetica-Bold", fontSize: 8 },
  celda: { padding: 4 },
  ronda: { marginBottom: 10 },
  rondaCab: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 5,
    backgroundColor: FONDO_SUAVE,
    marginBottom: 3,
  },
  rondaTitulo: { fontFamily: "Helvetica-Bold" },
  etiqueta: { fontFamily: "Helvetica-Bold", fontSize: 8 },
  novedad: {
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: BORDE,
  },
  novedadCab: { flexDirection: "row", flexWrap: "wrap", marginBottom: 1 },
  correccion: {
    marginTop: 4,
    marginLeft: 14,
    paddingLeft: 6,
    borderLeftWidth: 2,
    borderLeftColor: BORDE,
  },
  pieIzquierda: {
    position: "absolute",
    bottom: 20,
    left: 34,
    fontSize: 8,
    color: APAGADO,
  },
  pieDerecha: {
    position: "absolute",
    bottom: 20,
    left: 34,
    right: 34,
    textAlign: "right",
    fontSize: 8,
    color: APAGADO,
  },
});

const hora = (iso: string, tz: string) => formatearFechaHoraCompleta(iso, tz);

// --- Tabla generica -------------------------------------------------------------------------

type Columna = { titulo: string; ancho: string };

function Tabla({
  columnas,
  filas,
}: {
  columnas: Columna[];
  filas: ReactNode[][];
}) {
  return (
    <View style={e.tabla}>
      <View style={e.filaCab} fixed>
        {columnas.map((c) => (
          <Text key={c.titulo} style={[e.celdaCab, { width: c.ancho }]}>
            {c.titulo}
          </Text>
        ))}
      </View>
      {filas.map((fila, i) => (
        <View key={i} style={e.fila} wrap={false}>
          {fila.map((celda, j) => (
            <Text key={j} style={[e.celda, { width: columnas[j].ancho }]}>
              {celda}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function Seccion({
  titulo,
  color,
  primero,
  children,
}: {
  titulo: string;
  color: string;
  /** Primer bloque: viaja junto al titulo (un titulo nunca queda solo al pie de una pagina). */
  primero?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={e.seccion}>
      <View wrap={false}>
        <Text style={[e.tituloSeccion, { borderBottomColor: color }]}>
          {titulo}
        </Text>
        {primero}
      </View>
      {children}
    </View>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View style={e.dato}>
      <Text style={e.datoEtiqueta}>{etiqueta}</Text>
      <Text style={e.datoValor}>{valor}</Text>
    </View>
  );
}

// --- Secciones -------------------------------------------------------------------------------

function Resumen({ m }: { m: ModeloReporte }) {
  const { rondas, fichajes, novedades } = m;
  const abiertas = rondas.porEstado.en_curso + rondas.porEstado.pendiente;
  const gravedades = GRAVEDADES.slice()
    .reverse()
    .map((g) => `${ETIQUETA_GRAVEDAD[g]} ${novedades.porGravedad[g]}`)
    .join(", ");
  return (
    <Seccion titulo="Resumen" color={m.encabezado.color}>
      <View style={e.datos}>
        <Dato etiqueta="Rondas programadas" valor={String(rondas.total)} />
        <Dato
          etiqueta="Turnos registrados"
          valor={String(fichajes.turnos.length)}
        />
        <Dato etiqueta="Completas" valor={String(rondas.porEstado.completa)} />
        <Dato etiqueta="Novedades" valor={String(novedades.total)} />
        <Dato
          etiqueta="Incompletas"
          valor={String(rondas.porEstado.incompleta)}
        />
        <Dato etiqueta="Correcciones" valor={String(novedades.correcciones)} />
        <Dato etiqueta="Vencidas" valor={String(rondas.porEstado.vencida)} />
        <Dato etiqueta="Por gravedad" valor={gravedades} />
        <Dato etiqueta="En curso / pendientes" valor={String(abiertas)} />
        <Dato
          etiqueta="Cumplimiento"
          valor={formatearPorcentaje(rondas.cumplimientoPct)}
        />
      </View>
      <Text style={{ marginTop: 4, color: APAGADO, fontSize: 8 }}>
        Cumplimiento = rondas completas sobre las rondas ya cerradas (completas,
        incompletas y vencidas).
      </Text>
    </Seccion>
  );
}

function observaciones(t: TurnoReporte, tz: string): string {
  const o: string[] = [];
  if (t.fueraDeZona) o.push("Fuera de zona");
  if (t.precisionBaja) o.push("Precisión baja");
  if (t.ingreso !== null && t.egreso === null)
    o.push("Sin egreso en el período");
  if (t.ingreso === null) o.push("Ingreso previo al período");
  for (const c of t.correcciones) {
    o.push(
      c.original
        ? `Corregido: ${c.evento} original ${hora(c.original.instante, tz)} (${c.original.tipo})`
        : `Corregido: ${c.evento}`,
    );
  }
  return o.join(". ") || "-";
}

function Fichajes({ m }: { m: ModeloReporte }) {
  const tz = m.encabezado.tz;
  return (
    <Seccion titulo="Fichajes" color={m.encabezado.color}>
      {m.fichajes.sinActividad ? (
        <Text style={e.vacio}>
          Sin actividad: no hay fichajes en el período.
        </Text>
      ) : (
        <Tabla
          columnas={[
            { titulo: "Guardia", ancho: "18%" },
            { titulo: "Ingreso", ancho: "17%" },
            { titulo: "Egreso", ancho: "17%" },
            { titulo: "Duración", ancho: "11%" },
            { titulo: "Observaciones", ancho: "37%" },
          ]}
          filas={m.fichajes.turnos.map((t) => [
            t.guardia,
            t.ingreso ? hora(t.ingreso, tz) : "-",
            t.egreso ? hora(t.egreso, tz) : "-",
            t.duracionMin === null ? "-" : formatearDuracion(t.duracionMin),
            observaciones(t, tz),
          ])}
        />
      )}
    </Seccion>
  );
}

function detalleEscaneo(s: EscaneoReporte): string {
  const partes: string[] = [];
  if (s.distanciaM !== null) partes.push(`a ${Math.round(s.distanciaM)} m`);
  if (s.precisionM !== null) {
    partes.push(`precisión ${Math.round(s.precisionM)} m`);
  }
  if (s.origenUbicacion === "sin_gps") partes.push("sin GPS");
  if (s.origenUbicacion === "previa") partes.push("ubicación previa");
  let texto = partes.join(", ");
  if (s.relojSospechoso) texto += ". Reloj sospechoso";
  return texto;
}

const resultadoEscaneo = (s: EscaneoReporte) =>
  s.valido ? "Válido" : `Inválido: ${s.motivos.join(", ") || "sin detalle"}`;

function Ronda({
  r,
  tz,
  color,
}: {
  r: RondaReporte;
  tz: string;
  color: string;
}) {
  return (
    <View style={e.ronda}>
      <View style={e.rondaCab} wrap={false} minPresenceAhead={60}>
        <View>
          <Text style={e.rondaTitulo}>
            {r.plan} - {hora(r.inicio, tz)}
          </Text>
          <Text style={{ color: APAGADO }}>
            Ventana hasta {hora(r.ventanaFin, tz)}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[e.etiqueta, { color }]}>
            {ETIQUETA_ESTADO[r.estado]}
          </Text>
          <Text>{`${r.puntosOk} de ${r.puntosTotal} puntos`}</Text>
          {r.sincronizadaTarde && (
            <Text style={e.etiqueta}>Sincronizada tarde</Text>
          )}
        </View>
      </View>
      {r.escaneos.length === 0 ? (
        <Text style={e.vacio}>Sin escaneos registrados.</Text>
      ) : (
        <Tabla
          columnas={[
            { titulo: "Hora", ancho: "19%" },
            { titulo: "Punto", ancho: "17%" },
            { titulo: "Guardia", ancho: "17%" },
            { titulo: "Resultado", ancho: "27%" },
            { titulo: "Detalle", ancho: "20%" },
          ]}
          filas={r.escaneos.map((s) => [
            hora(s.instante, tz),
            s.punto,
            s.guardia,
            resultadoEscaneo(s),
            detalleEscaneo(s),
          ])}
        />
      )}
    </View>
  );
}

function Rondas({ m }: { m: ModeloReporte }) {
  const { tz, color } = m.encabezado;
  const { rondas } = m;
  return (
    <Seccion
      titulo="Rondas"
      color={color}
      primero={
        rondas.sinActividad ? (
          <Text style={e.vacio}>
            Sin actividad: no hay rondas en el período.
          </Text>
        ) : rondas.detalle.length > 0 ? (
          <Ronda r={rondas.detalle[0]} tz={tz} color={color} />
        ) : undefined
      }
    >
      {!rondas.sinActividad && (
        <>
          {rondas.detalle.slice(1).map((r) => (
            <Ronda key={r.id} r={r} tz={tz} color={color} />
          ))}
          {rondas.escaneosFueraDeRonda.length > 0 && (
            <View>
              <Text style={e.subtitulo}>Escaneos fuera de ronda</Text>
              <Tabla
                columnas={[
                  { titulo: "Hora", ancho: "19%" },
                  { titulo: "Punto", ancho: "17%" },
                  { titulo: "Guardia", ancho: "17%" },
                  { titulo: "Resultado", ancho: "27%" },
                  { titulo: "Detalle", ancho: "20%" },
                ]}
                filas={rondas.escaneosFueraDeRonda.map((s) => [
                  hora(s.instante, tz),
                  s.punto,
                  s.guardia,
                  resultadoEscaneo(s),
                  detalleEscaneo(s),
                ])}
              />
            </View>
          )}
        </>
      )}
    </Seccion>
  );
}

function Novedad({ c, tz }: { c: CadenaNovedad; tz: string }) {
  return (
    <View style={e.novedad} wrap={false}>
      {c.miembros.map((n, i) => (
        <View key={n.id} style={i === 0 ? undefined : e.correccion}>
          <View style={e.novedadCab}>
            <Text style={{ fontFamily: "Helvetica-Bold" }}>
              {n.esCorreccion ? "Corrección - " : ""}
              {hora(n.instante, tz)}
              {n.fueraDeRango ? " (fuera del período)" : ""} - {n.tipo} -{" "}
            </Text>
            <Text
              style={{
                fontFamily: "Helvetica-Bold",
                color: COLOR_GRAVEDAD[n.gravedad],
              }}
            >
              {ETIQUETA_GRAVEDAD[n.gravedad]}
            </Text>
            <Text style={{ color: APAGADO }}> - {n.guardia}</Text>
            {i < c.miembros.length - 1 && (
              <Text style={{ fontFamily: "Helvetica-Bold" }}> - Corregida</Text>
            )}
          </View>
          <Text>{n.texto}</Text>
          <Text style={{ color: APAGADO }}>
            {resumenFotos(n.fotos, n.fotosPendientes)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Novedades({ m }: { m: ModeloReporte }) {
  return (
    <Seccion
      titulo="Novedades"
      color={m.encabezado.color}
      primero={
        m.novedades.sinActividad ? (
          <Text style={e.vacio}>
            Sin actividad: no hay novedades en el período.
          </Text>
        ) : (
          <Novedad c={m.novedades.cadenas[0]} tz={m.encabezado.tz} />
        )
      }
    >
      {m.novedades.cadenas.slice(1).map((c) => (
        <Novedad key={c.miembros[0].id} c={c} tz={m.encabezado.tz} />
      ))}
    </Seccion>
  );
}

// --- Documento -------------------------------------------------------------------------------

export function DocumentoReporte({
  modelo,
  logo,
}: {
  modelo: ModeloReporte;
  logo: LogoPdf | null;
}) {
  const h = modelo.encabezado;
  const sobreBanda = colorSobre(h.color);
  return (
    <Document
      title={`Reporte de actividad - ${h.objetivo}`}
      author={h.empresa}
      creator="Vigilancia"
    >
      <Page size="A4" style={e.pagina}>
        <View style={e.contenido}>
          <View style={[e.banda, { backgroundColor: h.color }]}>
            {logo && (
              <Image
                style={e.logo}
                src={{ data: Buffer.from(logo.data), format: logo.formato }}
              />
            )}
            <View style={{ flex: 1 }}>
              <Text style={[e.tituloBanda, { color: sobreBanda }]}>
                Reporte de actividad
              </Text>
              <Text style={[e.subtituloBanda, { color: sobreBanda }]}>
                {h.empresa}
              </Text>
            </View>
          </View>

          <View style={e.metaFila}>
            <Text style={e.metaEtiqueta}>Objetivo</Text>
            <Text style={e.metaValor}>
              {h.objetivo}
              {h.direccion ? ` - ${h.direccion}` : ""}
            </Text>
          </View>
          <View style={e.metaFila}>
            <Text style={e.metaEtiqueta}>Período</Text>
            <Text style={e.metaValor}>
              {`${formatearDiaISO(h.desde)} al ${formatearDiaISO(h.hasta)}`}
            </Text>
          </View>
          <View style={e.metaFila}>
            <Text style={e.metaEtiqueta}>Generado</Text>
            <Text style={e.metaValor}>
              {`${hora(h.generadoEn, h.tz)} (${h.tz})`}
            </Text>
          </View>

          {modelo.sinActividad && (
            <Text style={e.aviso}>Sin actividad en el período.</Text>
          )}

          <Resumen m={modelo} />
          <Fichajes m={modelo} />
          <Rondas m={modelo} />
          <Novedades m={modelo} />
        </View>

        <Text style={e.pieIzquierda} fixed>
          {`${h.empresa} - ${h.objetivo} - ${formatearDiaISO(h.desde)} al ${formatearDiaISO(h.hasta)}`}
        </Text>
        <Text
          style={e.pieDerecha}
          fixed
          render={({ pageNumber, totalPages }) =>
            `Página ${pageNumber} de ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

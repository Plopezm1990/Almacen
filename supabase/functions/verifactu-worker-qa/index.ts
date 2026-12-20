// D6 · VERI*FACTU propio · fase 3: trabajador de envío al ENTORNO DE PRUEBAS de la AEAT.
//
// - Solo funciona en el proyecto QA y solo envía a prewww1/prewww10 (endpoints del WSDL oficial).
// - Lo llama una persona con sesión y la capacidad ABC_EMISOR_CAMBIAR en el local
//   (abc_verifactu_qa_autorizar_envio). El obligado lo decide el servidor, no el navegador.
// - Fase 4: también lo avisa la propia base de datos (modo AUTOMATICO, con pg_net) tras cada venta y
//   en un barrido de cada minuto. Ese aviso lleva un token de Vault que comprueba la base de datos
//   (abc_verifactu_qa_validar_auto), y solo vale si el envío automático está activado para el obligado.
// - La cola la maneja la base de datos (abc_verifactu_qa_reclamar_lote / registrar_resultado),
//   con service_role, que solo existe dentro de esta función.
// - El certificado de pruebas lo guarda el propietario como secretos del servidor:
//   VERIFACTU_QA_CERT_PEM y VERIFACTU_QA_KEY_PEM. Nunca se devuelve ni se registra en logs.
//   Sin certificado no se reclama nada de la cola.
// - Fase 5b: modo EXPORTAR. Devuelve el XML oficial de los registros de un periodo (con las mismas
//   huellas, comprobadas) para que el obligado los conserve. No envía nada ni usa el certificado; los
//   datos los lee la base de datos con la sesión y el permiso de quien lo pide (abc_verifactu_qa_exportar).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { prepararExportacion, procesarCiclo } from "../_shared/verifactu/trabajador.mjs";
import { cabecerasPeticion, endpointVerifactu } from "../_shared/verifactu/transporte.mjs";

const QA_PROJECT_REF = "qjqorixtkilwsndqayyx";
const SITE_HOST = "chic-entremet-9107cf.netlify.app";
const TIEMPO_MAXIMO_MS = 30_000;
const MAX_CICLOS = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function origenPermitido(origen: string) {
  if (!origen) return true;
  try {
    const url = new URL(origen);
    return url.protocol === "https:" &&
      (url.hostname === SITE_HOST || url.hostname.endsWith("--" + SITE_HOST));
  } catch {
    return false;
  }
}

function cors(req: Request) {
  const origen = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": origenPermitido(origen) ? origen : "",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), "Content-Type": "application/json" },
  });
}

function texto(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function mensaje(error: unknown) {
  return error && typeof error === "object" && "message" in error
    ? String((error as { message?: unknown }).message || "")
    : String(error || "");
}

/** Transporte con certificado de cliente. Nunca lanza: devuelve lo que pasó. */
function crearEnvio(cert: string, key: string, tipoCertificado: "certificado" | "sello") {
  const endpoint = endpointVerifactu("PRUEBAS", tipoCertificado);
  return async (sobre: string) => {
    let cliente: Deno.HttpClient | null = null;
    try {
      cliente = Deno.createHttpClient({ cert, key });
    } catch {
      return { errorRed: "TLS", enviado: false };
    }
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: cabecerasPeticion(),
        body: sobre,
        client: cliente,
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      });
      const cuerpo = await res.text();
      return { texto: cuerpo, httpStatus: res.status, enviado: true };
    } catch (error) {
      const nombre = error && typeof error === "object" && "name" in error ? String((error as { name?: unknown }).name) : "";
      const detalle = mensaje(error).toLowerCase();
      if (nombre === "TimeoutError" || nombre === "AbortError") return { errorRed: "TIEMPO_AGOTADO", enviado: true };
      if (/certificate|handshake|tls|ssl/.test(detalle)) return { errorRed: "TLS", enviado: false };
      // No se sabe si la petición llegó: se marca como desconocido y se reintenta (un duplicado cuenta como aceptado).
      return { errorRed: "RED", enviado: undefined };
    } finally {
      cliente?.close();
    }
  };
}

Deno.serve(async (req: Request) => {
  const origen = req.headers.get("Origin") || "";
  if (req.method === "OPTIONS") {
    if (!origenPermitido(origen)) return new Response("Origen no permitido", { status: 403, headers: cors(req) });
    return new Response("ok", { status: 200, headers: cors(req) });
  }
  if (req.method !== "POST") return json(req, { ok: false, qa: true, error: "Método no permitido." }, 405);
  if (!origenPermitido(origen)) return json(req, { ok: false, qa: true, error: "Origen no permitido." }, 403);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json(req, { ok: false, qa: true, error: "Configuración del servidor incompleta." }, 500);
  }
  // Barrera de entorno: este trabajador no existe fuera de QA.
  if (new URL(supabaseUrl).hostname !== `${QA_PROJECT_REF}.supabase.co`) {
    return json(req, { ok: false, qa: true, error: "Este trabajador solo funciona en QA." }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const empresaId = texto(body?.empresaId, 160);
  const modo = texto(body?.modo, 40).toUpperCase();
  let entidadFiscalId = "";

  if (modo === "EXPORTAR") {
    // Fase 5b: exportación del XML oficial con la sesión y el permiso de quien lo pide.
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json(req, { ok: false, qa: true, error: "Sesión no válida." }, 401);
    const localId = texto(body?.localId, 160);
    const desde = texto(body?.desde, 10);
    const hasta = texto(body?.hasta, 10);
    const parte = Number.isInteger(body?.parte) && body.parte >= 1 ? body.parte : 1;
    if (!empresaId || !localId || !FECHA.test(desde) || !FECHA.test(hasta)) {
      return json(req, { ok: false, qa: true, error: "Se necesitan empresaId, localId, desde y hasta (AAAA-MM-DD)." }, 400);
    }
    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: sesion, error: sesionError } = await caller.auth.getUser();
    if (sesionError || !sesion?.user) return json(req, { ok: false, qa: true, error: "No se pudo verificar la sesión." }, 401);
    const { data: datos, error: datosError } = await caller.rpc("abc_verifactu_qa_exportar", {
      p_empresa_id: empresaId,
      p_local_id: localId,
      p_desde: desde,
      p_hasta: hasta,
      p_parte: parte,
    });
    if (datosError) return json(req, { ok: false, qa: true, error: "No se pudieron leer los registros." }, 500);
    if (!datos?.ok) return json(req, { ok: false, qa: true, motivo: datos?.motivo || "SIN_DATOS", partes: datos?.partes ?? null });
    try {
      const { xml, registros } = await prepararExportacion(datos);
      const resumen = (datos.registros as Array<Record<string, unknown>>).map((r) => ({
        secuencia: r.secuencia,
        tipo_registro: r.tipo_registro,
        subsanacion: r.subsanacion,
        num_serie_factura: r.num_serie_factura,
        fecha_expedicion: r.fecha_expedicion,
        importe_total: r.importe_total,
        fecha_hora_huso_gen: r.fecha_hora_huso_gen,
        huella: r.huella,
        estado: r.estado,
        csv: r.csv,
        codigo_error: r.codigo_error,
        incidencia: r.incidencia,
      }));
      return json(req, {
        ok: true, qa: true, modo, entorno: "PRUEBAS", desde, hasta,
        parte: datos.parte, partes: datos.partes, total: datos.total, registros, xml, resumen,
      });
    } catch (error) {
      const codigo = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : "VF_ERROR";
      return json(req, { ok: false, qa: true, motivo: "EXPORTACION_INVALIDA", codigo }, 500);
    }
  } else if (modo === "AEAT_PRUEBAS") {
    // Envío pedido por una persona desde el panel: su sesión y su permiso en el local.
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json(req, { ok: false, qa: true, error: "Sesión no válida." }, 401);
    const localId = texto(body?.localId, 160);
    if (!empresaId || !localId) {
      return json(req, { ok: false, qa: true, error: "Se necesitan empresaId, localId y modo AEAT_PRUEBAS." }, 400);
    }
    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: sesion, error: sesionError } = await caller.auth.getUser();
    if (sesionError || !sesion?.user) return json(req, { ok: false, qa: true, error: "No se pudo verificar la sesión." }, 401);

    const { data: permiso, error: permisoError } = await caller.rpc("abc_verifactu_qa_autorizar_envio", {
      p_empresa_id: empresaId,
      p_local_id: localId,
    });
    if (permisoError || !permiso?.ok || !permiso?.entidad_fiscal_id) {
      return json(req, { ok: false, qa: true, error: "No tienes permiso para enviar registros VERI*FACTU en este local." }, 403);
    }
    entidadFiscalId = String(permiso.entidad_fiscal_id);
  } else if (modo === "AUTOMATICO") {
    // Fase 4: aviso de la propia base de datos (tras una venta o en el barrido de cada minuto).
    // Lleva un token que solo conoce Vault; lo comprueba la base de datos, que además exige que el
    // envío automático esté activado para ese obligado.
    const token = texto(req.headers.get("x-verifactu-auto"), 200);
    const obligadoAviso = texto(body?.entidadFiscalId, 64);
    if (!token || !empresaId || !UUID.test(obligadoAviso)) {
      return json(req, { ok: false, qa: true, error: "Aviso automático incompleto." }, 400);
    }
    const verificador = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: aviso, error: avisoError } = await verificador.rpc("abc_verifactu_qa_validar_auto", {
      p_token: token,
      p_empresa_id: empresaId,
      p_entidad_fiscal_id: obligadoAviso,
    });
    if (avisoError || !aviso?.ok || !aviso?.entidad_fiscal_id) {
      return json(req, { ok: false, qa: true, error: "Aviso automático no autorizado." }, 403);
    }
    entidadFiscalId = String(aviso.entidad_fiscal_id);
  } else {
    return json(req, { ok: false, qa: true, error: "Se necesitan empresaId, localId y modo AEAT_PRUEBAS." }, 400);
  }

  const cert = Deno.env.get("VERIFACTU_QA_CERT_PEM") || "";
  const key = Deno.env.get("VERIFACTU_QA_KEY_PEM") || "";
  if (!cert.includes("BEGIN CERTIFICATE") || !/BEGIN (?:RSA |EC )?PRIVATE KEY/.test(key)) {
    // Sin certificado no se toca la cola.
    return json(req, { ok: false, qa: true, error: "Falta el certificado de pruebas de la AEAT en el servidor." }, 503);
  }
  const tipoCertificado = Deno.env.get("VERIFACTU_QA_TIPO_CERTIFICADO") === "sello" ? "sello" : "certificado";

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const enviar = crearEnvio(cert, key, tipoCertificado);
  const ciclos: unknown[] = [];
  try {
    for (let i = 0; i < MAX_CICLOS; i++) {
      const ciclo = await procesarCiclo({
        reclamar: async () => {
          const { data, error } = await admin.rpc("abc_verifactu_qa_reclamar_lote", {
            p_empresa_id: empresaId,
            p_entidad_fiscal_id: entidadFiscalId,
            p_limite: 1000,
          });
          if (error) throw new Error("No se pudo reclamar la cola VERI*FACTU.");
          return data;
        },
        enviar,
        registrar: async (envioId: string, resultado: unknown) => {
          const { data, error } = await admin.rpc("abc_verifactu_qa_registrar_resultado", {
            p_envio_id: envioId,
            p_resultado: resultado,
          });
          if (error) throw new Error("No se pudo anotar el resultado del envío.");
          return data;
        },
      });
      ciclos.push(ciclo);
      // Tras un envío la AEAT impone un tiempo de espera: el siguiente ciclo lo comprobará la base de datos.
      if (!(ciclo as { enviado?: boolean }).enviado) break;
    }
    return json(req, { ok: true, qa: true, modo, entorno: "PRUEBAS", ciclos });
  } catch (error) {
    return json(req, { ok: false, qa: true, error: mensaje(error) || "No se pudo procesar la cola VERI*FACTU.", ciclos }, 500);
  }
});

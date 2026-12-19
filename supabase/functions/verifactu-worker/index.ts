// D6 · VERI*FACTU propio · paso 6d: trabajador de envío a la AEAT de PRODUCCIÓN.
//
// Separado del de pruebas (verifactu-worker-qa). Barreras, en este orden:
// - Solo funciona en el proyecto de producción de Supabase.
// - Lo llama el administrador de la plataforma con su sesión (modo MANUAL). La base de datos
//   (abc_verifactu_prod_autorizar_envio) comprueba que el interruptor general está encendido, que el
//   negocio está activado (con su NIF confirmado a mano) y que hay declaración responsable de
//   producción vigente.
// - Paso 6d-3: también lo avisa la propia base de datos tras cada venta y en el barrido de cada minuto
//   (modo AUTOMATICO, con pg_net). Lleva un token que solo conoce Vault; la base de datos
//   (abc_verifactu_prod_validar_auto) lo comprueba y repite las mismas barreras.
// - Opción A (decisión del propietario, 19/12): cada negocio envía con su propio certificado. Los
//   guarda el propietario como secretos del servidor VERIFACTU_PROD_CERT_PEM_<REF> y
//   VERIFACTU_PROD_KEY_PEM_<REF>; la base de datos solo conoce <REF>. Sin certificado no se toca la cola.
// - El lote (abc_verifactu_prod_reclamar_lote) vuelve a comprobarlo todo y trae la identidad del
//   productor de la declaración de producción. El núcleo se niega a enviar sin ella.
// - Los endpoints salen del catálogo cerrado de transporte.mjs.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { procesarCiclo } from "../_shared/verifactu/trabajador.mjs";
import { cabecerasPeticion, endpointVerifactu } from "../_shared/verifactu/transporte.mjs";

const PROD_PROJECT_REF = "flqercbgpgmmfaakrwkc";
const SITE_HOST = "chic-entremet-9107cf.netlify.app";
const TIEMPO_MAXIMO_MS = 30_000;
const MAX_CICLOS = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[A-Z0-9_]{1,40}$/;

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

/** Transporte con el certificado del negocio. Nunca lanza: devuelve lo que pasó. */
function crearEnvio(cert: string, key: string, tipoCertificado: "certificado" | "sello") {
  const endpoint = endpointVerifactu("PRODUCCION", tipoCertificado, { permitirProduccion: true });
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
  if (req.method !== "POST") return json(req, { ok: false, error: "Método no permitido." }, 405);
  if (!origenPermitido(origen)) return json(req, { ok: false, error: "Origen no permitido." }, 403);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json(req, { ok: false, error: "Configuración del servidor incompleta." }, 500);
  }
  // Barrera de entorno: este trabajador solo existe en producción.
  if (new URL(supabaseUrl).hostname !== `${PROD_PROJECT_REF}.supabase.co`) {
    return json(req, { ok: false, error: "Este trabajador solo funciona en producción." }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const modo = texto(body?.modo, 40).toUpperCase();
  if (modo !== "MANUAL" && modo !== "AUTOMATICO") {
    return json(req, { ok: false, error: "Se necesitan empresaId, entidadFiscalId y modo MANUAL o AUTOMATICO." }, 400);
  }
  const empresaId = texto(body?.empresaId, 160);
  const obligado = texto(body?.entidadFiscalId, 64);
  if (!empresaId || !UUID.test(obligado)) {
    return json(req, { ok: false, error: "Se necesitan empresaId, entidadFiscalId y modo MANUAL o AUTOMATICO." }, 400);
  }

  let permiso: { ok?: boolean; motivo?: string; entidad_fiscal_id?: string; certificado_ref?: string } | null = null;
  if (modo === "MANUAL") {
    // Sesión del administrador de la plataforma y barreras de la base de datos.
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json(req, { ok: false, error: "Sesión no válida." }, 401);
    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: sesion, error: sesionError } = await caller.auth.getUser();
    if (sesionError || !sesion?.user) return json(req, { ok: false, error: "No se pudo verificar la sesión." }, 401);
    const { data, error: permisoError } = await caller.rpc("abc_verifactu_prod_autorizar_envio", {
      p_empresa_id: empresaId,
      p_entidad_fiscal_id: obligado,
    });
    if (permisoError) return json(req, { ok: false, error: "No se pudo comprobar el permiso." }, 500);
    permiso = data;
  } else {
    // Aviso de la propia base de datos: token de Vault y las mismas barreras (abc_verifactu_prod_validar_auto).
    const token = texto(req.headers.get("x-verifactu-auto"), 200);
    if (!token) return json(req, { ok: false, error: "Aviso automático incompleto." }, 400);
    const verificador = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error: avisoError } = await verificador.rpc("abc_verifactu_prod_validar_auto", {
      p_token: token,
      p_empresa_id: empresaId,
      p_entidad_fiscal_id: obligado,
    });
    if (avisoError) return json(req, { ok: false, error: "No se pudo comprobar el aviso." }, 500);
    permiso = data;
  }
  if (!permiso?.ok || !permiso?.entidad_fiscal_id) {
    return json(req, { ok: false, motivo: permiso?.motivo || "SIN_PERMISO" }, 403);
  }
  const entidadFiscalId = String(permiso.entidad_fiscal_id);
  const ref = String(permiso.certificado_ref || "");
  if (!REF.test(ref)) return json(req, { ok: false, motivo: "CERTIFICADO_REF_INVALIDA" }, 500);

  // Certificado del negocio: sin él no se toca la cola.
  const cert = Deno.env.get(`VERIFACTU_PROD_CERT_PEM_${ref}`) || "";
  const key = Deno.env.get(`VERIFACTU_PROD_KEY_PEM_${ref}`) || "";
  if (!cert.includes("BEGIN CERTIFICATE") || !/BEGIN (?:RSA |EC )?PRIVATE KEY/.test(key)) {
    return json(req, { ok: false, motivo: "SIN_CERTIFICADO", certificado_ref: ref }, 503);
  }
  const tipoCertificado = Deno.env.get(`VERIFACTU_PROD_TIPO_CERTIFICADO_${ref}`) === "sello" ? "sello" : "certificado";

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const enviar = crearEnvio(cert, key, tipoCertificado);
  const ciclos: unknown[] = [];
  try {
    for (let i = 0; i < MAX_CICLOS; i++) {
      const ciclo = await procesarCiclo({
        reclamar: async () => {
          const { data, error } = await admin.rpc("abc_verifactu_prod_reclamar_lote", {
            p_empresa_id: empresaId,
            p_entidad_fiscal_id: entidadFiscalId,
            p_limite: 1000,
          });
          if (error) throw new Error("No se pudo reclamar la cola VERI*FACTU.");
          // El lote tiene que ser de producción y del mismo certificado que se ha cargado.
          if (data?.ok && (data.entorno !== "PRODUCCION" || data.certificado_ref !== ref)) {
            throw new Error("El lote no corresponde al certificado comprobado.");
          }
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
        permitirProduccion: true,
      });
      ciclos.push(ciclo);
      // Tras un envío la AEAT impone un tiempo de espera: el siguiente ciclo lo comprobará la base de datos.
      if (!(ciclo as { enviado?: boolean }).enviado) break;
    }
    return json(req, { ok: true, modo, entorno: "PRODUCCION", ciclos });
  } catch (error) {
    return json(req, { ok: false, error: mensaje(error) || "No se pudo procesar la cola VERI*FACTU.", ciclos }, 500);
  }
});

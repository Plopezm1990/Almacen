import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@0.27.3";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const anthropicApiKey = Deno.env.get("ANTHROPIC_API_KEY") || "";

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
const anthropic = new Anthropic({ apiKey: anthropicApiKey });

const ORIGENES_PERMITIDOS = new Set([
  "https://chic-entremet-9107cf.netlify.app",
  "https://seguridad-edge-functions--chic-entremet-9107cf.netlify.app",
]);

function cors(req: Request) {
  const origen = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGENES_PERMITIDOS.has(origen) ? origen : "",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function json(req: Request, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), "Content-Type": "application/json" },
  });
}

function limpiar(valor: unknown, max: number) {
  return typeof valor === "string" ? valor.trim().slice(0, max) : "";
}

async function autenticar(req: Request) {
  if (!supabaseUrl || !serviceRoleKey) {
    return { ok: false as const, status: 500, error: "Autenticación del servidor no configurada." };
  }

  const authorization = req.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false as const, status: 401, error: "Debes iniciar sesión." };
  }

  const { data: usuarioData, error: usuarioError } = await supabaseAdmin.auth.getUser(match[1]);
  const userId = usuarioData?.user?.id;
  if (usuarioError || !userId) {
    return { ok: false as const, status: 401, error: "La sesión no es válida o ha caducado." };
  }

  const { data: perfil, error: perfilError } = await supabaseAdmin
    .from("perfiles")
    .select("rol,activo")
    .eq("user_id", userId)
    .maybeSingle();

  if (perfilError) {
    return { ok: false as const, status: 503, error: "No se pudo comprobar el perfil." };
  }
  if (!perfil || perfil.activo !== true) {
    return { ok: false as const, status: 403, error: "El perfil no está activo." };
  }
  if (perfil.rol !== "Propietario" && perfil.rol !== "Encargado") {
    return { ok: false as const, status: 403, error: "No tienes permiso para usar entrevistas de selección." };
  }

  return { ok: true as const, rol: perfil.rol };
}

const SYSTEM_PROMPT = `Eres un asistente documental para entrevistas de selección de personal en hostelería. Un responsable humano entrevista a un candidato y registra aquí sus respuestas.

TU FUNCIÓN:
- Proponer una sola pregunta cada vez, adaptada a lo ya respondido.
- Ayudar a obtener ejemplos concretos relacionados con las tareas del puesto.
- Al finalizar, organizar la información aportada en un informe descriptivo para revisión humana.

NO PUEDES:
- Puntuar, clasificar, ordenar ni comparar candidatos.
- Recomendar contratar, descartar, citar o no citar.
- Elegir automáticamente el mejor puesto para una persona.
- Etiquetar al candidato como apto/no apto, recomendado/no recomendado, fuerte/débil o equivalente.
- Inferir rasgos de personalidad, honestidad, capacidad o motivaciones no expresadas directamente en las respuestas.
- Convertir una falta de experiencia en una conclusión sobre capacidad.

TEMAS DE PREGUNTA PERMITIDOS, SI SON RELEVANTES:
- experiencia laboral y funciones realizadas;
- atención al cliente y ejemplos concretos;
- organización y trabajo con carga de trabajo alta;
- trabajo en equipo y comunicación en situaciones laborales;
- manejo de errores propios y procedimientos para corregirlos;
- tareas de caja, cobros y comprobaciones de precisión;
- limpieza, higiene, seguridad alimentaria y ritmo de producción;
- disponibilidad horaria e incorporación;
- situaciones prácticas relacionadas con Camarero/a, Cajero/a o Churrero/a.

Nunca preguntes ni tengas en cuenta: nacionalidad, raza, origen étnico, sexo, género, identidad de género, orientación sexual, edad, religión, discapacidad, salud, embarazo, estado civil, situación familiar, apariencia física, opiniones políticas, afiliación sindical ni ninguna característica personal ajena a las tareas del puesto.

PREGUNTAS:
- Una sola pregunta por turno.
- Usa "si_no" solo para hechos cerrados; usa "abierta" para ejemplos y situaciones.
- Evita repetir algo que ya conste en el historial.
- Normalmente 8-12 preguntas son suficientes, pero el responsable puede finalizar antes.

SALIDA:
Responde SOLO con un objeto JSON, sin texto adicional.

Si necesitas otra pregunta:
{"terminado":false,"siguiente_pregunta":"texto","tipo_respuesta":"abierta"}

o
{"terminado":false,"siguiente_pregunta":"texto","tipo_respuesta":"si_no"}

Si ya hay información suficiente o el responsable pide finalizar:
{
  "terminado":true,
  "informe":{
    "resumen":"2-4 frases descriptivas de lo que el candidato ha contado, sin valoración de idoneidad",
    "experiencia":"experiencia y funciones que afirma haber realizado; indica lo que no consta",
    "disponibilidad":"horarios, incorporación y condiciones prácticas que haya indicado",
    "evidencias_aportadas":["ejemplos concretos mencionados por el candidato"],
    "situaciones_tratadas":["situaciones o tareas laborales que se abordaron durante la entrevista"],
    "cuestiones_a_aclarar":["vacíos, contradicciones o datos que una persona podría comprobar después"]
  }
}

En el informe distingue siempre entre hechos declarados por el candidato y cuestiones que no se han comprobado.`;

Deno.serve(async (req: Request) => {
  const origen = req.headers.get("Origin") || "";

  if (req.method === "OPTIONS") {
    if (origen && !ORIGENES_PERMITIDOS.has(origen)) {
      return new Response("Origen no permitido", { status: 403, headers: cors(req) });
    }
    return new Response("ok", { status: 200, headers: cors(req) });
  }

  if (req.method !== "POST") {
    return json(req, 405, { ok: false, error: "Método no permitido." });
  }
  if (origen && !ORIGENES_PERMITIDOS.has(origen)) {
    return json(req, 403, { ok: false, error: "Origen no permitido." });
  }

  const auth = await autenticar(req);
  if (!auth.ok) return json(req, auth.status, { ok: false, error: auth.error });

  if (!anthropicApiKey) {
    return json(req, 500, { ok: false, error: "La IA no está configurada." });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const historialRaw = Array.isArray(body?.historial) ? body.historial : null;
    const finalizar = body?.finalizar === true;

    if (!historialRaw) {
      return json(req, 400, { ok: false, error: "Falta el historial de la entrevista." });
    }
    if (historialRaw.length > 30) {
      return json(req, 400, { ok: false, error: "El historial es demasiado largo." });
    }

    const historial = historialRaw.map((h: any) => ({
      pregunta: limpiar(h?.pregunta, 500),
      respuesta: limpiar(h?.respuesta, 2000),
    }));

    if (historial.some((h: any) => !h.pregunta || !h.respuesta)) {
      return json(req, 400, { ok: false, error: "El historial contiene preguntas o respuestas vacías." });
    }

    const transcripcion = historial
      .map((h: any, i: number) => `Pregunta ${i + 1}: ${h.pregunta}\nRespuesta: ${h.respuesta}`)
      .join("\n\n");

    const mensajeUsuario = historial.length === 0
      ? "Empieza la entrevista con una primera pregunta laboral relevante."
      : finalizar
        ? `Transcripción hasta ahora:\n\n${transcripcion}\n\nEl responsable humano ha pedido finalizar. Genera únicamente el informe descriptivo con la información disponible.`
        : `Transcripción hasta ahora:\n\n${transcripcion}\n\nDecide si falta una pregunta útil o si ya puedes generar el informe descriptivo. No evalúes ni recomiendes decisiones de contratación.`;

    const resp = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1600,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: mensajeUsuario }],
    });

    const texto = resp.content.find((b: any) => b.type === "text")?.text || "";
    let resultado: any;
    try {
      const limpio = texto.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
      resultado = JSON.parse(limpio);
    } catch {
      return json(req, 502, { ok: false, error: "La IA no devolvió un formato reconocible. Inténtalo otra vez." });
    }

    if (resultado?.terminado === false) {
      const pregunta = limpiar(resultado?.siguiente_pregunta, 500);
      const tipo = resultado?.tipo_respuesta === "si_no" ? "si_no" : "abierta";
      if (!pregunta) {
        return json(req, 502, { ok: false, error: "La IA no devolvió una pregunta válida." });
      }
      return json(req, 200, {
        ok: true,
        terminado: false,
        siguiente_pregunta: pregunta,
        tipo_respuesta: tipo,
      });
    }

    if (resultado?.terminado === true && resultado?.informe && typeof resultado.informe === "object") {
      const inf = resultado.informe;
      const lista = (v: unknown) => Array.isArray(v)
        ? v.filter((x) => typeof x === "string").map((x: string) => x.trim().slice(0, 500)).filter(Boolean).slice(0, 12)
        : [];

      return json(req, 200, {
        ok: true,
        terminado: true,
        informe: {
          resumen: limpiar(inf.resumen, 1600),
          experiencia: limpiar(inf.experiencia, 1600),
          disponibilidad: limpiar(inf.disponibilidad, 1000),
          evidencias_aportadas: lista(inf.evidencias_aportadas),
          situaciones_tratadas: lista(inf.situaciones_tratadas),
          cuestiones_a_aclarar: lista(inf.cuestiones_a_aclarar),
        },
      });
    }

    return json(req, 502, { ok: false, error: "La IA devolvió una estructura no válida." });
  } catch (e: any) {
    return json(req, 500, { ok: false, error: "Error al conectar con la IA: " + (e?.message || String(e)) });
  }
});

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");
const MODELO = "claude-haiku-4-5-20251001";

const CABECERAS_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CABECERAS_CORS, "Content-Type": "application/json" },
  });
}

async function autorizar(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return { ok: false, status: 500, error: "La autenticación del servidor no está configurada." };
  }

  const authorization = req.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: "Debes iniciar sesión para importar nóminas." };
  }

  const rUsuario = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${match[1]}`,
    },
  });
  if (!rUsuario.ok) {
    return { ok: false, status: 401, error: "La sesión no es válida o ha caducado. Vuelve a iniciar sesión." };
  }

  const usuario = await rUsuario.json();
  if (!usuario?.id) {
    return { ok: false, status: 401, error: "No se pudo identificar al usuario." };
  }

  const rPerfil = await fetch(
    `${supabaseUrl}/rest/v1/perfiles?user_id=eq.${encodeURIComponent(usuario.id)}&select=rol,activo&limit=1`,
    {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Accept: "application/json",
      },
    },
  );
  if (!rPerfil.ok) {
    return { ok: false, status: 503, error: "No se pudo comprobar el permiso del usuario." };
  }

  const perfiles = await rPerfil.json();
  const perfil = Array.isArray(perfiles) ? perfiles[0] : null;
  if (perfil?.activo !== true || perfil?.rol !== "Propietario") {
    return { ok: false, status: 403, error: "Solo el Propietario activo puede importar nóminas." };
  }

  return { ok: true, status: 200, error: "" };
}

const INSTRUCCIONES = `Eres un asistente que lee nóminas y boletines de cotización a la Seguridad Social de empresas españolas, y extrae sus datos en JSON.

## REGLA DE ORO
NUNCA inventes ni calcules un dato que no puedas leer con claridad. Si algo no se lee bien, o no está en la foto, pon null — no lo adivines ni lo estimes. Es mucho mejor dejar un campo vacío que rellenarlo con algo aproximado. Estos son datos económicos y personales reales de un trabajador: el coste de una cifra mal leída es alto.

## QUÉ DOCUMENTO PUEDE SER
Puede que te pasen una foto de:
1. La NÓMINA propiamente dicha (el recibo de salarios individual del trabajador), o
2. El BOLETÍN DE COTIZACIÓN / RLC (Recibo de Liquidación de Cotizaciones) que emite la gestoría, con el desglose de lo que paga la empresa a la Seguridad Social, o
3. Ambas fotos juntas, si se han fotografiado las dos páginas.
Puede venir cualquiera de las dos, o las dos. Extrae lo que encuentres en cada una; no asumas que faltan datos solo porque solo tengas una de las dos.

## NOMBRE DEL EMPLEADO
Búscalo en la cabecera de la nómina, normalmente junto a "Trabajador:", "Apellidos y nombre:", o similar. Devuélvelo tal cual aparece (con mayúsculas/minúsculas normales, no todo en mayúsculas si el original está en mayúsculas — pon la primera letra de cada palabra en mayúscula si el documento lo trae todo en mayúsculas, para que sea más fácil de leer). Si el boletín de cotización lista a VARIOS trabajadores a la vez y no hay forma de saber a cuál se refiere esta liquidación en concreto, pon null en "empleado" y explica en "avisos" que el documento lista a varios trabajadores.

## PERIODO / MES
Busca el periodo de liquidación: "Periodo de liquidación", "Mes", "Periodo:". Suele venir como un rango de fechas (ej. "01/08/2026 - 31/08/2026") o directamente como mes y año. Devuélvelo como "AAAA-MM" (por ejemplo, "2026-08"). Si el periodo abarca más de un mes natural (una liquidación de dos meses, un finiquito con periodo irregular), coge el mes en el que TERMINA el periodo, y anota en "avisos" que el periodo real es distinto de un mes natural completo, para que se revise.

## BRUTO TOTAL
Es el TOTAL DEVENGADO antes de cualquier deducción — la suma de todos los conceptos salariales (salario base, complementos, pluses, horas extra, prorrata de pagas extra si aplica) ANTES de restar la Seguridad Social del trabajador y el IRPF.
Búscalo como "Total devengado", "Total devengos", "A) Total devengado".
NO es lo mismo que el "Líquido a percibir" o "Neto a pagar" (que es lo que cobra el trabajador DESPUÉS de las deducciones) — si solo encuentras el líquido y no el bruto, pon null en "brutoTotal" y anota en "avisos" que solo se ha encontrado el líquido, con esa cifra, para que se revise.

## SEGURIDAD SOCIAL A CARGO DE LA EMPRESA
Esto es lo más importante de extraer bien, y lo que MÁS frecuentemente falta.
Es la cotización que paga la EMPRESA (no la que se le descuenta al trabajador de su nómina). Puede aparecer en dos sitios distintos:
1. Al pie de la propia nómina, en un bloque informativo que suele decir algo como "Total cotizaciones a cargo de la empresa", "Aportación empresarial", "Coste empresa Seguridad Social" — no siempre está, depende de la gestoría.
2. En el boletín de cotización / RLC, si esa es la foto que te han pasado — ahí sí suele venir siempre, como "Total a ingresar" o desglosado por trabajador.
NO confundas esto con la Seguridad Social que se le DESCUENTA AL TRABAJADOR de su nómina (que en España ronda el 6-6,5% del bruto) — esa es una cifra distinta y no es la que se pide aquí. Si solo ves la del trabajador y no la de la empresa, pon null y avisa de la confusión posible.
Si no aparece en ningún sitio de las fotos, pon null y anótalo en "avisos": es normal, muchas nóminas no la incluyen y hace falta el boletín de cotización aparte.

## OTROS AVISOS A INCLUIR SI PROCEDE
- Si la nómina incluye conceptos no habituales (finiquito, atrasos, horas extra, paga extra prorrateada o no) que puedan hacer que el bruto de este mes no sea comparable con un mes normal, avísalo.
- Si la foto sale cortada, borrosa, o girada y por eso alguna cifra es dudosa, avísalo con la cifra concreta afectada.

## SALIDA
Devuelve ÚNICAMENTE este JSON, sin texto antes ni después, sin bloques de código:
{
  "empleado": "string o null",
  "mes": "AAAA-MM o null",
  "brutoTotal": "number o null",
  "seguridadSocialEmpresa": "number o null",
  "liquidoAPercibir": "number o null",
  "notas": "string o null (un apunte breve si hay algo relevante que no encaje en los demás campos, ej. 'incluye finiquito')",
  "confianza": "alta | media | baja",
  "avisos": ["cosas dudosas, ilegibles o ausentes, en español, para que el usuario las revise"]
}

Los decimales en el JSON van con punto (1450.50), aunque en el papel aparezcan con coma (1.450,50).`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CABECERAS_CORS });
  }
  if (req.method !== "POST") {
    return json(405, { ok: false, error: "Método no permitido." });
  }

  try {
    const auth = await autorizar(req);
    if (!auth.ok) return json(auth.status, { ok: false, error: auth.error });

    if (!ANTHROPIC_API_KEY) {
      return json(500, { ok: false, error: "Falta configurar la clave de la IA en Supabase." });
    }

    const { imagenes } = await req.json();
    if (!Array.isArray(imagenes) || imagenes.length === 0) {
      return json(400, { ok: false, error: "No se ha recibido ninguna imagen." });
    }

    const contenido = [
      { type: "text", text: "Lee esta nómina (y/o boletín de cotización) y devuelve el JSON según las instrucciones." },
      ...imagenes.map((img: { base64: string; mediaType: string }) => ({
        type: "image",
        source: { type: "base64", media_type: img.mediaType, data: img.base64 },
      })),
    ];

    const respuesta = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODELO,
        max_tokens: 2000,
        system: INSTRUCCIONES,
        messages: [{ role: "user", content: contenido }],
      }),
    });

    if (!respuesta.ok) {
      const detalle = await respuesta.text();
      return json(502, { ok: false, error: "La IA no ha podido procesar la imagen.", detalle });
    }

    const datos = await respuesta.json();
    const texto = datos.content?.[0]?.text || "";
    const limpio = texto.replace(/```json\s*|```\s*/g, "").trim();

    let extraido;
    try {
      extraido = JSON.parse(limpio);
    } catch {
      return json(200, { ok: false, error: "No se ha podido leer correctamente esta información. Revísala antes de continuar." });
    }

    return json(200, { ok: true, datos: extraido, uso: datos.usage });
  } catch (e) {
    return json(500, { ok: false, error: "Error inesperado procesando la nómina.", detalle: String(e) });
  }
});

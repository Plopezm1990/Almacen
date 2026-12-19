// D6 · paso 6d: contrato estático de la función de servidor verifactu-worker (producción).
//   node --test tests/fiscal/verifactu-worker-produccion-static-contract.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const leer = (ruta) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const fuente = leer("supabase/functions/verifactu-worker/index.ts");
const qa = leer("supabase/functions/verifactu-worker-qa/index.ts");
const posicion = (patron) => {
  const i = fuente.search(patron);
  assert.notEqual(i, -1, `no aparece ${patron}`);
  return i;
};

test("solo en el proyecto de producción y separado del de pruebas", () => {
  assert.match(fuente, /const PROD_PROJECT_REF = "flqercbgpgmmfaakrwkc";/);
  assert.match(fuente, /hostname !== `\$\{PROD_PROJECT_REF\}\.supabase\.co`/);
  assert.doesNotMatch(fuente, /qjqorixtkilwsndqayyx|QA_PROJECT_REF|VERIFACTU_QA_CERT_PEM|abc_verifactu_qa_reclamar_lote|abc_verifactu_qa_autorizar_envio/);
  assert.match(fuente, /endpointVerifactu\("PRODUCCION", tipoCertificado, \{ permitirProduccion: true \}\)/);
  assert.doesNotMatch(fuente, /https:\/\/(www\d*\.agenciatributaria|prewww)/, "los endpoints salen del catálogo de transporte.mjs");
  // El de pruebas sigue sin saber nada de producción.
  assert.doesNotMatch(qa, /PRODUCCION|permitirProduccion|flqercbgpgmmfaakrwkc/);
});

test("orden de las barreras: entorno, modo, (sesión y permiso del administrador | token de Vault), certificado y después la cola", () => {
  const entorno = posicion(/hostname !== `\$\{PROD_PROJECT_REF\}/);
  const modo = posicion(/if \(modo !== "MANUAL" && modo !== "AUTOMATICO"\)/);
  const sesion = posicion(/caller\.auth\.getUser\(\)/);
  const permiso = posicion(/caller\.rpc\("abc_verifactu_prod_autorizar_envio"/);
  const token = posicion(/req\.headers\.get\("x-verifactu-auto"\)/);
  const aviso = posicion(/verificador\.rpc\("abc_verifactu_prod_validar_auto"/);
  const certificado = posicion(/Deno\.env\.get\(`VERIFACTU_PROD_CERT_PEM_\$\{ref\}`\)/);
  const admin = posicion(/const admin = createClient\(supabaseUrl, serviceKey/);
  const cola = posicion(/admin\.rpc\("abc_verifactu_prod_reclamar_lote"/);
  assert.ok(entorno < modo && modo < sesion && sesion < permiso && permiso < token && token < aviso && aviso < certificado && certificado < admin && admin < cola);
  // Paso 6d-3: el modo automático lo valida la base de datos (token de Vault y las mismas barreras); nada de exportar aquí.
  assert.match(fuente, /if \(modo === "MANUAL"\) \{/);
  assert.match(fuente, /if \(!token\) return json\(req, \{ ok: false, error: "Aviso automático incompleto\." \}, 400\);/);
  assert.doesNotMatch(fuente, /EXPORTAR/);
  // Un aviso rechazado no sigue: mismo corte que el permiso manual.
  assert.match(fuente, /if \(!permiso\?\.ok \|\| !permiso\?\.entidad_fiscal_id\) \{\n\s+return json\(req, \{ ok: false, motivo: permiso\?\.motivo \|\| "SIN_PERMISO" \}, 403\);/);
});

test("el obligado y el certificado los decide la base de datos", () => {
  assert.match(fuente, /const entidadFiscalId = String\(permiso\.entidad_fiscal_id\);/);
  assert.match(fuente, /const ref = String\(permiso\.certificado_ref \|\| ""\);/);
  assert.match(fuente, /if \(!REF\.test\(ref\)\)/);
  // El lote tiene que ser de producción y del certificado ya comprobado.
  assert.match(fuente, /data\.entorno !== "PRODUCCION" \|\| data\.certificado_ref !== ref/);
  // Sin certificado no se toca la cola.
  assert.ok(posicion(/motivo: "SIN_CERTIFICADO"/) < posicion(/admin\.rpc\("abc_verifactu_prod_reclamar_lote"/));
  assert.match(fuente, /permitirProduccion: true,\n\s+\}\);/);
});

test("el certificado no sale de la función", () => {
  assert.match(fuente, /Deno\.createHttpClient\(\{ cert, key \}\)/);
  assert.doesNotMatch(fuente, /console\.(log|error|warn|info)/);
  for (const m of fuente.matchAll(/json\(req, \{([^}]*)\}/g)) {
    assert.doesNotMatch(m[1], /\b(cert|key|serviceKey)\b/, "una respuesta no puede llevar el certificado ni claves");
  }
  assert.doesNotMatch(fuente, /sb_secret_|eyJ[a-zA-Z0-9_-]{20,}|BEGIN CERTIFICATE-----[A-Za-z0-9+/]/);
});

test("transporte: tiempo máximo y clasificación prudente de fallos", () => {
  assert.match(fuente, /AbortSignal\.timeout\(TIEMPO_MAXIMO_MS\)/);
  assert.match(fuente, /errorRed: "TIEMPO_AGOTADO", enviado: true/);
  assert.match(fuente, /errorRed: "RED", enviado: undefined/);
  assert.match(fuente, /cliente\?\.close\(\)/);
});

test("manifiesto de seguridad de funciones", () => {
  const manifiesto = JSON.parse(leer("supabase/functions/edge-security-manifest.json"));
  const entrada = manifiesto.functions.find((f) => f.slug === "verifactu-worker");
  assert.ok(entrada);
  assert.equal(entrada.verify_jwt, true);
  assert.equal(entrada.service_role, true);
  assert.equal(entrada.exposure, "platform-admin-or-internal-secret");
});

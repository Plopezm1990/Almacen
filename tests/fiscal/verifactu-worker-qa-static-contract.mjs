// D6 · fase 3: contrato estático de la función de servidor verifactu-worker-qa.
//   node --test tests/fiscal/verifactu-worker-qa-static-contract.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const leer = (ruta) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const fuente = leer("supabase/functions/verifactu-worker-qa/index.ts");
const posicion = (patron) => {
  const i = fuente.search(patron);
  assert.notEqual(i, -1, `no aparece ${patron}`);
  return i;
};

test("las copias de _shared/verifactu son idénticas a fiscal/verifactu", () => {
  for (const modulo of ["huella", "registro-xml", "respuesta", "transporte", "trabajador"]) {
    assert.equal(
      leer(`supabase/functions/_shared/verifactu/${modulo}.mjs`),
      leer(`fiscal/verifactu/${modulo}.mjs`),
      `${modulo}.mjs desincronizado: copia fiscal/verifactu/${modulo}.mjs a supabase/functions/_shared/verifactu/`,
    );
  }
});

test("solo QA y solo el entorno de pruebas de la AEAT", () => {
  assert.match(fuente, /const QA_PROJECT_REF = "qjqorixtkilwsndqayyx";/);
  assert.match(fuente, /hostname !== `\$\{QA_PROJECT_REF\}\.supabase\.co`/);
  assert.match(fuente, /endpointVerifactu\("PRUEBAS", tipoCertificado\)/);
  assert.doesNotMatch(fuente, /PRODUCCION|permitirProduccion|agenciatributaria\.gob\.es|flqercbgpgmmfaakrwkc/);
  assert.doesNotMatch(fuente, /https:\/\/prewww/, "los endpoints salen del catálogo de transporte.mjs, no se escriben aquí");
});

test("orden de las barreras: sesión, permiso, certificado y después la cola", () => {
  const sesion = posicion(/caller\.auth\.getUser\(\)/);
  const permiso = posicion(/caller\.rpc\("abc_verifactu_qa_autorizar_envio"/);
  const certificado = posicion(/Deno\.env\.get\("VERIFACTU_QA_CERT_PEM"\)/);
  const admin = posicion(/createClient\(supabaseUrl, serviceKey/);
  const cola = posicion(/admin\.rpc\("abc_verifactu_qa_reclamar_lote"/);
  assert.ok(sesion < permiso && permiso < certificado && certificado < admin && admin < cola);
  assert.match(fuente, /modo !== "AEAT_PRUEBAS"/);
});

test("el obligado lo decide el servidor, no el cuerpo de la petición", () => {
  assert.match(fuente, /const entidadFiscalId = String\(permiso\.entidad_fiscal_id\);/);
  assert.doesNotMatch(fuente, /body\?\.entidad/i);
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
  const entrada = manifiesto.functions.find((f) => f.slug === "verifactu-worker-qa");
  assert.ok(entrada);
  assert.equal(entrada.verify_jwt, true);
  assert.equal(entrada.service_role, true);
  assert.equal(entrada.exposure, "qa-authenticated-only");
});

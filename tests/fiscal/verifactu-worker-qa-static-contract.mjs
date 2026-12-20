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
  const aviso = posicion(/verificador\.rpc\("abc_verifactu_qa_validar_auto"/);
  const admin = posicion(/const admin = createClient\(supabaseUrl, serviceKey/);
  const cola = posicion(/admin\.rpc\("abc_verifactu_qa_reclamar_lote"/);
  assert.ok(sesion < permiso && permiso < aviso && aviso < certificado && certificado < admin && admin < cola);
  // Solo dos modos; cualquier otro se rechaza antes de tocar nada.
  assert.match(fuente, /if \(modo === "AEAT_PRUEBAS"\) \{/);
  assert.match(fuente, /\} else if \(modo === "AUTOMATICO"\) \{/);
  assert.match(fuente, /\} else \{\n    return json\(req, \{ ok: false[^\n]*\}, 400\);\n  \}/);
});

test("el obligado lo decide el servidor, no el cuerpo de la petición", () => {
  assert.match(fuente, /entidadFiscalId = String\(permiso\.entidad_fiscal_id\);/);
  assert.match(fuente, /entidadFiscalId = String\(aviso\.entidad_fiscal_id\);/);
  // En el aviso automático el obligado del cuerpo solo se usa para que la base de datos lo compruebe.
  const usos = [...fuente.matchAll(/obligadoAviso/g)].length;
  assert.equal(usos, 3, "obligadoAviso: leerlo, validar su formato y pasarlo a abc_verifactu_qa_validar_auto");
  assert.equal([...fuente.matchAll(/body\?\.entidad/gi)].length, 1);
});

test("fase 4: el aviso automático exige el token de Vault y no usa la sesión de nadie", () => {
  const inicio = posicion(/\} else if \(modo === "AUTOMATICO"\) \{/);
  const fin = fuente.indexOf("} else {", inicio);
  const rama = fuente.slice(inicio, fin);
  assert.match(rama, /req\.headers\.get\("x-verifactu-auto"\)/);
  assert.match(rama, /if \(!token \|\| !empresaId \|\| !UUID\.test\(obligadoAviso\)\)/);
  assert.match(rama, /if \(avisoError \|\| !aviso\?\.ok \|\| !aviso\?\.entidad_fiscal_id\)/);
  assert.doesNotMatch(rama, /reclamar|registrar_resultado|VERIFACTU_QA_CERT_PEM/);
  assert.doesNotMatch(fuente, /json\(req, \{[^}]*token/);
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

test("fase 5b: exportar usa la sesión y el permiso de quien lo pide, no envía nada ni usa el certificado", () => {
  const inicio = posicion(/if \(modo === "EXPORTAR"\) \{/);
  const fin = fuente.indexOf('} else if (modo === "AEAT_PRUEBAS")', inicio);
  assert.ok(fin > inicio, "la rama EXPORTAR va antes que la del envío");
  const rama = fuente.slice(inicio, fin);
  assert.match(rama, /startsWith\("Bearer "\)/);
  assert.match(rama, /caller\.auth\.getUser\(\)/);
  assert.match(rama, /caller\.rpc\("abc_verifactu_qa_exportar"/);
  assert.match(rama, /prepararExportacion\(datos\)/);
  assert.doesNotMatch(rama, /serviceKey|admin\.|reclamar|registrar_resultado|VERIFACTU_QA_CERT_PEM|crearEnvio|procesarCiclo/);
  // La rama termina antes de leer el certificado.
  assert.ok(fin < posicion(/Deno\.env\.get\("VERIFACTU_QA_CERT_PEM"\)/));
});

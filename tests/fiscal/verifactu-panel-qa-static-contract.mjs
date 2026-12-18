// D6 · fase 3c: contrato estático del panel «VERI*FACTU · entorno de pruebas de la AEAT» (fuente.js).
//   node --test tests/fiscal/verifactu-panel-qa-static-contract.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const fuente = readFileSync(new URL("../../fuente.js", import.meta.url), "utf8");
const inicio = fuente.indexOf("function VerifactuPanelQa(");
const fin = fuente.indexOf("var FISCAL_CONFIG_INICIAL =", inicio);
const panel = inicio >= 0 && fin > inicio ? fuente.slice(inicio, fin) : "";

test("el panel existe y va fuera del panel fiscal en borrador (antes de FISCAL_CONFIG_INICIAL)", () => {
  assert.ok(panel.length > 0, "no aparece function VerifactuPanelQa antes de var FISCAL_CONFIG_INICIAL");
});

test("solo se muestra en la vista previa de QA, con nube y con empresa y local", () => {
  assert.match(fuente, /modoFiscalQa && !modoFiscalLocal && empresaId && localId \? h\(VerifactuPanelQa, \{ empresaId, localId \}\) : null/);
  const linea = fuente.match(/const modoFiscalQa = [^\n]+/)?.[0] || "";
  assert.match(linea, /window\.__modoPruebasQA === true/);
  assert.match(linea, /chic-entremet-9107cf\\\.netlify\\\.app/);
});

test("lee con la función de solo lectura y envía solo al trabajador de pruebas", () => {
  assert.match(panel, /configRpc\("abc_verifactu_qa_estado_local", \{ p_empresa_id: empresaId, p_local_id: localId, p_limite: 20 \}\)/);
  const invocaciones = [...panel.matchAll(/functions\.invoke\("([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(invocaciones, ["verifactu-worker-qa"]);
  assert.match(panel, /modo: "AEAT_PRUEBAS"/);
  assert.doesNotMatch(panel, /\.rpc\("abc_verifactu_qa_(reclamar_lote|registrar_resultado|reanudar|reintentar_rechazados)"/);
});

test("la pantalla nunca toca el certificado ni producción", () => {
  assert.doesNotMatch(panel, /VERIFACTU_QA_(CERT|KEY)_PEM|PRIVATE KEY|BEGIN CERTIFICATE|\.pfx|\.p12/i);
  assert.doesNotMatch(panel, /PRODUCCION|flqercbgpgmmfaakrwkc|agenciatributaria\.gob\.es|prewww/);
  assert.match(panel, /Sin validez fiscal/);
});

test("el NIF del obligado se muestra enmascarado", () => {
  assert.match(panel, /NIF ···\$\{datos\.emisor\.nif_final\}/);
  assert.doesNotMatch(panel, /identificador_fiscal/);
});

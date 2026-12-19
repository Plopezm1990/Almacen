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
  // Fase 5b: dos llamadas, enviar (AEAT_PRUEBAS) y exportar (EXPORTAR), siempre al trabajador de pruebas.
  assert.deepEqual(invocaciones, ["verifactu-worker-qa", "verifactu-worker-qa"]);
  assert.match(panel, /modo: "AEAT_PRUEBAS"/);
  assert.doesNotMatch(panel, /\.rpc\("abc_verifactu_qa_(reclamar_lote|registrar_resultado|reanudar|reintentar_rechazados)"/);
});

test("la pantalla nunca toca el certificado ni producción", () => {
  assert.doesNotMatch(panel, /VERIFACTU_QA_(CERT|KEY)_PEM|PRIVATE KEY|BEGIN CERTIFICATE|\.pfx|\.p12/i);
  // Paso 6d-3: el panel solo puede nombrar el motivo ENTIDAD_EN_PRODUCCION para explicarlo; nunca pide producción.
  assert.doesNotMatch(panel.replace(/"ENTIDAD_EN_PRODUCCION"|"SOLO_PRODUCCION"/g, ""), /PRODUCCION|flqercbgpgmmfaakrwkc|agenciatributaria\.gob\.es|prewww/);
  assert.match(panel, /Sin validez fiscal/);
});

test("el NIF del obligado se muestra enmascarado", () => {
  assert.match(panel, /NIF ···\$\{datos\.emisor\.nif_final\}/);
  assert.doesNotMatch(panel, /identificador_fiscal/);
});

test("fase 4: el interruptor del envío automático usa solo sus dos funciones y nunca el token", () => {
  const rpcs = [...panel.matchAll(/configRpc\("([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(rpcs, ["abc_verifactu_qa_auto_estado", "abc_verifactu_qa_configurar_auto", "abc_verifactu_qa_estado_local"]);
  assert.match(panel, /configRpc\("abc_verifactu_qa_configurar_auto", \{ p_empresa_id: empresaId, p_local_id: localId, p_activo: activo \}\)/);
  assert.doesNotMatch(panel, /validar_auto|x-verifactu-auto|AUTOMATICO|verifactu_qa_auto_token|verifactu_qa_clave_publica/);
  // Solo se puede activar si el servidor está preparado; el refresco solo corre con algo pendiente.
  assert.match(panel, /\(!autoActivo && auto\.configurado !== true\)/);
  assert.match(panel, /const refrescar = !!datos\?\.ok && autoActivo && \(pendientes > 0 \|\| datos\?\.flujo\?\.envio_en_curso === true\);/);
  assert.match(panel, /return \(\) => clearInterval\(t2\);\n  \}, \[refrescar, empresaId, localId\]\);/);
});

test("fase 5: subsanar y anular usan solo sus dos funciones, con motivo y confirmación", () => {
  const rpcs = [...panel.matchAll(/configRpc\((?:"([^"]+)"|(rpc))/g)].map((m) => m[1] || m[2]);
  assert.deepEqual([...new Set(rpcs)].sort(), ["abc_verifactu_qa_auto_estado", "abc_verifactu_qa_configurar_auto", "abc_verifactu_qa_estado_local", "rpc"].sort());
  assert.match(panel, /const rpc = accion\.tipo === "ANULAR" \? "abc_verifactu_qa_anular" : "abc_verifactu_qa_subsanar";/);
  assert.match(panel, /p_registro_id: accion\.id, p_motivo: motivoAccion/);
  // Las marcas de la AEAT las decide el servidor: la pantalla no las envía.
  assert.doesNotMatch(panel, /p_(rechazo_previo|sin_registro_previo|subsanacion)/);
  // Motivo de 3 a 200 caracteres antes de poder confirmar.
  assert.match(panel, /motivoAccion\.length >= 3 && motivoAccion\.length <= 200/);
  assert.match(panel, /disabled: !motivoAccionValido \|\| guardandoAccion/);
  // Los botones solo aparecen si el servidor dice que se puede.
  assert.match(panel, /op\.puede_subsanar \? h\(Btn/);
  assert.match(panel, /op\.puede_anular \? h\(Btn/);
  // La anulación avisa de que no devuelve dinero y usa el botón de peligro.
  assert.match(panel, /No devuelve el dinero ni cambia el cobro/);
  assert.match(panel, /variant: abierta\.tipo === "ANULAR" \? "danger" : "primary"/);
});

test("fase 5b: aviso de incidencia con cuántos faltan, exportación por el trabajador y aviso en el TPV", () => {
  // Panel: el aviso sale de lo que cuenta el servidor y dice cuántos faltan por remitir (art. 16.4).
  assert.match(panel, /Number\(resumen\.con_incidencia \|\| 0\) > 0 \? h\("div", \{ role: "alert"/);
  assert.match(panel, /Incidencia: faltan \$\{pendientes\} registro/);
  assert.match(panel, /"data-verifactu-incidencia-registro": "S"/);
  // Exportación: solo por el trabajador de pruebas en modo EXPORTAR, parte a parte.
  assert.match(panel, /invoke\("verifactu-worker-qa", \{ body: \{ empresaId, localId, modo: "EXPORTAR", desde: exportDesde, hasta: exportHasta, parte \} \}\)/);
  assert.match(panel, /for \(let parte = 1; parte <= partes; parte\+\+\)/);
  // Los ficheros no llevan el NIF ni el nombre del obligado.
  for (const m of panel.matchAll(/verifactuQaDescargar\(`([^`]+)`/g)) assert.doesNotMatch(m[1], /nif|nombre|emisor/i);
  // TPV: un aviso propio, solo con la función del aviso, que no muestra nada si el servidor no la tiene.
  const i = fuente.indexOf("function AvisoVerifactuTpv(");
  const tpv = fuente.slice(i, fuente.indexOf("function TerminalNavegadorTpv(", i));
  assert.ok(i > 0 && tpv.length > 0);
  assert.deepEqual([...tpv.matchAll(/rpc\("([^"]+)"/g)].map((m) => m[1]), ["abc_verifactu_qa_aviso_incidencia"]);
  assert.match(tpv, /if \(!aviso\?\.incidencia\) return null;/);
  assert.match(tpv, /Faltan \$\{n\} registro/);
  assert.match(tpv, /PGRST202\|Could not find the function/);
  assert.match(fuente, /createElement\(AvisoVerifactuTpv, \{ key: `vf:\$\{configEmpresa\.id\}:\$\{local\.id\}`, empresaId: configEmpresa\.id, localId: local\.id \}\)/);
});

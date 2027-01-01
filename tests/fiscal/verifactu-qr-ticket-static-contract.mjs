// D6 · fase 6a: el ticket muestra el QR tributario del alta VERI*FACTU según la Orden HAC/1177/2024
// (arts. 20 y 21) y la especificación AEAT del QR v0.5.0 (§3): al principio, «QR tributario:» encima,
// «VERI*FACTU» debajo, entre 30 y 40 mm, y con los datos del registro remitido.
//
//   node --test tests/fiscal/verifactu-qr-ticket-static-contract.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const fuente = readFileSync(REPO + "fuente.js", "utf8");
const recuperado = readFileSync(REPO + "source-recovery/fuente-recuperado.js", "utf8");
const desdeC2 = (s) => s.slice(s.indexOf("var C2 = {"));

const componente = (() => {
  const ini = fuente.indexOf("function QrVerifactuTicket(");
  return ini < 0 ? "" : fuente.slice(ini, fuente.indexOf("\nfunction AvisoVerifactuTpv(", ini));
})();

test("el fuente y el fuente recuperado siguen iguales desde C2", () => {
  assert.equal(desdeC2(fuente), desdeC2(recuperado));
});

test("el componente pide los datos al servidor y solo construye la URL y la matriz", () => {
  assert.ok(componente.length > 0, "falta QrVerifactuTicket");
  assert.match(componente, /supabase\.rpc\("abc_verifactu_qa_qr_ticket", \{ p_empresa_id: empresaId, p_local_id: localId, p_venta_fiscal_id: ventaFiscalId \}\)/);
  assert.match(componente, /import\("\.\/fiscal\/qr\/aeat-qr\.mjs"\)/);
  assert.match(componente, /buildVerifactuTicketQr\(\{ entorno: data\.entorno, nif: data\.nif, numserie: data\.numserie, fecha: data\.fecha, importe: data\.importe \}\)/);
  assert.match(componente, /renderQrSvg\(datos\.url, \{ quietZone: 4 \}\)/);
  // ninguna URL de cotejo escrita a mano en la pantalla: las da el módulo según el entorno
  assert.doesNotMatch(componente, /ValidarQR|agenciatributaria|aeat\.es/);
});

test("rótulos de la AEAT: «QR tributario:» encima y la leyenda VERI*FACTU debajo, sin texto entre ellos", () => {
  const i1 = componente.indexOf("qr.textLabel");
  const i2 = componente.indexOf('"data-verifactu-qr-matriz"');
  const i3 = componente.indexOf("qr.modalityLabel");
  assert.ok(i1 > 0 && i1 < i2 && i2 < i3, "orden rótulo → QR → leyenda");
  assert.match(componente, /"text-\[12px\] font-bold" \}, qr\.textLabel/);
  assert.match(componente, /"text-\[12px\] font-bold mt-1", "data-verifactu-qr-leyenda": "1" \}, qr\.modalityLabel/);
});

test("el QR va al principio del ticket, antes del nombre de la empresa", () => {
  const zona = fuente.indexOf('{ className: "rounded-xl p-4 mono zona-impresion"');
  const qr = fuente.indexOf("h3(QrVerifactuTicket, {", zona);
  // AP-4E (AP-82): ya no hay rótulo «EMPRESA»; el nombre de la empresa es la primera línea grande.
  const empresa = fuente.indexOf('{ className: "text-[20px] font-black leading-tight" }, marcaEmpresa)', zona);
  assert.ok(zona > 0 && qr > zona && qr < empresa, "QrVerifactuTicket debe ser lo primero de la zona de impresión");
  assert.match(fuente, /h3\(QrVerifactuTicket, \{ key: `vfqr:\$\{v22\.ventaFiscalId \|\| ""\}`, empresaId: configEmpresa\?\.id \|\| null, localId: local\?\.id \|\| null, ventaFiscalId: v22\.ventaFiscalId \|\| null, onEmisor: setEmisorFiscalTicket \}\)/);
});

test("tamaño de 35 mm (entre 30 y 40) y la vista previa antigua de QA-A1 no se duplica", () => {
  assert.match(fuente, /\[data-verifactu-qr-matriz\] svg \{ width: 35mm !important; height: 35mm !important;/);
  assert.match(fuente, /\.zona-impresion:has\(\[data-verifactu-qr-ticket\]\) \[data-qr-fiscal-preview\] \{ display: none !important; \}/);
});

test("no se imprime mientras el QR se está preparando (espera como mucho 4 s)", () => {
  assert.match(fuente, /zona\?\.querySelector\("\[data-verifactu-qr-cargando\]"\) && Date\.now\(\) < limite/);
  assert.match(fuente, /const limite = Date\.now\(\) \+ 4e3;/);
  assert.match(componente, /"data-verifactu-qr-cargando": "1"/);
});

test("el ticket de Venta rápida y la reimpresión llevan la venta fiscal", () => {
  assert.match(fuente, /ventaFiscalId: documentoFiscalRapida\?\.venta_fiscal_id \|\| null,/);
  assert.match(fuente, /ventaFiscalId: documento\.venta_fiscal_id \|\| ticket\.ventaFiscalId \|\| null,/);
});

test("si la función no existe o falla, el ticket sigue sin QR VERI*FACTU (no rompe la venta)", () => {
  assert.match(componente, /if \(error \|\| !data\?\.ok\) return;/);
  assert.match(componente, /\} catch \(_\) \{/);
  assert.match(componente, /if \(!qr\) return null;/);
});

test("6d-8: la cabecera del ticket imprime la razón social y el NIF del registro, los mismos del QR", () => {
  assert.match(componente, /function QrVerifactuTicket\(\{ empresaId, localId, ventaFiscalId, onEmisor \}\)/);
  assert.match(componente, /onEmisor\(\{ ventaFiscalId, nif: String\(data\.nif\), nombre: String\(data\.nombre \|\| ""\) \}\)/);
  assert.match(fuente, /const emisorRegistro = emisorFiscalTicket && v22\.ventaFiscalId && emisorFiscalTicket\.ventaFiscalId === v22\.ventaFiscalId \? emisorFiscalTicket : null;/);
  assert.match(fuente, /const razonSocialTicket = emisorRegistro\?\.nombre \|\| razonSocialEmpresa;/);
  assert.match(fuente, /const nifEmpresa = emisorRegistro \? emisorRegistro\.nif : estadoNifEmpresa === "sin_verificar" \? nifOriginalEmpresa : "";/);
  assert.match(fuente, /"data-ticket-razon-social": emisorRegistro \? "registro" : "configuracion" \}, razonSocialTicket\)/);
  assert.match(fuente, /"data-ticket-nif": emisorRegistro \? "registro" : "configuracion" \}, `N\.I\.F\.: \$\{nifEmpresa\}`\)/);
  assert.match(fuente, /tieneNumeroFiscal && \(emisorRegistro \|\| estadoNifEmpresa === "sin_verificar"\) \? "FACTURA SIMPLIFICADA"/);
});

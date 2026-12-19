import assert from "node:assert/strict";
import test from "node:test";

import { createRequire } from "node:module";

import { encodeQrMatrix } from "../../fiscal/qr/qr-matrix.mjs";
import {
  AEAT_QR_ENDPOINT,
  AEAT_QR_ENDPOINTS,
  buildVerifactuTicketQr,
  QR_RENDER_CONTRACT,
  buildAeatQrPayload,
  buildAeatQrUrl,
  normalizeAeatQrInput,
} from "../../fiscal/qr/aeat-qr.mjs";

const valid = {
  nif: "A12345674",
  numserie: "T-2026/000001",
  fecha: "27-10-2026",
  importe: "1234.50",
};

test("construye una URL AEAT estable con los cuatro parámetros oficiales", () => {
  const expected = `${AEAT_QR_ENDPOINT}?nif=A12345674&numserie=T-2026%2F000001&fecha=27-10-2026&importe=1234.50`;
  assert.equal(buildAeatQrUrl(valid), expected);
  assert.equal(buildAeatQrUrl({ ...valid }), expected);
  assert.equal(buildAeatQrUrl(valid).includes("formato"), false);
  assert.equal(buildAeatQrUrl(valid).includes("idioma"), false);
});

test("codifica UTF-8 y conserva caracteres ASCII imprimibles de serie", () => {
  const url = buildAeatQrUrl({ ...valid, numserie: "SERIE 01&2/3" });
  assert.match(url, /numserie=SERIE%2001%262%2F3/);
});

test("normaliza NIF a mayúsculas y conserva el importe decimal exacto", () => {
  assert.deepEqual(normalizeAeatQrInput({ ...valid, nif: "a12345674" }), {
    ...valid,
    nif: "A12345674",
  });
  assert.equal(buildAeatQrUrl({ ...valid, importe: "0.00" }).endsWith("importe=0.00"), true);
});

test("rechaza NIF, fecha e importe fuera del contrato", () => {
  assert.throws(() => buildAeatQrUrl({ ...valid, nif: "A123" }), { code: "QR_NIF_INVALIDO" });
  assert.throws(() => buildAeatQrUrl({ ...valid, fecha: "31-02-2026" }), { code: "QR_FECHA_INVALIDA" });
  assert.throws(() => buildAeatQrUrl({ ...valid, importe: "1234567890123.45" }), { code: "QR_IMPORTE_INVALIDO" });
  assert.throws(() => buildAeatQrUrl({ ...valid, importe: "1,25" }), { code: "QR_IMPORTE_INVALIDO" });
});

test("rechaza series no imprimibles, demasiado largas y campos extra", () => {
  assert.throws(() => buildAeatQrUrl({ ...valid, numserie: "SERIE\n01" }), { code: "QR_VALOR_NO_ASCII" });
  assert.throws(() => buildAeatQrUrl({ ...valid, numserie: "x".repeat(61) }), { code: "QR_VALOR_NO_ASCII" });
  assert.throws(() => buildAeatQrUrl({ ...valid, idioma: "es" }), { code: "QR_CAMPO_NO_PERMITIDO" });
});

test("el payload visual fija rotulado, modalidad, contrato de render y modo no producción", () => {
  const payload = buildAeatQrPayload(valid);
  assert.equal(payload.url, buildAeatQrUrl(valid));
  assert.equal(payload.textLabel, "QR tributario:");
  assert.equal(payload.modalityLabel, "VERI*FACTU");
  assert.equal(payload.render.iso, "ISO/IEC 18004:2015");
  assert.equal(payload.render.errorCorrection, "M");
  assert.equal(payload.render.firstPageOnly, true);
  assert.equal(payload.production, false);
  assert.deepEqual(payload.render, QR_RENDER_CONTRACT);
});

test("no mezcla el NIF de otra empresa: el QR solo usa el snapshot recibido", () => {
  const empresaA = buildAeatQrPayload({ ...valid, nif: "A12345674" });
  const empresaB = buildAeatQrPayload({ ...valid, nif: "B12345678" });
  assert.notEqual(empresaA.url, empresaB.url);
  assert.match(empresaA.url, /nif=A12345674/);
  assert.match(empresaB.url, /nif=B12345678/);
});

// ---------- D6 · fase 6a: QR del ticket desde el registro VERI*FACTU ----------
const registro = { entorno: "PRUEBAS", nif: "A12345674", numserie: "VF-PRUEBAS-000007", fecha: "18-12-2026", importe: "0.99" };

test("6a: las URL de cotejo son las publicadas por la AEAT para cada entorno", () => {
  assert.equal(AEAT_QR_ENDPOINTS.PRUEBAS, "https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR");
  assert.equal(AEAT_QR_ENDPOINTS.PRODUCCION, "https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR");
  assert.equal(Object.isFrozen(AEAT_QR_ENDPOINTS), true);
});

test("6a: el QR de un registro de pruebas apunta al cotejo de pruebas con los datos registrados", () => {
  const qr = buildVerifactuTicketQr(registro);
  assert.equal(qr.url, "https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=A12345674&numserie=VF-PRUEBAS-000007&fecha=18-12-2026&importe=0.99");
  assert.equal(qr.textLabel, "QR tributario:");
  assert.equal(qr.modalityLabel, "VERI*FACTU");
  assert.equal(qr.entorno, "PRUEBAS");
  assert.equal(qr.production, false);
  assert.equal(qr.render.errorCorrection, "M");
  assert.equal(qr.render.minMm, 30);
  assert.equal(qr.render.maxMm, 40);
  assert.deepEqual({ ...qr.source }, { nif: "A12345674", numserie: "VF-PRUEBAS-000007", fecha: "18-12-2026", importe: "0.99" });
  assert.equal(/formato|idioma/.test(qr.url), false);
});

test("6d: el QR de producción apunta al cotejo de la AEAT real (el servidor decide el entorno)", () => {
  const qr = buildVerifactuTicketQr({ ...registro, entorno: "PRODUCCION" });
  assert.equal(qr.url, "https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR?nif=A12345674&numserie=VF-PRUEBAS-000007&fecha=18-12-2026&importe=0.99");
  assert.equal(qr.entorno, "PRODUCCION");
  assert.equal(qr.production, true);
  assert.equal(qr.url.includes("prewww"), false);
  assert.equal(buildVerifactuTicketQr(registro).url.startsWith("https://prewww2.aeat.es/"), true);
});

test("6a: no se aceptan entornos ni datos fuera del contrato", () => {
  assert.throws(() => buildVerifactuTicketQr({ ...registro, entorno: "prod" }), { code: "QR_ENTORNO_INVALIDO" });
  assert.throws(() => buildVerifactuTicketQr({ ...registro, entorno: undefined }), { code: "QR_ENTORNO_INVALIDO" });
  assert.throws(() => buildVerifactuTicketQr(null), { code: "QR_ENTRADA_INVALIDA" });
  assert.throws(() => buildVerifactuTicketQr({ ...registro, importe: "0,99" }), { code: "QR_IMPORTE_INVALIDO" });
  assert.throws(() => buildVerifactuTicketQr({ ...registro, fecha: "2026-12-18" }), { code: "QR_FECHA_INVALIDA" });
  // campos extra del servidor no llegan a la URL
  assert.equal(buildVerifactuTicketQr({ ...registro, estado: "ACEPTADO" }).url.includes("estado"), false);
});

// Lectura real del QR dibujado: solo si hay un lector (jsqr) disponible; si no, se omite.
let jsQR = null;
try { jsQR = createRequire(import.meta.url)("jsqr"); } catch { jsQR = null; }
test("6a: el QR dibujado se lee y devuelve exactamente la URL de cotejo", { skip: jsQR ? false : "jsqr no instalado" }, () => {
  for (const datos of [registro, { ...registro, numserie: "SERIE 01&2/3" }, { ...registro, importe: "123456789012.34" }]) {
    const url = buildVerifactuTicketQr(datos).url;
    const m = encodeQrMatrix(url);
    const escala = 6, margen = 4, lado = (m.size + margen * 2) * escala;
    const px = new Uint8ClampedArray(lado * lado * 4).fill(255);
    for (let r = 0; r < m.size; r += 1) for (let c = 0; c < m.size; c += 1) {
      if (!m.modules[r][c]) continue;
      for (let y = 0; y < escala; y += 1) for (let x = 0; x < escala; x += 1) {
        const i = (((r + margen) * escala + y) * lado + (c + margen) * escala + x) * 4;
        px[i] = px[i + 1] = px[i + 2] = 0;
      }
    }
    const leido = jsQR(px, lado, lado);
    assert.ok(leido, `no se pudo leer el QR de ${url}`);
    assert.equal(leido.data, url);
  }
});

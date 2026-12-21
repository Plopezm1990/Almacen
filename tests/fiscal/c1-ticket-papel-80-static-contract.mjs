// C1 (20/12/2026): el ticket se imprime en rollo térmico de 80 mm por defecto y en hoja A4 si se elige.
// Comprueba fuente.js y su espejo source-recovery/fuente-recuperado.js.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const archivos = {
  fuente: await readFile(new URL("../../fuente.js", import.meta.url), "utf8"),
  espejo: await readFile(new URL("../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8"),
};

for (const [nombre, src] of Object.entries(archivos)) {
  test(`[${nombre}] el papel se elige por dispositivo y por defecto es rollo de 80 mm`, () => {
    assert.match(src, /window\.localStorage\.getItem\("la\.ticketPapel"\) === "A4" \? "A4" : "80mm"/);
    assert.match(src, /window\.localStorage\.setItem\("la\.ticketPapel", papel\)/);
    assert.match(src, /h3\("option", \{ value: "80mm" \}, "Rollo 80 mm"\), h3\("option", \{ value: "A4" \}, "Hoja A4"\)/);
    assert.match(src, /"data-ticket-papel": papelTicket/);
  });

  test(`[${nombre}] la impresión en 80 mm maqueta, mide y fija la hoja a la altura del ticket`, () => {
    const i = src.indexOf("function imprimirTicketVenta()");
    const cuerpo = src.slice(i, src.indexOf("function renderTicketVenta()", i));
    assert.ok(i > 0);
    assert.match(cuerpo, /const rollo80 = papelTicket !== "A4";/);
    assert.ok(cuerpo.indexOf('root.classList.add("ticket-papel-80")') < cuerpo.indexOf("const altura ="), "se maqueta a 80 mm antes de medir");
    assert.match(cuerpo, /@media print \{ @page \{ size: 80mm \$\{altoMm\}mm; margin: 0; \} \}/);
    assert.match(cuerpo, /document\.body\.appendChild\(pagina\)/);
    assert.ok(cuerpo.indexOf("document.body.appendChild(pagina)") < cuerpo.indexOf("window.print()"));
    assert.match(cuerpo, /root\.classList\.remove\("ticket-papel-80"\);/);
    assert.match(cuerpo, /document\.getElementById\("la-ticket-pagina-80"\)\?\.remove\(\);\n      window\.removeEventListener/);
    assert.match(cuerpo, /data-verifactu-qr-cargando/, "sigue esperando al QR antes de imprimir");
  });

  test(`[${nombre}] el estilo del rollo solo afecta al ticket y la hoja A4 general sigue igual`, () => {
    assert.match(src, /html\.ticket-printing\.ticket-papel-80 \.modal-ticket-impresion \.zona-impresion \{\n\s+width: 80mm !important;\n\s+max-width: 80mm !important;/);
    assert.match(src, /@page \{ size: A4; margin: 12mm; \}/);
    assert.ok(src.indexOf("html.ticket-printing.ticket-papel-80") < src.indexOf("@page { size: A4; margin: 12mm; }"), "la regla del rollo va fuera de @media print, para medir en pantalla");
  });
}

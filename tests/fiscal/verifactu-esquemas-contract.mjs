import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { RUTA_ESQUEMAS, validarConXsd } from "../../fiscal/verifactu/esquemas.mjs";

const FICHEROS = [
  "SuministroLR.xsd",
  "SuministroInformacion.xsd",
  "RespuestaSuministro.xsd",
  "SistemaFacturacion.wsdl",
  "xmldsig-core-schema.xsd",
];

function sha256(nombre) {
  return createHash("sha256").update(readFileSync(join(RUTA_ESQUEMAS, nombre))).digest("hex");
}

test("los esquemas oficiales no se han alterado (sha256 de FUENTES.md)", () => {
  const fuentes = readFileSync(join(RUTA_ESQUEMAS, "FUENTES.md"), "utf8");
  for (const nombre of FICHEROS) {
    const fila = fuentes.split("\n").find((linea) => linea.includes(`\`${nombre}\``));
    assert.ok(fila, `FUENTES.md no documenta ${nombre}`);
    const esperado = /[0-9a-f]{64}/.exec(fila)?.[0];
    assert.equal(sha256(nombre), esperado, `sha256 distinto para ${nombre}`);
  }
});

test("el import de xmldsig es local y no necesita red", () => {
  const info = readFileSync(join(RUTA_ESQUEMAS, "SuministroInformacion.xsd"), "utf8");
  assert.equal(info.includes("http://www.w3.org/TR/xmldsig-core/"), false);
  assert.match(info, /schemaLocation="xmldsig-core-schema\.xsd"/);
});

test("los XSD compilan sin red: un documento ajeno falla por validación, no por carga", () => {
  for (const esquema of ["SuministroLR.xsd", "RespuestaSuministro.xsd"]) {
    const resultado = validarConXsd("<x/>", esquema);
    assert.equal(resultado.ok, false);
    assert.match(resultado.errores.join("\n"), /No matching global declaration/);
  }
});

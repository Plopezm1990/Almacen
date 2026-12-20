/**
 * Utilidad SOLO PARA PRUEBAS: valida XML contra los esquemas oficiales de la
 * AEAT guardados en `fiscal/verifactu/aeat/`, con `xmllint` y sin red.
 * Ningún módulo de producción debe importar este fichero (usa node:fs y
 * node:child_process).
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RUTA_ESQUEMAS = fileURLToPath(new URL("./aeat/", import.meta.url));

const ESQUEMAS_PERMITIDOS = new Set(["SuministroLR.xsd", "RespuestaSuministro.xsd"]);

export function validarConXsd(xml, esquema) {
  if (!ESQUEMAS_PERMITIDOS.has(esquema)) throw new Error(`Esquema no permitido: ${esquema}`);
  const dir = mkdtempSync(join(tmpdir(), "verifactu-xsd-"));
  try {
    const fichero = join(dir, "documento.xml");
    writeFileSync(fichero, xml, "utf8");
    const r = spawnSync("xmllint", ["--nonet", "--noout", "--schema", join(RUTA_ESQUEMAS, esquema), fichero], {
      encoding: "utf8",
    });
    if (r.error) throw new Error(`No se pudo ejecutar xmllint: ${r.error.message}`);
    const errores = (r.stderr || "").split("\n").filter((linea) => linea.trim() && !/ validates$/.test(linea));
    return { ok: r.status === 0, errores };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

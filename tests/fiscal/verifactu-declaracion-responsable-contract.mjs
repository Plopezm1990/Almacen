// D6 paso 6b: declaración responsable (Orden HAC/1177/2024, art. 15).
//   node --test tests/fiscal/verifactu-declaracion-responsable-contract.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  COMPONENTES_LA_SUITE,
  SISTEMA_DECLARADO,
  TITULO_DECLARACION,
  contenidoDeclaracion,
  fechaLarga,
  pdfDeclaracion,
  textoDeclaracion,
  validarDeclaracion,
} from "../../fiscal/verifactu/declaracion-responsable.mjs";
import { SISTEMA_INFORMATICO_LA_SUITE } from "../../fiscal/verifactu/registro-xml.mjs";

// Datos ficticios: NIF de ejemplo con letra de control válida, no corresponde a nadie.
const base = () => ({
  entorno: "PRUEBAS",
  sistema: { ...SISTEMA_DECLARADO, componentes: COMPONENTES_LA_SUITE, tiposFirma: "" },
  productor: { nombre: "Productora de Pruebas, S.L.", nif: "B12345674", direccion: "Calle Ficticia 1, 28001 Madrid (España)" },
  firma: { fecha: "2026-12-18", localidad: "Madrid", pais: "España" },
  anexo: { web: "https://ejemplo.invalid", contactos: "", especificaciones: "", otros: "" },
});

test("el sistema declarado es el mismo que va en cada registro", () => {
  assert.equal(SISTEMA_DECLARADO.nombre, SISTEMA_INFORMATICO_LA_SUITE.nombreSistemaInformatico);
  assert.equal(SISTEMA_DECLARADO.id, SISTEMA_INFORMATICO_LA_SUITE.idSistemaInformatico);
  assert.equal(SISTEMA_DECLARADO.version, SISTEMA_INFORMATICO_LA_SUITE.version);
  assert.equal(SISTEMA_DECLARADO.soloVerifactu, true);
});

test("título exacto y apartados a) a l) en orden, cada uno con su descripción", () => {
  const c = contenidoDeclaracion(base());
  assert.equal(c.titulo, "DECLARACIÓN RESPONSABLE DEL SISTEMA INFORMÁTICO DE FACTURACIÓN");
  assert.deepEqual(c.apartados.map((a) => a.letra), ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"]);
  for (const a of c.apartados) { assert.ok(a.descripcion.length > 5, a.letra); assert.ok(a.valor.length > 0, a.letra); }
  const k = c.apartados.find((a) => a.letra === "k").valor;
  for (const ref of ["cumple con lo dispuesto en el artículo 29.2.j) de la Ley 58/2003", "Real Decreto 1007/2023", "Orden HAC/1177/2024", "sede electrónica"]) assert.ok(k.includes(ref), ref);
  assert.ok(k.includes(`versión ${SISTEMA_DECLARADO.version}`));
  assert.equal(c.apartados.find((a) => a.letra === "g").valor.startsWith("No aplica"), true);
  assert.equal(c.apartados.find((a) => a.letra === "l").valor, "18 de diciembre de 2026, en Madrid (España)");
});

test("texto: el título va antes que nada salvo el aviso de pruebas; anexo solo con datos", () => {
  const t = textoDeclaracion(base());
  assert.ok(t.startsWith("ENTORNO DE PRUEBAS"));
  const lineas = t.split("\n");
  assert.equal(lineas[2], TITULO_DECLARACION);
  assert.ok(t.indexOf("a) ") < t.indexOf("l) "));
  assert.ok(t.includes("ANEXO") && t.includes("https://ejemplo.invalid"));
  const sinAnexo = textoDeclaracion({ ...base(), anexo: {} });
  assert.equal(sinAnexo.includes("ANEXO"), false);
  const prod = textoDeclaracion({ ...base(), entorno: "PRODUCCION" });
  assert.ok(prod.startsWith(TITULO_DECLARACION));
});

test("fecha completa en orden día, mes, año", () => {
  assert.equal(fechaLarga("2027-01-05"), "5 de enero de 2027");
});

test("validación: faltas y formatos", () => {
  const casos = [
    [(d) => { d.entorno = "OTRO"; }, "DR_ENTORNO_INVALIDO"],
    [(d) => { d.productor.nombre = ""; }, "DR_CAMPO_REQUERIDO"],
    [(d) => { d.productor.nif = "123"; }, "DR_NIF_INVALIDO"],
    [(d) => { d.productor.nif = ""; }, "DR_CAMPO_REQUERIDO"],
    [(d) => { d.productor.direccion = "corta"; }, "DR_CAMPO_CORTO"],
    [(d) => { d.firma.fecha = "2026-02-30"; }, "DR_FECHA_INVALIDA"],
    [(d) => { d.firma.localidad = " "; }, "DR_CAMPO_REQUERIDO"],
    [(d) => { d.sistema.nombre = "x".repeat(31); }, "DR_CAMPO_LARGO"],
    [(d) => { d.sistema.id = "L"; }, "DR_CAMPO_CORTO"],
    [(d) => { d.sistema.soloVerifactu = false; }, "DR_CAMPO_REQUERIDO"],
    [(d) => { delete d.sistema.multiOt; }, "DR_CAMPO_REQUERIDO"],
  ];
  for (const [cambio, codigo] of casos) {
    const d = base(); cambio(d);
    assert.throws(() => validarDeclaracion(d), (e) => e.code === codigo, codigo);
  }
  assert.throws(() => validarDeclaracion(null), (e) => e.code === "DR_ENTRADA_INVALIDA");
});

test("productor sin NIF español: otro número con su tipo y país", () => {
  const d = base();
  d.productor.nif = "";
  d.productor.otroId = { tipo: "03", numero: "X1234567", pais: "pt" };
  const i = contenidoDeclaracion(d).apartados.find((a) => a.letra === "i").valor;
  assert.equal(i, "X1234567 (tipo: pasaporte; país que lo expide: PT)");
  d.productor.otroId.pais = "ES";
  assert.throws(() => validarDeclaracion(d), (e) => e.code === "DR_PAIS_INVALIDO");
});

test("persona física o entidad: el texto se adapta (modelo de la AEAT)", () => {
  const d = base();
  d.productor.tipo = "PERSONA_FISICA"; d.productor.nombre = "Nombre Apellido Apellido";
  const pf = contenidoDeclaracion(d).apartados;
  assert.equal(pf.find((a) => a.letra === "h").descripcion, "Nombre y apellidos de la persona productora");
  assert.ok(pf.find((a) => a.letra === "i").descripcion.endsWith("de la persona productora"));
  assert.ok(pf.find((a) => a.letra === "k").valor.startsWith("La persona productora declara"));
  d.productor.tipo = "ENTIDAD";
  const en = contenidoDeclaracion(d).apartados;
  assert.equal(en.find((a) => a.letra === "h").descripcion, "Razón o denominación social completa de la entidad productora");
  assert.ok(en.find((a) => a.letra === "k").valor.startsWith("La entidad productora declara"));
  d.productor.tipo = "OTRO";
  assert.throws(() => validarDeclaracion(d), (e) => e.code === "DR_TIPO_PRODUCTOR_INVALIDO");
});

test("sistema que no es solo VERI*FACTU: exige tipos de firma", () => {
  const d = base();
  d.sistema.soloVerifactu = false; d.sistema.tiposFirma = "XAdES Enveloped";
  assert.equal(contenidoDeclaracion(d).apartados.find((a) => a.letra === "g").valor, "XAdES Enveloped");
});

test("el PDF es válido y su texto contiene la declaración completa", () => {
  const d = base();
  d.sistema.componentes = COMPONENTES_LA_SUITE + " " + "Texto largo de relleno para forzar varias páginas. ".repeat(60);
  const pdf = pdfDeclaracion(d, { pie: "L&A Suite" });
  assert.ok(pdf instanceof Uint8Array);
  const s = Buffer.from(pdf).toString("latin1");
  assert.ok(s.startsWith("%PDF-1.4"));
  assert.ok(s.trimEnd().endsWith("%%EOF"));
  // La tabla xref apunta al principio de cada objeto.
  const xref = Number(/startxref\n(\d+)/.exec(s)[1]);
  assert.ok(s.slice(xref).startsWith("xref"));
  const offsets = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gmu)].map((m) => Number(m[1]));
  offsets.forEach((off, i) => assert.ok(s.slice(off).startsWith(`${i + 1} 0 obj`), `objeto ${i + 1}`));
  // Las longitudes de los flujos son exactas.
  for (const m of s.matchAll(/<< \/Length (\d+) >>\nstream\n/gu)) {
    const inicio = m.index + m[0].length;
    assert.equal(s.slice(inicio + Number(m[1]), inicio + Number(m[1]) + 10), "\nendstream");
  }
  assert.ok(/\/Count ([2-9]|\d\d)/.test(s), "varias páginas");
  let extraido = null;
  try {
    const dir = mkdtempSync(path.join(tmpdir(), "dr-"));
    writeFileSync(path.join(dir, "d.pdf"), pdf);
    execFileSync("pdftotext", ["-enc", "UTF-8", path.join(dir, "d.pdf"), path.join(dir, "d.txt")]);
    extraido = readFileSync(path.join(dir, "d.txt"), "utf8");
    rmSync(dir, { recursive: true, force: true });
  } catch { extraido = null; }
  if (extraido === null) return; // sin pdftotext: basta con la estructura comprobada arriba
  const plano = extraido.replace(/\s+/gu, " ");
  assert.ok(plano.includes(TITULO_DECLARACION));
  for (const frase of ["Productora de Pruebas, S.L.", "B12345674", "18 de diciembre de 2026, en Madrid (España)", "«VERI*FACTU»", "Página 1 de"]) assert.ok(plano.includes(frase), frase);
});

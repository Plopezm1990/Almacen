// E2 (20/12/2026): con la consola de la plataforma abierta, la aplicación del negocio que queda montada por detrás no
// deja avisos «No se pudo cargar … El almacenamiento no respondió a tiempo» en la consola del navegador.
// Ejecuta la función real loadKey (extraída de fuente.js) con un almacenamiento que no responde nunca, como ocurre
// con la barrera cerrada, y un documento simulado en el que se abre o no el panel del administrador.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const fuentes = {
  "fuente.js": await readFile(new URL("../../fuente.js", import.meta.url), "utf8"),
  "source-recovery/fuente-recuperado.js": await readFile(new URL("../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8"),
};
const extrae = (src, nombre) => src.match(new RegExp(`(async )?function ${nombre}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}\\n`))?.[0] || null;

function entorno(src, { panel = false, cambio = false } = {}) {
  const clases = new Set(panel ? ["la-plataforma-abierta"] : []);
  const nodos = new Set([...(panel ? ["la-plataforma-root"] : []), ...(cambio ? ["la-plataforma-cambio-root"] : [])]);
  const errores = [];
  const eventos = [];
  let lecturas = 0;
  const document = {
    documentElement: { classList: { contains: (c) => clases.has(c) } },
    getElementById: (id) => (nodos.has(id) ? {} : null),
  };
  const window = {
    __nubeActiva: false,
    storage: { get: () => { lecturas++; return new Promise(() => {}); } },
    dispatchEvent: (e) => eventos.push(e),
  };
  const consola = { error: (...a) => errores.push(a.map(String).join(" ")) };
  class CustomEvent { constructor(tipo, init) { this.type = tipo; this.detail = init?.detail; } }
  const codigo = [extrae(src, "motivoFalloCargaPM16"), extrae(src, "notificarFalloCargaPM16"), extrae(src, "aplicacionTapadaPorPlataformaE2"), extrae(src, "loadKey")];
  assert.ok(codigo.every(Boolean), "faltan funciones");
  const loadKey = new Function("window", "document", "console", "CustomEvent", codigo.join("\n") + "\nreturn loadKey;")(window, document, consola, CustomEvent);
  return {
    loadKey, errores, eventos, lecturas: () => lecturas,
    abrirPanel: () => { clases.add("la-plataforma-abierta"); nodos.add("la-plataforma-root"); },
  };
}

for (const [nombre, src] of Object.entries(fuentes)) {
  // 1. Panel abierto antes de leer: no se lee, no se espera y no se avisa.
  let e = entorno(src, { panel: true });
  let t0 = Date.now();
  let valor = await e.loadKey("productos", ["defecto"], 0);
  assert.deepEqual(valor, ["defecto"], nombre);
  assert.ok(Date.now() - t0 < 200, nombre + ": no espera");
  assert.equal(e.lecturas(), 0, nombre + ": no lee");
  assert.equal(e.errores.length, 0, nombre + ": sin errores en consola");
  assert.equal(e.eventos.length, 0, nombre + ": sin aviso de fallo de carga");

  // 2. Pantalla «Elige tu contraseña» abierta (sin la clase del panel): igual.
  e = entorno(src, { cambio: true });
  valor = await e.loadKey("clientes", [], 0);
  assert.deepEqual(valor, []);
  assert.equal(e.lecturas() + e.errores.length + e.eventos.length, 0, nombre + ": pantalla de contraseña");

  // 3. El panel se abre MIENTRAS la lectura espera: al vencer el plazo no se avisa.
  e = entorno(src);
  setTimeout(() => e.abrirPanel(), 100);
  valor = await e.loadKey("proveedores", "def", 0);
  assert.equal(valor, "def");
  assert.equal(e.lecturas(), 1);
  assert.equal(e.errores.length, 0, nombre + ": sin error si el panel se abrió durante la espera");
  assert.equal(e.eventos.length, 0);

  // 4. Sin panel: el comportamiento de siempre (el fallo real sí se avisa).
  e = entorno(src);
  valor = await e.loadKey("pedidos", "def", 0);
  assert.equal(valor, "def");
  assert.equal(e.errores.length, 1, nombre + ": sin panel el fallo se sigue avisando");
  assert.match(e.errores[0], /No se pudo cargar pedidos tras varios intentos: .*El almacenamiento no respondió a tiempo/);
  assert.equal(e.eventos.length, 1);
  assert.equal(e.eventos[0].type, "fallo-carga");
}

assert.equal(extrae(fuentes["fuente.js"], "loadKey"), extrae(fuentes["source-recovery/fuente-recuperado.js"], "loadKey"), "la copia de recuperación es igual");
assert.equal(extrae(fuentes["fuente.js"], "aplicacionTapadaPorPlataformaE2"), extrae(fuentes["source-recovery/fuente-recuperado.js"], "aplicacionTapadaPorPlataformaE2"));

// Los nombres que se miran son los que usa el panel.
const panel = await readFile(new URL("../../plataforma-panel.js", import.meta.url), "utf8");
assert.match(panel, /var ROOT_PANEL_ID = "la-plataforma-root";/);
assert.match(panel, /var ROOT_CAMBIO_ID = "la-plataforma-cambio-root";/);
assert.match(panel, /document\.documentElement\.classList\.add\("la-plataforma-abierta"\);/);
// Y al pasar del panel o de la contraseña a la aplicación se recarga la página (la aplicación vuelve a cargar de verdad).
assert.match(panel, /guardarModoApp\(sesion\.user\.id\);\s*cerrarTodo\(\);[\s\S]{0,400}o\.recargar\(\);/);

console.log("E2_CONSOLA_PLATAFORMA_SIN_AVISOS_CARGA=PASS");

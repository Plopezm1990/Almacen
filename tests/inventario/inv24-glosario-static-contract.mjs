// INV-24 (fase 5, entrega 2): un nombre por cosa.
//
// El problema: la misma pantalla se llamaba de dos o tres maneras según dónde se mirara («Fichas de costo» en el
// menú, «Fichas de coste y recetas» en la pestaña) y 58 textos decían «costo».
//
// Glosario decidido por el propietario (25/12/2026):
//   Coste · Recetas y costes · Pedidos a proveedor · Traspasos · Etiquetas
// Solo cambia el texto en pantalla. Los nombres internos de los datos (`costo`, `fichasCosto`) no se tocan.
//
// G1  las cuatro pantallas se llaman igual en el menú, las pestañas, los permisos por cargo y el buscador.
// G2  en Compras e Inventario, el título de cada pantalla es el de su pestaña.
// G3  ningún texto vuelve a usar un nombre retirado.
// G4  ningún texto dice «costo»; solo se admiten los alias que leen un CSV ajeno.
// G5  la hoja de estilos (rótulos de la tabla en el móvil) tampoco.
// G6  el acceso rápido del panel encuentra «Pedidos a proveedor».
//
// Usa acorn, que está en la carpeta de dependencias de las pruebas de pantalla:
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv24-glosario-static-contract.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6_UI_DEPS || process.env.CFG6E_UI_DEPS || process.env.CFG_SCOPE_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules que tenga acorn.');
  process.exit(2);
}
const acorn = createRequire(join(resolve(depsDir), 'package.json'))('acorn');

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}

const GLOSARIO = {
  pedidos: 'Pedidos a proveedor',
  fichas: 'Recetas y costes',
  traspasos: 'Traspasos',
  etiquetas: 'Etiquetas',
};
const RETIRADOS = [
  /fichas? de cost[eo]/i,
  /pedidos de compra/i,
  /traspasos de stock/i,
  /etiquetas y cat[aá]logo/i,
  /etiquetas de producto/i,
];
const COSTO = /\bcostos?\b/i;
// Alias que reconocen la cabecera de un CSV que trae el usuario: no se muestran.
const COSTO_PERMITIDO = new Set(['costo sin iva']);

const dec = (s) => s.replace(/\\x([0-9A-Fa-f]{2})|\\u([0-9A-Fa-f]{4})/g, (_, a, b) => String.fromCharCode(parseInt(a || b, 16)));

function tablas(textoOriginal) {
  // 3A (AP-31): los nombres de pantalla salen de una lista única (NOMBRES_PANTALLA_AP3A).
  // Se resuelven las llamadas nombrePantallaAP3A("id") a su texto antes de leer las listas.
  const iNom = textoOriginal.indexOf('var NOMBRES_PANTALLA_AP3A = Object.freeze({');
  const nom = {};
  if (iNom >= 0) {
    const bloque = textoOriginal.slice(iNom, textoOriginal.indexOf('});', iNom));
    for (const m of bloque.matchAll(/([a-z_]+): "([^"]+)"/g)) nom[m[1]] = m[2];
  }
  const texto = textoOriginal.replace(/nombrePantallaAP3A\("([a-z_]+)"\)(?: \|\| "[^"]*")?/g, (_, id) => `"${nom[id] || ''}"`);
  const menuUsaLista = texto.includes('label: nombrePantallaAP3A(item.id)');
  const t = {};
  const poner = (id, lista, valor) => { (t[id] ||= {})[lista] = dec(valor); };
  const cap2id = {};
  for (const m of texto.matchAll(/\["[^"]+", "([a-z_]+)", "([^"]+)", "(ABC_PANTALLA_[A-Z_]+)"\]/g)) { poner(m[1], 'permisos', m[2]); cap2id[m[3]] = m[1]; }
  let i = texto.indexOf('var CONFIG_PANTALLAS_ROL'); let j = texto.indexOf('];', i);
  for (const m of texto.slice(i, j).matchAll(/\["(ABC_PANTALLA_[A-Z_]+)", "([^"]+)"\]/g)) poner(cap2id[m[1]] || m[1], 'rol', m[2]);
  i = texto.lastIndexOf('[', texto.indexOf('{ id: "resumen_almacen", label:')); j = texto.indexOf('];', i);
  for (const m of texto.slice(i, j).matchAll(/\{ id: "([a-z_]+)", label: "([^"]+)"/g)) poner(m[1], 'menu', menuUsaLista && nom[m[1]] ? nom[m[1]] : m[2]);
  i = texto.indexOf('const AREAS_ORBITA = ['); j = texto.indexOf('];', i);
  const areas = {};
  for (const linea of texto.slice(i, j).split('\n')) {
    const a = linea.match(/\{ id: "([a-z_]+)", titulo: "[^"]*", destino: "[a-z_]+", pestanas: \[(.*)\] \}/);
    if (!a) continue;
    areas[a[1]] = [];
    for (const m of a[2].matchAll(/\["([a-z_]+)", "([^"]+)"\]/g)) { poner(m[1], 'pestana', m[2]); areas[a[1]].push([m[1], dec(m[2])]); }
  }
  for (const m of texto.matchAll(/\{ clave: "[a-zA-Z]+", titulo: "([^"]+)", tab: "([a-z_]+)"/g)) poner(m[2], 'buscador', m[1]);
  return { t, areas };
}

function analizar(texto) {
  const ast = acorn.parse(texto, { ecmaVersion: 'latest', sourceType: 'module' });
  const funciones = new Map();
  const pantallas = {};
  const textos = [];
  const esCE = (n) => n.type === 'CallExpression' && (
    (n.callee.type === 'MemberExpression' && n.callee.property.name === 'createElement') ||
    (n.callee.type === 'Identifier' && /^h\d*$/.test(n.callee.name)));
  (function recorrer(n, padre) {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'FunctionDeclaration' && n.id) funciones.set(n.id.name, n);
    if (n.type === 'LogicalExpression' && n.operator === '&&' && n.left.type === 'BinaryExpression' && n.left.operator === '===' &&
        n.left.left.type === 'Identifier' && n.left.left.name === 'tab' && n.left.right.type === 'Literal' && esCE(n.right) &&
        n.right.arguments[0].type === 'Identifier') {
      (pantallas[n.left.right.value] ||= new Set()).add(n.right.arguments[0].name);
    }
    let s = null;
    if (n.type === 'Literal' && typeof n.value === 'string') {
      const esClave = padre && padre.type === 'Property' && padre.key === n && !padre.computed;
      if (!esClave && !(padre && /^Import/.test(padre.type))) s = n.value;
    } else if (n.type === 'TemplateElement') s = n.value.cooked;
    if (s != null && !/^[a-z_$][\w$]*$/.test(s)) textos.push(s);
    for (const k in n) {
      const v = n[k];
      if (Array.isArray(v)) { for (const c of v) if (c && typeof c.type === 'string') recorrer(c, n); }
      else if (v && typeof v.type === 'string') recorrer(v, n);
    }
  })(ast, null);
  function titulo(nombre) {
    const fn = funciones.get(nombre);
    if (!fn) return null;
    let r = null;
    (function buscar(n) {
      if (r !== null || !n || typeof n.type !== 'string') return;
      if (esCE(n) && n.arguments[0]?.type === 'Identifier' && n.arguments[0].name === 'SectionTitle') {
        const lit = n.arguments.slice(2).find((a) => a.type === 'Literal' && typeof a.value === 'string');
        r = lit ? lit.value : '(sin título escrito)';
        return;
      }
      for (const k in n) {
        const v = n[k];
        if (Array.isArray(v)) { for (const c of v) if (c && typeof c.type === 'string') buscar(c); }
        else if (v && typeof v.type === 'string') buscar(v);
      }
    })(fn.body);
    return r;
  }
  return { pantallas, textos, titulo };
}

for (const archivo of ['source-recovery/fuente-recuperado.js', 'fuente.js']) {
  const texto = leer(archivo);
  const { t, areas } = tablas(texto);
  const { pantallas, textos, titulo } = analizar(texto);

  // G1
  for (const [id, nombre] of Object.entries(GLOSARIO)) {
    const listas = t[id] || {};
    const malos = Object.entries(listas).filter(([, v]) => v !== nombre);
    check(`G1 ${archivo}: «${nombre}» en todas las listas (${id})`,
      Object.keys(listas).length >= 4 && malos.length === 0,
      { listas: Object.keys(listas), distintos: Object.fromEntries(malos) });
  }

  // G2
  for (const area of ['compras', 'inventario']) {
    check(`G2 ${archivo}: el área ${area} existe`, Array.isArray(areas[area]) && areas[area].length > 0);
    for (const [id, pestana] of areas[area] || []) {
      if (id === 'devolucion_proveedor') continue; // abre la pantalla de Devoluciones con el modo «a proveedor»
      const componentes = [...(pantallas[id] || [])];
      const titulos = componentes.map(titulo);
      check(`G2 ${archivo}: ${area} › «${pestana}» tiene ese mismo título`,
        componentes.length > 0 && titulos.every((x) => x === pestana), { componentes, titulos });
    }
  }

  // G3
  for (const re of RETIRADOS) {
    const hallados = textos.filter((s) => re.test(s));
    check(`G3 ${archivo}: ningún texto con ${re}`, hallados.length === 0, hallados.slice(0, 6).map((s) => s.slice(0, 90)));
  }

  // G4
  const costo = textos.filter((s) => COSTO.test(s) && !COSTO_PERMITIDO.has(s));
  check(`G4 ${archivo}: ningún texto dice «costo»`, costo.length === 0, { total: costo.length, ejemplos: costo.slice(0, 8).map((s) => s.slice(0, 80)) });
  check(`G4 ${archivo}: el lector de CSV sigue aceptando «costo» como cabecera`, textos.includes('costo') || /"costo", "costo sin iva"/.test(texto) || /costo: \["coste sin iva", "coste", "costo", "costo sin iva"/.test(texto));
}

// G5
{
  const css = leer('la-apariencia.css');
  const rotulos = [...css.matchAll(/content:\s*"([^"]*)"/g)].map((m) => m[1]);
  const malos = rotulos.filter((s) => COSTO.test(s) || RETIRADOS.some((re) => re.test(s)));
  check('G5 la-apariencia.css: los rótulos del móvil usan el glosario', malos.length === 0, malos);
  check('G5 la-apariencia.css: la columna de coste se llama «Coste s/IVA» en el móvil', rotulos.includes('Coste s/IVA'));
}

// G6
{
  const panel = leer('dashboard-premium-v2.js');
  const m = panel.match(/compras:\{targets:\[([^\]]*)\],sections:\[[^\]]*\],expected:\[([^\]]*)\]\}/);
  check('G6 dashboard-premium-v2.js: la ruta de compras existe', !!m);
  if (m) {
    check('G6 el acceso rápido pulsa «Pedidos a proveedor»', m[1].includes("'Pedidos a proveedor'"), m[1]);
    check('G6 y comprueba que la pantalla dice «Pedidos a proveedor»', m[2].includes("'Pedidos a proveedor'") && !/Pedidos de compra/.test(m[2]), m[2]);
  }
}

console.log(fallos === 0 ? 'INV24_GLOSARIO=PASS' : `INV24_GLOSARIO=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);

// INV-13 (auditoría de Inventario, fase 4, entrega 4, paso 2): la ficha de costo dice si el producto
// «se fabrica antes» o «se prepara al momento», la receta al momento se guarda en el servidor y el
// Propietario enciende o apaga las recetas al vender en su local.
//
// Regla de la pantalla (decidida en el paso 2):
//  · Solo las fichas «Se prepara al momento» van al servidor (inv13_guardar_receta). Una ficha
//    «Se fabrica antes» sigue guardándose solo en el equipo, como hasta ahora, también sin conexión.
//  · Si una ficha deja de estar al momento (cambia de modo, de producto o se borra), se quita su
//    receta del servidor, pero solo si esa receta es de esta ficha.
//  · Si el servidor no acepta, la ficha no se guarda y el formulario se queda como estaba.
//
// E  fuente.js y su espejo: funciones nuevas idénticas, Gestión pasa el contexto, versión en index.html.
// P  funciones puras con el código REAL.
// R  la pantalla REAL «Recetas y costes» y el interruptor montados con React 18 en jsdom y un cliente
//    falso que guarda recetas como el servidor.
//
//   CFG6_UI_DEPS=/ruta/con/node_modules node tests/inventario/inv13-recetas-fichas-ui-runtime.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs';
import '../helpers/ap3a-formatos-global.mjs'; // 3A: funciones comunes de nombres, dinero, fechas y plurales

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (react@18.3.1, react-dom@18.3.1 y jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://preview.test/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const act = React.act;

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const fuente = fuenteConMotorINV31(leer(join(REPO, 'fuente.js')));
const espejo = fuenteConMotorINV31(leer(join(REPO, 'source-recovery/fuente-recuperado.js')));
const indexHtml = leer(join(REPO, 'index.html'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function extraer(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i < 0) i = texto.indexOf('\nasync function ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return texto.slice(i + 1, j + 3); }
  i = texto.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return texto.slice(i + 1, m ? m.index + 1 : texto.length);
}
const NUEVAS = ['MODO_AL_MOMENTO_INV13', 'recetaServidorINV13', 'validarRecetaINV13', 'conflictoFichaINV13', 'mensajeErrorRecetaINV13',
  'textoRecetaGuardadaINV13', 'estadoRecetaFichaINV13', 'cargarRecetasINV13', 'guardarRecetaServidorINV13', 'quitarRecetaServidorINV13',
  'InterruptorRecetasINV13'];
for (const n of [...NUEVAS, 'fichaVacia', 'FichasCosto']) {
  const f = extraer(fuente, n), e = extraer(espejo, n);
  check(`E0 [${n}] está en fuente.js y es igual en el espejo`, !!f && f === e);
}
if (fallos) { console.log(`\nINV13_FICHAS_UI=FAIL (${fallos})`); process.exit(1); }

// ---------- E ----------
for (const [nombre, t] of [['fuente', fuente], ['espejo', espejo]]) {
  check(`E1 [${nombre}] Gestión pasa a Fichas la empresa, el local y si es Propietario`,
    /createElement\(\s*FichasCosto,\s*\{[^}]*empresaId: empresaDelLocalActivo\?\.id \|\| null,\s*localActivoId,\s*esPropietario: esPropietarioPM29/.test(t));
  check(`E2 [${nombre}] una ficha nueva empieza «Se fabrica antes»`, extraer(t, 'fichaVacia').includes('modoVenta: "FABRICADO"'));
}
check('E3 index.html carga la versión nueva de fuente.js', /fuente\.js\?v=(inv13f-20261224|inv13v-20261224|inv13c-20261224|inv13p5-20261224|inv13p6-20261224|inv13p8-20261224|inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(indexHtml), (indexHtml.match(/fuente\.js\?v=[^"']+/) || [])[0]);

// ---------- montaje ----------
const import_react4 = Object.assign({ default: React }, React);
// El ingrediente se elige con el selector único de producto (INV-33, fase 5 entrega 3): se monta el real.
const SELECTOR = ['CLAVE_RECIENTES_F5E3', 'normalizarBusquedaF5E3', 'buscarProductosF5E3', 'leerRecientesF5E3', 'guardarRecienteF5E3', 'SelectorProductoF5E3'];
// Otros costes, alérgenos y ficha técnica van en secciones que se abren (INV-22, fase 5 entrega 4): se montan las reales.
const SECCIONES_F5E4 = ['ALERGENOS', 'PALABRAS_ALERGENO', 'sugerirAlergenosDeTexto', 'resumenAlergenosF5E4', 'SeccionPlegableF5E4', 'alergenosDeRecetaF5E4', 'resumenOtrosCostesRecetaF5E4', 'resumenFichaTecnicaF5E4'];
// 3B (AP-67): la explicación larga va en «Cómo funciona» (AyudaAP3B), que se monta real.
// 4A (AP-37, AP-76): la chapa usa su fondo suave y el filtro «Todas», el aspecto «elegido»: se montan las piezas reales.
const reales = ['Card', 'Btn', 'Input', 'Field', 'Empty', 'SectionTitle', 'AyudaAP3B', 'fondoSuaveAP4A', 'estiloElegidoAP4A', 'Pill2', 'InputCalc', 'C2', 'fmt', 'SECCIONES_FICHAS', 'fichaVacia', 'FichasCosto', ...SELECTOR, ...SECCIONES_F5E4, ...NUEVAS];
const stubs = `
const Plus = () => null, ChevronRight = () => null, Trash2 = () => null, TriangleAlert = () => null, X2 = () => null, Search = () => null, ScanBarcode = () => null, EscanerCodigoBarras = () => null;
const SelectorAlergenos = () => null;
const alergenoPorId = () => null;
const todayISO = () => '2026-12-24';
const costePorHoraEquipoEnMes = () => null;
let contadorUid = 0;
const uid = () => 'ficha-nueva-' + (++contadorUid);
`;
const codigo = stubs + reales.map((n) => { const t = extraer(espejo, n); if (!t) throw new Error('falta ' + n); return t; }).join('\n') +
  `\nreturn { ${NUEVAS.join(', ')}, FichasCosto, fichaVacia };`;
const M = new Function('import_react4', 'window', codigo)(import_react4, dom.window);

const PRODUCTOS = [
  { id: 'BOC', nombre: 'Bocadillo de jamón', tipo: 'elaborado', unidad: 'unidad', costo: 0 },
  { id: 'DES', nombre: 'Desayuno', tipo: 'elaborado', unidad: 'unidad', costo: 0 },
  { id: 'PAN', nombre: 'Pan', tipo: 'materia_prima', unidad: 'unidad', costo: 0.3 },
  { id: 'JAMON', nombre: 'Jamón', tipo: 'materia_prima', unidad: 'kg', costo: 20 },
  { id: 'TOMATE', nombre: 'Tomate', tipo: 'materia_prima', unidad: 'kg', costo: 2 },
];
const nombreProducto = (id) => PRODUCTOS.find((p) => p.id === id)?.nombre;

// ---------- P ----------
{
  const r = M.recetaServidorINV13({
    productoVinculadoId: 'BOC', rendimiento: '', componentes: [
      { productoId: 'PAN', cantidad: '1' }, { productoId: 'JAMON', cantidad: 0.1 }, { productoId: '', nombre: 'Sal', cantidad: 1 },
      { productoId: 'JAMON', cantidad: '0.2' },
    ],
  });
  check('P1 receta para el servidor: junta repetidos, deja fuera lo escrito a mano y el rendimiento vacío es 1',
    JSON.stringify(r) === JSON.stringify({ productoId: 'BOC', rendimiento: 1, componentes: [{ productoId: 'PAN', cantidad: 1 }, { productoId: 'JAMON', cantidad: 0.3 }], aMano: 1 }), r);
  check('P1b el rendimiento escrito se respeta', M.recetaServidorINV13({ productoVinculadoId: 'X', rendimiento: '4', componentes: [{ productoId: 'A', cantidad: 2 }] }).rendimiento === 4);
  const v = M.validarRecetaINV13;
  check('P2 sin ingredientes del catálogo no vale', v({ productoId: 'BOC', rendimiento: 1, componentes: [], aMano: 2 }) === 'Para que se prepare al momento, elige al menos un ingrediente del catálogo.');
  check('P2b una cantidad vacía, 0 o negativa no vale', v({ productoId: 'BOC', rendimiento: 1, componentes: [{ productoId: 'PAN', cantidad: 0 }] }) === 'Revisa las cantidades: cada ingrediente del catálogo necesita una cantidad mayor que 0.'
    && !!v({ productoId: 'BOC', rendimiento: 1, componentes: [{ productoId: 'PAN', cantidad: NaN }] }) && !!v({ productoId: 'BOC', rendimiento: 1, componentes: [{ productoId: 'PAN', cantidad: -1 }] }));
  check('P2c el rendimiento debe ser mayor que 0', v({ productoId: 'BOC', rendimiento: -2, componentes: [{ productoId: 'PAN', cantidad: 1 }] }) === 'Revisa el rendimiento: debe ser mayor que 0.');
  check('P2d como mucho 50 ingredientes', v({ productoId: 'BOC', rendimiento: 1, componentes: Array.from({ length: 51 }, (_, i) => ({ productoId: 'I' + i, cantidad: 1 })) }) === 'Una receta al momento admite como mucho 50 ingredientes del catálogo.');
  check('P2e una receta correcta no da aviso', v({ productoId: 'BOC', rendimiento: 1, componentes: [{ productoId: 'PAN', cantidad: 1 }] }) === null);

  const fichas = [{ id: 'F1', nombre: 'Bocadillo', productoVinculadoId: 'BOC', modoVenta: 'AL_MOMENTO' }, { id: 'F2', nombre: 'Tarta', productoVinculadoId: 'TAR' }];
  const c = M.conflictoFichaINV13;
  check('P3 otra ficha al momento del mismo producto: no se puede tener una segunda', c(fichas, null, 'BOC', 'FABRICADO') === 'La ficha «Bocadillo» de este producto se prepara al momento. Un producto así solo puede tener una ficha.');
  check('P3b poner al momento un producto que ya tiene otra ficha', c(fichas, null, 'TAR', 'AL_MOMENTO') === 'La ficha «Tarta» ya es de este producto. Un producto que se prepara al momento solo puede tener una ficha.');
  check('P3c la misma ficha no choca consigo misma; dos fichas «se fabrica antes» del mismo producto siguen valiendo',
    c(fichas, 'F1', 'BOC', 'AL_MOMENTO') === null && c(fichas, null, 'TAR', 'FABRICADO') === null && c(fichas, null, '', 'AL_MOMENTO') === null);

  const err = (message, details) => M.mensajeErrorRecetaINV13({ message, details }, { producto: nombreProducto, ficha: (id) => (id === 'F9' ? 'Bocadillo viejo' : undefined) });
  check('P4 mensajes de error con palabras', err('receta_no_autorizada') === 'Solo el Propietario o el Encargado de este local pueden cambiar las recetas al momento.'
    && err('componentes_invalidos') === 'Revisa los ingredientes: elige al menos uno del catálogo y no más de 50.'
    && err('cantidad_invalida') === 'Revisa las cantidades: cada ingrediente del catálogo necesita una cantidad mayor que 0.'
    && err('rendimiento_invalido') === 'Revisa el rendimiento: debe ser mayor que 0.'
    && err('receta_circular') === 'El producto no puede ser ingrediente de sí mismo.'
    && err('ingrediente_repetido') === 'Hay un ingrediente repetido: déjalo en una sola línea.'
    && err('interruptor_no_autorizado') === 'Solo el Propietario puede encender o apagar las recetas al vender.'
    && err('stock_espacial_no_soportado') === 'Este local lleva el stock por espacios: las recetas al vender todavía no funcionan con él.'
    && err('Failed to fetch') === 'No se pudo guardar en el servidor. Revisa la conexión y vuelve a intentarlo.');
  check('P4b los errores con detalle nombran el producto o la ficha, nunca su identificador',
    err('ingrediente_al_momento', 'PAN') === '«Pan» también se prepara al momento y no puede ir dentro de otra receta al momento. Cambia su ficha a «Se fabrica antes».'
    && err('producto_es_ingrediente', 'DES') === 'Este producto es ingrediente de «Desayuno», que se prepara al momento. Solo puede haber un nivel: cambia una de las dos fichas a «Se fabrica antes».'
    && err('producto_con_otra_receta', 'F9') === 'Este producto ya se prepara al momento con la ficha «Bocadillo viejo». Cambia o borra esa ficha antes.'
    && err('producto_con_otra_receta', 'F-desconocida') === 'Este producto ya se prepara al momento con otra ficha. Cambia o borra esa ficha antes.'
    && err('ingrediente_al_momento', 'ZZZ') === 'Un ingrediente también se prepara al momento y no puede ir dentro de otra receta al momento. Cambia su ficha a «Se fabrica antes».',
  [err('ingrediente_al_momento', 'PAN'), err('producto_con_otra_receta', 'F-desconocida')]);
  check('P4c una cantidad por venta que no se puede contar dice qué ingrediente y cómo arreglarlo (paso 3)',
    err('cantidad_indivisible', 'PAN') === 'Con esta receta cada venta gastaría una cantidad de «Pan» que no se puede contar (se cuenta en unidades enteras o con pocos decimales). Cambia la cantidad o el rendimiento, o pon la ficha en «Se fabrica antes».'
    && err('cantidad_indivisible', 'ZZZ') === 'Con esta receta cada venta gastaría una cantidad de un ingrediente que no se puede contar (se cuenta en unidades enteras o con pocos decimales). Cambia la cantidad o el rendimiento, o pon la ficha en «Se fabrica antes».',
  [err('cantidad_indivisible', 'PAN'), err('cantidad_indivisible', 'ZZZ')]);

  const t = M.textoRecetaGuardadaINV13;
  check('P5 aviso al guardar', t({ producto: 'Bocadillo de jamón', activo: true, sinStock: [] }) === 'Ficha guardada: al vender «Bocadillo de jamón» bajarán sus ingredientes.'
    && t({ producto: 'Bocadillo de jamón', activo: false, sinStock: [] }) === 'Ficha guardada: al vender «Bocadillo de jamón» bajarán sus ingredientes cuando se enciendan las recetas en este local.'
    && t({ producto: 'Bocadillo de jamón', activo: true, sinStock: ['Tomate', 'Lechuga'] }) === 'Ficha guardada: al vender «Bocadillo de jamón» bajarán sus ingredientes. Sin stock en este local: Tomate, Lechuga. Al vender se apuntarán como faltantes.',
  t({ producto: 'Bocadillo de jamón', activo: true, sinStock: ['Tomate', 'Lechuga'] }));

  const e = M.estadoRecetaFichaINV13;
  const fAl = { id: 'F1', productoVinculadoId: 'BOC', modoVenta: 'AL_MOMENTO' };
  check('P6 estado de la ficha en la lista', e({ id: 'F2', productoVinculadoId: 'BOC' }, []) === null && e({ ...fAl, productoVinculadoId: '' }, []) === null
    && e(fAl, null) === 'al_momento' && e(fAl, [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'AL_MOMENTO' }]) === 'al_momento'
    && e(fAl, []) === 'pendiente' && e(fAl, [{ producto_id: 'BOC', ficha_id: 'F7', modo: 'AL_MOMENTO' }]) === 'pendiente'
    && e(fAl, [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'FABRICADO' }]) === 'pendiente');
  check('P7 el modo al momento se llama igual que en el servidor', M.MODO_AL_MOMENTO_INV13 === 'AL_MOMENTO');
}

// ---------- cliente falso que se comporta como el servidor ----------
function clienteFalso({ activo = false, recetas = [], errores = {}, falloLectura = false } = {}) {
  const llamadas = [];
  const estado = { activo, recetas: recetas.map((r) => ({ ...r })), errores };
  const consulta = (tabla) => {
    const q = { filtros: {} };
    const filas = () => {
      if (falloLectura) return { data: null, error: { message: 'Failed to fetch' } };
      if (tabla === 'inv13_recetas_local') return { data: [{ activo: estado.activo }], error: null };
      return { data: estado.recetas.filter((r) => Object.entries(q.filtros).every(([k, v]) => k === 'empresa_id' || k === 'local_id' || r[k] === v)).map((r) => ({ ...r })), error: null };
    };
    Object.assign(q, {
      select: () => q, eq: (k, v) => { q.filtros[k] = v; return q; }, order: () => q,
      maybeSingle: () => { const r = filas(); return Promise.resolve(r.error ? r : { data: r.data[0] || null, error: null }); },
      then: (ok, ko) => Promise.resolve(filas()).then(ok, ko),
    });
    return q;
  };
  const rpc = (nombre, params) => {
    llamadas.push({ rpc: nombre, params });
    const fallo = estado.errores[nombre];
    if (fallo) return Promise.resolve({ data: null, error: fallo });
    if (nombre === 'inv13_guardar_receta') {
      const previa = estado.recetas.find((r) => r.producto_id === params.p_producto_id);
      const version = previa ? previa.version + 1 : 1;
      estado.recetas = estado.recetas.filter((r) => r !== previa).concat([{ producto_id: params.p_producto_id, ficha_id: params.p_ficha_id, modo: params.p_modo, version }]);
      const sinStock = params.p_componentes.map((c) => c.productoId).filter((id) => id === 'TOMATE');
      return Promise.resolve({ data: { ok: true, replayed: false, version, sinStock }, error: null });
    }
    if (nombre === 'inv13_borrar_receta') {
      const antes = estado.recetas.length;
      estado.recetas = estado.recetas.filter((r) => r.producto_id !== params.p_producto_id);
      return Promise.resolve({ data: { ok: true, borrada: estado.recetas.length < antes }, error: null });
    }
    if (nombre === 'inv13_activar_recetas') { estado.activo = params.p_activo; return Promise.resolve({ data: { ok: true, activo: params.p_activo }, error: null }); }
    return Promise.resolve({ data: null, error: { message: 'rpc_desconocida' } });
  };
  return { llamadas, estado, from: (tabla) => { llamadas.push({ from: tabla }); return consulta(tabla); }, rpc };
}

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const boton = (cont, texto) => [...cont.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const clic = async (b) => { if (!b) throw new Error('no hay botón'); await act(async () => { b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await esperar(); await esperar(); };
const escribir = async (input, valor) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, valor);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};
const elegir = async (select, valor) => {
  if (select && select.getAttribute('role') === 'combobox') {
    // Selector único: se escribe el nombre y se pulsa la opción, como haría una persona.
    const p = PRODUCTOS.find((x) => x.id === valor);
    await act(async () => {
      select.focus();
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(select, p.nombre);
      select.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    const op = [...select.closest('.la-selector-producto').querySelectorAll('[role="option"]')].find((o) => o.firstElementChild?.textContent === p.nombre);
    await act(async () => {
      op.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      op.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    return;
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set.call(select, valor);
    select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
};
const campo = (raiz, etiqueta) => {
  const l = [...raiz.querySelectorAll('label')].find((x) => x.firstElementChild && x.firstElementChild.textContent === etiqueta);
  return l ? l.querySelector('input, select') : null;
};
const radio = (cont, valor) => cont.querySelector(`input[type="radio"][name="modoVentaINV13"][value="${valor}"]`);

async function montarFichas({ nube = true, cliente = clienteFalso(), fichas = [], esPropietario = true, empresaId = 'E1', localActivoId = 'L1' } = {}) {
  dom.window.__nubeActiva = nube;
  dom.window.getSupabaseClient = async () => cliente;
  const registro = { add: [], update: [], del: [], producto: [] };
  const props = {
    fichasCosto: fichas, productos: PRODUCTOS, empresaId, localActivoId, esPropietario,
    addFichaCosto: (d) => registro.add.push(d), updateFichaCosto: (id, d) => registro.update.push({ id, d }), deleteFichaCosto: (id) => registro.del.push(id),
    updateProducto: (id, d) => registro.producto.push({ id, d }), addProducto: () => null,
  };
  const cont = document.createElement('div'); document.body.appendChild(cont);
  const root = createRoot(cont);
  await act(async () => { root.render(React.createElement(M.FichasCosto, props)); });
  await esperar(); await esperar();
  return { cont, root, registro, cliente };
}
async function nuevaFicha(cont, { nombre = 'Bocadillo', producto = 'BOC', lineas = [['PAN', '1'], ['JAMON', '0.1']] } = {}) {
  await clic(boton(cont, 'Nueva receta'));
  await escribir(campo(cont, 'Nombre del producto / receta'), nombre);
  if (producto) await elegir(campo(cont, '¿A qué producto del catálogo corresponde?'), producto);
  for (const [id, cant] of lineas) {
    await clic(boton(cont, '+ Añadir ingrediente / insumo'));
    const tarjetas = [...cont.querySelectorAll('span')].filter((s) => /^Ingrediente \d+$/.test(s.textContent.trim()));
    const tarjeta = tarjetas.at(-1).closest('.la-ui-card');
    if (id) await elegir(campo(tarjeta, 'Elegir del catálogo (recomendado)'), id);
    else await escribir(campo(tarjeta, 'Nombre del ingrediente'), 'Sal');
    await escribir(campo(tarjeta, 'Cantidad'), cant);
  }
}
const FICHA_AL = { id: 'F1', nombre: 'Bocadillo', seccion: 'Bocadillos', productoVinculadoId: 'BOC', modoVenta: 'AL_MOMENTO', rendimiento: 1,
  componentes: [{ productoId: 'PAN', nombre: 'Pan', unidad: 'unidad', cantidad: 1, costoUnitario: 0.3, unidadEntrada: 'nativa' }], margenObjetivo: 70, iva: 10 };

// R1 modo local: sin elección «Al vender», se guarda como siempre y no se llama al servidor.
{
  const c = clienteFalso();
  const { cont, root, registro } = await montarFichas({ nube: false, cliente: c });
  await nuevaFicha(cont);
  check('R1 modo local: no aparece «Al vender este producto» ni el interruptor', !cont.textContent.includes('Al vender este producto') && !cont.textContent.includes('Recetas al vender') && !radio(cont, 'AL_MOMENTO'));
  await clic(boton(cont, 'Guardar receta'));
  check('R1b modo local: la ficha se guarda en el equipo «Se fabrica antes» sin tocar el servidor',
    registro.add.length === 1 && registro.add[0].modoVenta === 'FABRICADO' && c.llamadas.length === 0, JSON.stringify([registro.add, c.llamadas]));
  await act(async () => root.unmount());
}
// R2 interruptor: el Encargado solo ve el estado.
{
  const c = clienteFalso({ activo: false });
  const { cont, root } = await montarFichas({ cliente: c, esPropietario: false });
  const txt = cont.textContent;
  check('R2 Encargado: ve que las recetas están apagadas y quién puede encenderlas',
    txt.includes('Recetas al vender') && txt.includes('Apagadas') && txt.includes('Al vender baja siempre el propio producto, aunque su ficha diga «Se prepara al momento».')
    && txt.includes('Solo el Propietario puede encenderlas o apagarlas.') && !boton(cont, 'Encender en este local'), txt);
  check('R2b lee el interruptor y las recetas de este local', c.llamadas.some((l) => l.from === 'inv13_recetas_local') && c.llamadas.some((l) => l.from === 'inv13_recetas'));
  await act(async () => root.unmount());
}
// R3 interruptor: el Propietario lo enciende y lo apaga.
{
  const c = clienteFalso({ activo: false });
  const { cont, root } = await montarFichas({ cliente: c });
  await clic(boton(cont, 'Encender en este local'));
  const enc = c.llamadas.find((l) => l.rpc === 'inv13_activar_recetas');
  check('R3 Propietario: encender llama al servidor con su local', enc && enc.params.p_empresa_id === 'E1' && enc.params.p_local_id === 'L1' && enc.params.p_activo === true, JSON.stringify(enc));
  check('R3b se ve encendido y el botón pasa a «Apagar en este local»', cont.textContent.includes('Encendidas')
    && cont.textContent.includes('Al vender un producto cuya ficha dice «Se prepara al momento», bajan sus ingredientes en vez del producto.') && !!boton(cont, 'Apagar en este local'), cont.textContent);
  await clic(boton(cont, 'Apagar en este local'));
  check('R3c apagar', c.llamadas.filter((l) => l.rpc === 'inv13_activar_recetas').at(-1).params.p_activo === false && cont.textContent.includes('Apagadas'));
  await act(async () => root.unmount());
}
// R4 interruptor: errores.
{
  const c = clienteFalso({ activo: false, errores: { inv13_activar_recetas: { message: 'stock_espacial_no_soportado' } } });
  const { cont, root } = await montarFichas({ cliente: c });
  await clic(boton(cont, 'Encender en este local'));
  const alerta = [...cont.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
  check('R4 un local con stock por espacios no se puede encender y se explica', alerta.includes('Este local lleva el stock por espacios: las recetas al vender todavía no funcionan con él.') && cont.textContent.includes('Apagadas'), alerta);
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ falloLectura: true });
  const { cont, root } = await montarFichas({ cliente: c });
  check('R4b si no se puede leer, lo dice y deja reintentar', cont.textContent.includes('No se pudo comprobar si las recetas al vender están encendidas.') && !!boton(cont, 'Reintentar'), cont.textContent);
  await act(async () => root.unmount());
}
// R5 ficha nueva al momento: va al servidor y luego al equipo con el mismo identificador.
{
  const c = clienteFalso({ activo: true });
  const { cont, root, registro } = await montarFichas({ cliente: c });
  await nuevaFicha(cont, { lineas: [['PAN', '1'], ['JAMON', '0.1'], ['TOMATE', '0.05'], [null, '1']] });
  check('R5 con producto elegido aparece «Al vender este producto» y empieza en «Se fabrica antes»',
    cont.textContent.includes('Al vender este producto') && radio(cont, 'FABRICADO')?.checked === true && radio(cont, 'AL_MOMENTO')?.checked === false
    && cont.textContent.includes('Baja el propio producto. Sus ingredientes salen al registrar la producción.')
    && cont.textContent.includes('Bajan sus ingredientes, no el producto: bocadillos, cafés, desayunos…'), cont.textContent.slice(0, 400));
  await clic(radio(cont, 'AL_MOMENTO'));
  check('R5b al momento avisa de que lo escrito a mano no baja stock', radio(cont, 'AL_MOMENTO').checked && cont.textContent.includes('Los ingredientes escritos a mano no bajan stock al vender.'));
  await clic(boton(cont, 'Guardar receta'));
  const g = c.llamadas.find((l) => l.rpc === 'inv13_guardar_receta');
  check('R5c se guarda la receta en el servidor con los ingredientes del catálogo',
    g && g.params.p_empresa_id === 'E1' && g.params.p_local_id === 'L1' && g.params.p_producto_id === 'BOC' && g.params.p_modo === 'AL_MOMENTO' && g.params.p_rendimiento === 1
    && JSON.stringify(g.params.p_componentes) === JSON.stringify([{ productoId: 'PAN', cantidad: 1 }, { productoId: 'JAMON', cantidad: 0.1 }, { productoId: 'TOMATE', cantidad: 0.05 }]), JSON.stringify(g));
  check('R5d la ficha se guarda en el equipo con el mismo identificador, al momento y con su versión',
    registro.add.length === 1 && registro.add[0].id === g.params.p_ficha_id && !!g.params.p_ficha_id && registro.add[0].modoVenta === 'AL_MOMENTO' && registro.add[0].recetaVersion === 1, JSON.stringify(registro.add));
  const estado = [...cont.querySelectorAll('[role="status"]')].map((a) => a.textContent);
  check('R5e avisa de lo que pasará al vender y de lo que no tiene stock',
    estado.includes('Ficha guardada: al vender «Bocadillo de jamón» bajarán sus ingredientes. Sin stock en este local: Tomate. Al vender se apuntarán como faltantes.'), estado);
  await act(async () => root.unmount());
}
// R6 el servidor no acepta: no se guarda y el formulario se queda.
{
  const c = clienteFalso({ activo: true, errores: { inv13_guardar_receta: { message: 'ingrediente_al_momento', details: 'PAN' } } });
  const { cont, root, registro } = await montarFichas({ cliente: c });
  await nuevaFicha(cont);
  await clic(radio(cont, 'AL_MOMENTO'));
  await clic(boton(cont, 'Guardar receta'));
  const alerta = [...cont.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
  check('R6 error del servidor con palabras; la ficha no se guarda y el formulario sigue abierto',
    alerta.includes('«Pan» también se prepara al momento y no puede ir dentro de otra receta al momento. Cambia su ficha a «Se fabrica antes».')
    && registro.add.length === 0 && campo(cont, 'Nombre del producto / receta')?.value === 'Bocadillo' && radio(cont, 'AL_MOMENTO').checked, JSON.stringify([alerta, registro.add]));
  await act(async () => root.unmount());
}
// R7 «Se fabrica antes» con la nube: no va al servidor, igual que antes.
{
  const c = clienteFalso({ activo: true });
  const { cont, root, registro } = await montarFichas({ cliente: c });
  await nuevaFicha(cont);
  await clic(boton(cont, 'Guardar receta'));
  check('R7 una ficha «Se fabrica antes» se guarda en el equipo sin llamar al servidor',
    registro.add.length === 1 && registro.add[0].modoVenta === 'FABRICADO' && !c.llamadas.some((l) => l.rpc), JSON.stringify(c.llamadas));
  await act(async () => root.unmount());
}
// R8 comprobaciones antes de llamar al servidor.
{
  const c = clienteFalso({ activo: false });
  const { cont, root, registro } = await montarFichas({ cliente: c });
  await nuevaFicha(cont, { lineas: [[null, '1']] });
  await clic(radio(cont, 'AL_MOMENTO'));
  check('R8 con las recetas apagadas, la elección lo avisa', cont.textContent.includes('Las recetas al vender están apagadas en este local: hasta que el Propietario las encienda, al vender bajará el propio producto.'));
  await clic(boton(cont, 'Guardar receta'));
  const alerta = [...cont.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
  check('R8b al momento sin ingredientes del catálogo no se envía', alerta.includes('Para que se prepare al momento, elige al menos un ingrediente del catálogo.') && !c.llamadas.some((l) => l.rpc) && registro.add.length === 0, alerta);
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ activo: true, recetas: [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'AL_MOMENTO', version: 1 }] });
  const { cont, root, registro } = await montarFichas({ cliente: c, fichas: [FICHA_AL] });
  await nuevaFicha(cont, { nombre: 'Bocadillo 2' });
  await clic(boton(cont, 'Guardar receta'));
  const alerta = [...cont.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
  check('R8c una segunda ficha de un producto que se prepara al momento no se guarda', alerta.includes('La ficha «Bocadillo» de este producto se prepara al momento. Un producto así solo puede tener una ficha.') && registro.add.length === 0 && !c.llamadas.some((l) => l.rpc), alerta);
  await act(async () => root.unmount());
}
{
  const c = clienteFalso();
  const { cont, root, registro } = await montarFichas({ nube: false, cliente: c, fichas: [FICHA_AL] });
  await clic(boton(cont, 'Editar'));
  await clic(boton(cont, 'Guardar cambios'));
  const alerta = [...cont.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
  check('R8d modo local: una ficha al momento no se puede guardar', alerta.includes('Las recetas al momento necesitan la nube: en el modo local no se pueden guardar.') && registro.update.length === 0, alerta);
  await act(async () => root.unmount());
}
// R9 lista: insignias.
{
  const c = clienteFalso({ activo: true, recetas: [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'AL_MOMENTO', version: 2 }] });
  const fichas = [FICHA_AL, { ...FICHA_AL, id: 'F2', nombre: 'Desayuno', productoVinculadoId: 'DES' }, { ...FICHA_AL, id: 'F3', nombre: 'Tostada', productoVinculadoId: '', modoVenta: 'FABRICADO' }];
  const { cont, root } = await montarFichas({ cliente: c, fichas });
  const tarjeta = (n) => [...cont.querySelectorAll('.la-ui-card')].find((t) => t.querySelector('div')?.textContent.startsWith(n) && !!t.querySelector('button[aria-label="Eliminar receta"]'));
  const t1 = tarjeta('Bocadillo')?.textContent || '', t2 = tarjeta('Desayuno')?.textContent || '', t3 = tarjeta('Tostada')?.textContent || '';
  check('R9 la ficha guardada en el servidor dice «Se prepara al momento»', t1.includes('Se prepara al momento') && !t1.includes('Pendiente de guardar'), t1);
  check('R9b la que no está en el servidor avisa de que falta guardarla', t2.includes('Se prepara al momento') && t2.includes('Pendiente de guardar en el servidor: ábrela y pulsa «Guardar cambios».'), t2);
  check('R9c una ficha «Se fabrica antes» no lleva insignia', !t3.includes('Se prepara al momento') && !t3.includes('Pendiente de guardar'), t3);
  await act(async () => root.unmount());
}
// R10 pasar de al momento a «Se fabrica antes» quita la receta del servidor.
{
  const c = clienteFalso({ activo: true, recetas: [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'AL_MOMENTO', version: 1 }] });
  const { cont, root, registro } = await montarFichas({ cliente: c, fichas: [FICHA_AL] });
  await clic(boton(cont, 'Editar'));
  check('R10 al editar, la ficha abre en «Se prepara al momento»', radio(cont, 'AL_MOMENTO')?.checked === true);
  await clic(radio(cont, 'FABRICADO'));
  await clic(boton(cont, 'Guardar cambios'));
  const b = c.llamadas.find((l) => l.rpc === 'inv13_borrar_receta');
  check('R10b se quita la receta del servidor y la ficha queda «Se fabrica antes»',
    b && b.params.p_producto_id === 'BOC' && b.params.p_empresa_id === 'E1' && b.params.p_local_id === 'L1' && !c.llamadas.some((l) => l.rpc === 'inv13_guardar_receta')
    && registro.update.length === 1 && registro.update[0].id === 'F1' && registro.update[0].d.modoVenta === 'FABRICADO', JSON.stringify([c.llamadas.filter((l) => l.rpc), registro.update]));
  await act(async () => root.unmount());
}
// R11 cambiar el producto: se guarda la nueva y se quita la anterior (en ese orden).
{
  const c = clienteFalso({ activo: true, recetas: [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'AL_MOMENTO', version: 1 }] });
  const { cont, root, registro } = await montarFichas({ cliente: c, fichas: [FICHA_AL] });
  await clic(boton(cont, 'Editar'));
  await elegir(campo(cont, '¿A qué producto del catálogo corresponde?'), 'DES');
  await clic(boton(cont, 'Guardar cambios'));
  const rpcs = c.llamadas.filter((l) => l.rpc);
  check('R11 cambia el producto: primero guarda «Desayuno», después quita «Bocadillo de jamón»',
    rpcs.length === 2 && rpcs[0].rpc === 'inv13_guardar_receta' && rpcs[0].params.p_producto_id === 'DES' && rpcs[0].params.p_ficha_id === 'F1'
    && rpcs[1].rpc === 'inv13_borrar_receta' && rpcs[1].params.p_producto_id === 'BOC' && registro.update.length === 1 && registro.update[0].d.productoVinculadoId === 'DES', JSON.stringify(rpcs));
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ activo: true, recetas: [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'AL_MOMENTO', version: 1 }], errores: { inv13_borrar_receta: { message: 'Failed to fetch' } } });
  const { cont, root, registro } = await montarFichas({ cliente: c, fichas: [FICHA_AL] });
  await clic(boton(cont, 'Editar'));
  await elegir(campo(cont, '¿A qué producto del catálogo corresponde?'), 'DES');
  await clic(boton(cont, 'Guardar cambios'));
  const alerta = [...cont.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
  check('R11b si no se puede quitar la anterior, no se guarda en el equipo y se puede repetir',
    registro.update.length === 0 && alerta.includes('No se pudo quitar la receta anterior de «Bocadillo de jamón» del servidor. Revisa la conexión y vuelve a pulsar «Guardar cambios».') && !!boton(cont, 'Guardar cambios'), JSON.stringify([alerta, registro.update]));
  await act(async () => root.unmount());
}
// R12 una receta de otra ficha no se toca.
{
  const c = clienteFalso({ activo: true, recetas: [{ producto_id: 'BOC', ficha_id: 'F7', modo: 'AL_MOMENTO', version: 3 }] });
  const { cont, root, registro } = await montarFichas({ cliente: c, fichas: [FICHA_AL] });
  await clic(boton(cont, 'Editar'));
  await clic(radio(cont, 'FABRICADO'));
  await clic(boton(cont, 'Guardar cambios'));
  check('R12 si la receta del servidor es de otra ficha, no se borra', !c.llamadas.some((l) => l.rpc === 'inv13_borrar_receta') && registro.update.length === 1 && c.estado.recetas.length === 1);
  await act(async () => root.unmount());
}
// R13 borrar una ficha al momento.
{
  const c = clienteFalso({ activo: true, recetas: [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'AL_MOMENTO', version: 1 }] });
  const { cont, root, registro } = await montarFichas({ cliente: c, fichas: [FICHA_AL] });
  await clic(cont.querySelector('button[aria-label="Eliminar receta"]'));
  check('R13 la confirmación dice qué pasará al vender', cont.textContent.includes('Al vender «Bocadillo de jamón» volverá a bajar el propio producto.'), cont.textContent.slice(0, 500));
  await clic(boton(cont, 'Sí, eliminar'));
  const b = c.llamadas.find((l) => l.rpc === 'inv13_borrar_receta');
  check('R13b se quita la receta del servidor y después la ficha', b && b.params.p_producto_id === 'BOC' && registro.del.length === 1 && registro.del[0] === 'F1', JSON.stringify([b, registro.del]));
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ activo: true, recetas: [{ producto_id: 'BOC', ficha_id: 'F1', modo: 'AL_MOMENTO', version: 1 }], errores: { inv13_borrar_receta: { message: 'receta_no_autorizada' } } });
  const { cont, root, registro } = await montarFichas({ cliente: c, fichas: [FICHA_AL] });
  await clic(cont.querySelector('button[aria-label="Eliminar receta"]'));
  await clic(boton(cont, 'Sí, eliminar'));
  const alerta = [...cont.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
  check('R13c si el servidor no deja, la ficha no se borra y se explica', registro.del.length === 0 && alerta.includes('Solo el Propietario o el Encargado de este local pueden cambiar las recetas al momento.') && !!boton(cont, 'Sí, eliminar'), alerta);
  await act(async () => root.unmount());
}
{
  const c = clienteFalso({ activo: true });
  const { cont, root, registro } = await montarFichas({ cliente: c, fichas: [{ ...FICHA_AL, modoVenta: 'FABRICADO' }] });
  await clic(cont.querySelector('button[aria-label="Eliminar receta"]'));
  await clic(boton(cont, 'Sí, eliminar'));
  check('R13d borrar una ficha «Se fabrica antes» no llama al servidor', registro.del.length === 1 && !c.llamadas.some((l) => l.rpc));
  await act(async () => root.unmount());
}

console.log(fallos ? `\nINV13_FICHAS_UI=FAIL (${fallos})` : '\nINV13_FICHAS_UI=PASS');
process.exit(fallos ? 1 : 0);

/**
 * Aviso cuando el servidor rechaza un guardado de productos (auditoría de Productos, 22/12/2026).
 *
 *   node tests/rediseno/productos-rechazo-aviso-contract.mjs
 *
 * Hallazgo: si abc_productos_guardar_lista rechazaba el cambio por conflicto
 * (abc_productos_conflicto_campo:<id>:<campo>…), la pantalla seguía mostrando el valor nuevo
 * y el aviso rojo decía «Comprueba tu conexión o reintenta», aunque reintentar no lo arregla.
 *
 * Qué se fija:
 *   1. index-storage-bootstrap.js devuelve rechazoProductos {tipo, productoId, campo} cuando el
 *      servidor rechaza por conflicto, sin perder el cambio (sigue pendiente en este equipo).
 *   2. Un corte de red o un rechazo por permisos no se presenta como rechazo de conflicto.
 *   3. window.__descartarCambiosProductos() vuelve a la lista del servidor: la copia local queda
 *      igual que la nube, sin cola, sin base ni intención de venta pendientes, y avisa con
 *      «productos-descartados».
 *   4. La pantalla (fuente.js y su copia de recuperación) traduce el rechazo a un texto claro
 *      con el nombre del producto y ofrece «Descartar mi cambio», que recarga la página.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const codigo = await readFile('index-storage-bootstrap.js', 'utf8');
const autoridad = await readFile('server-authority-storage-bridge.js', 'utf8');
const bundle = await readFile('fuente.js', 'utf8');
const recuperado = await readFile('source-recovery/fuente-recuperado.js', 'utf8');
const index = await readFile('index.html', 'utf8');

let fallos = 0;
async function caso(nombre, fn) {
  try { await fn(); console.log(`[OK]   ${nombre}`); }
  catch (e) { fallos++; console.log(`[FAIL] ${nombre} — ${e && e.message}`); }
}

const nube = [{ id: 'p1', empresaId: 'E', localId: 'L', nombre: 'Agua', precioVenta: 0.99, stock: 155 }];
const textoNube = JSON.stringify(nube);

function entorno(rpc, { leerRemoto = () => nube, errorLectura = null } = {}) {
  const datos = new Map([['almacen:productos', textoNube]]);
  const localStorage = {
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => datos.set(k, String(v)),
    removeItem: (k) => datos.delete(k),
    key: (i) => [...datos.keys()][i] ?? null,
    get length() { return datos.size; },
  };
  const el = { style: {} };
  const document = { getElementById: () => el, createElement: () => ({ style: {} }), body: { appendChild() {} } };
  const eventos = [];
  const window = {
    dispatchEvent(ev) { eventos.push(ev); },
    crypto: { randomUUID: () => 'id-de-prueba' },
    __empresaActivaIdParaContexto: 'E',
    __localActivoIdParaContexto: 'L',
  };
  const cliente = {
    rpc,
    from() {
      const consulta = {
        select() { return consulta; },
        eq() { return consulta; },
        maybeSingle: async () => (errorLectura ? { data: null, error: errorLectura } : { data: { value: leerRemoto() }, error: null }),
        upsert: async () => { throw new Error('no debe subir directo'); },
      };
      return consulta;
    },
  };
  vm.runInNewContext(codigo, {
    window, localStorage, document,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 0; }, clearTimeout() {}, console, Promise, JSON, Date, Math,
  }, { filename: 'index-storage-bootstrap.js' });
  vm.runInNewContext(autoridad, { window, localStorage, console, setInterval() { throw new Error('x'); } }, { filename: 'server-authority-storage-bridge.js' });
  window.__nubeActiva = true;
  window.__nubeCliente = cliente;
  return { window, datos, eventos };
}
const conflicto = (msg) => async () => ({ data: null, error: { code: 'P0001', message: msg } });
const editado = [{ ...nube[0], precioVenta: 1, stockMinimoPisoVenta: '' }];

await caso('1. un conflicto de campo devuelve producto y campo, y el cambio sigue pendiente', async () => {
  const e = entorno(conflicto('abc_productos_conflicto_campo:p1:stockMinimoPisoVenta'));
  const r = await e.window.storage.set('productos', JSON.stringify(editado), false, { venta: editado });
  assert.deepEqual({ ...r.rechazoProductos }, { tipo: 'campo', productoId: 'p1', campo: 'stockMinimoPisoVenta' });
  assert.equal(r.pendienteSincronizacion, true);
  assert.deepEqual(JSON.parse(e.datos.get('almacen__pendientes')), ['productos']);
  assert.equal(e.datos.get('almacen:productos'), JSON.stringify(editado));
});

await caso('1b. un alta repetida y un cambio de contexto también se describen', async () => {
  const e1 = entorno(conflicto('abc_productos_conflicto_alta:p9'));
  const r1 = await e1.window.storage.set('productos', JSON.stringify(editado), false, {});
  assert.deepEqual({ ...r1.rechazoProductos }, { tipo: 'alta', productoId: 'p9', campo: null });
  const e2 = entorno(conflicto('abc_productos_cambio_contexto_no_admitido:p1'));
  const r2 = await e2.window.storage.set('productos', JSON.stringify(editado), false, {});
  assert.deepEqual({ ...r2.rechazoProductos }, { tipo: 'contexto', productoId: 'p1', campo: null });
});

await caso('2. un corte de red no es un rechazo de conflicto', async () => {
  const e = entorno(async () => ({ data: null, error: { code: 'NETWORK', message: 'sin red' } }));
  const r = await e.window.storage.set('productos', JSON.stringify(editado), false, {});
  assert.equal(r.rechazoProductos ?? null, null);
  assert.equal(r.pendienteSincronizacion, true);
});

await caso('2b. un rechazo por permisos no es un rechazo de conflicto', async () => {
  const e = entorno(async () => ({ data: null, error: { code: '42501', message: 'abc_productos_no_autorizado' } }));
  const r = await e.window.storage.set('productos', JSON.stringify(editado), false, {});
  assert.equal(r.rechazoProductos ?? null, null);
});

await caso('3. descartar vuelve a la lista del servidor sin dejar nada en cola', async () => {
  const e = entorno(conflicto('abc_productos_conflicto_campo:p1:stockMinimoPisoVenta'));
  await e.window.storage.set('productos', JSON.stringify(editado), false, { venta: editado });
  assert.equal(typeof e.window.__descartarCambiosProductos, 'function');
  const r = await e.window.__descartarCambiosProductos();
  assert.equal(r.ok, true);
  assert.equal(e.datos.get('almacen:productos'), textoNube);
  assert.equal(JSON.parse(e.datos.get('almacen__pendientes') || '[]').includes('productos'), false);
  assert.equal(e.datos.has('almacen__productos_base_pendiente_p3c'), false);
  assert.equal(e.datos.has('almacen__productos_venta_pendiente_p3c'), false);
  const ev = e.eventos.find((x) => x.type === 'productos-descartados');
  assert.ok(ev, 'avisa con productos-descartados');
  assert.equal(JSON.stringify(ev.detail.lista), textoNube);
});

await caso('3b. si no se puede leer el servidor, no se descarta nada', async () => {
  const e = entorno(conflicto('abc_productos_conflicto_campo:p1:precioVenta'), { errorLectura: { message: 'sin red' } });
  await e.window.storage.set('productos', JSON.stringify(editado), false, { venta: editado });
  const r = await e.window.__descartarCambiosProductos();
  assert.equal(r.ok, false);
  assert.equal(e.datos.get('almacen:productos'), JSON.stringify(editado));
  assert.deepEqual(JSON.parse(e.datos.get('almacen__pendientes')), ['productos']);
});

await caso('4. la pantalla explica el rechazo y ofrece descartar (fuente y recuperación)', async () => {
  for (const [nombre, src] of [['fuente.js', bundle], ['fuente-recuperado.js', recuperado]]) {
    assert.match(src, /function textoRechazoProductosS4\(/, `${nombre}: falta textoRechazoProductosS4`);
    assert.match(src, /resultado\?\.rechazoProductos/, `${nombre}: saveKey no usa rechazoProductos`);
    assert.match(src, /"Descartar mi cambio"/, `${nombre}: falta el botón`);
    assert.match(src, /__descartarCambiosProductos/, `${nombre}: el botón no llama a descartar`);
    // Tras descartar se recarga: la lista vuelve del servidor con el filtrado por local de siempre.
    assert.match(src, /__descartarCambiosProductos\(\)[\s\S]{0,200}window\.location\.reload\(\)/, `${nombre}: no recarga tras descartar`);
    assert.match(src, /rechazo: e2\.detail\.rechazo \|\| null/, `${nombre}: el aviso no guarda el rechazo`);
  }
  // El texto, evaluado de verdad.
  const ini = bundle.indexOf('function textoRechazoProductosS4(');
  const fin = bundle.indexOf('\n}\n', ini) + 2;
  const textoRechazo = vm.runInNewContext(`(${bundle.slice(ini, fin)})`);
  const t1 = textoRechazo({ tipo: 'campo', productoId: 'p1', campo: 'stockMinimoPisoVenta' }, 'Agua');
  assert.match(t1, /«Agua»/);
  assert.match(t1, /stock mínimo en piso/);
  assert.doesNotMatch(t1, /stockMinimoPisoVenta|conexi/);
  const t2 = textoRechazo({ tipo: 'campo', productoId: 'p1', campo: 'campoRaro' }, '');
  assert.doesNotMatch(t2, /campoRaro|undefined|«»/);
  assert.match(textoRechazo({ tipo: 'alta', productoId: 'p9', campo: null }, 'Nuevo'), /«Nuevo»/);
});

await caso('5. la marca de caché del puente de almacenamiento cambia', async () => {
  assert.match(index, /index-storage-bootstrap\.js\?v=(lst1-20261226|ap1a-20261226|qaf-20270101)/);
});

if (fallos) { console.log(`PRODUCTOS_RECHAZO_AVISO=FAIL (${fallos})`); process.exit(1); }
console.log('PRODUCTOS_RECHAZO_AVISO=PASS');

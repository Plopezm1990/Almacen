import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const codigo = await readFile("index-storage-bootstrap.js", "utf8");
const autoridad = await readFile("server-authority-storage-bridge.js", "utf8");
const controlAcceso = await readFile("edge-auth-patch.js", "utf8");
const puente = await readFile("ui-context-bridge.js", "utf8");
const bundle = await readFile("fuente.js", "utf8");
const recuperado = await readFile("source-recovery/fuente-recuperado.js", "utf8");
const migracionContextual = await readFile("supabase/migrations/20261029204415_abc_p3c_contexto_productos_production_fix.sql", "utf8");
const migracionAutoridadStock = await readFile("supabase/migrations/20261030130000_abc_p3c_stock_authority.sql", "utf8");
const migracionFastPath = await readFile("supabase/migrations/20261030143000_abc_p3c_stock_only_fast_path.sql", "utf8");
const base = [{ id: "p1", empresaId: "QA-EMP-A", localId: "QA-A1", nombre: "Agua", precioVenta: 1, costo: 0.4 }];
const textoBase = JSON.stringify(base);

// El cliente contextual y la base de datos deben publicar la misma firma.
assert.match(migracionContextual, /create or replace function public\.abc_productos_guardar_lista\([\s\S]*?p_venta jsonb,[\s\S]*?p_empresa_id text,[\s\S]*?p_local_id text/s);
assert.match(migracionContextual, /pg_notify\('pgrst', 'reload schema'\)/);
for (const campo of [
  "stock",
  "stockPisoVenta",
  "stockMinimo",
  "stockMinimoPisoVenta",
  "_pm07BajoMinimo",
  "_pm07Servidor",
  "_pm07LocalOperable",
  "deficitPendiente"
]) {
  assert.match(migracionAutoridadStock, new RegExp(`'${campo}'`), `falta normalizar el campo derivado ${campo}`);
}
assert.match(migracionFastPath, /v_base_operativa/);
assert.match(migracionFastPath, /'empresaId', 'localId'/);
assert.match(migracionFastPath, /coalesce\(p_venta, '\[\]'::jsonb\) = '\[\]'::jsonb/);

function entorno(rpc, leerRemoto = () => base) {
  const datos = new Map([["almacen:productos", textoBase]]);
  const localStorage = {
    getItem: k => datos.has(k) ? datos.get(k) : null,
    setItem: (k, v) => datos.set(k, String(v)),
    removeItem: k => datos.delete(k),
    key: i => [...datos.keys()][i] ?? null,
    get length() { return datos.size; }
  };
  const el = { style: {} };
  const document = {
    getElementById: () => el,
    createElement: () => ({ style: {} }),
    body: { appendChild() {} }
  };
  const subidasDirectas = [];
  const eventos = [];
  const window = {
    dispatchEvent(ev) { eventos.push(ev); },
    crypto: { randomUUID: () => "id-de-prueba" },
    __empresaActivaIdParaContexto: "empresa-test",
    __localActivoIdParaContexto: "local-test"
  };
  const cliente = {
    rpc,
    from(tabla) {
      assert.equal(tabla, "almacen_kv");
      const consulta = {
        select() { return consulta; },
        eq() { return consulta; },
        maybeSingle: async () => ({ data: { value: leerRemoto() }, error: null }),
        upsert: async fila => { subidasDirectas.push(fila); return { error: null }; }
      };
      return consulta;
    }
  };
  vm.runInNewContext(codigo, {
    window, localStorage, document, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 0; }, clearTimeout() {}, console, Promise, JSON, Date, Math
  }, { filename: "index-storage-bootstrap.js" });
  vm.runInNewContext(autoridad, {
    window, localStorage, console, setInterval() { throw new Error("El puente debe instalarse de inmediato"); }
  }, { filename: "server-authority-storage-bridge.js" });
  window.__nubeActiva = true;
  window.__nubeCliente = cliente;
  return { window, datos, subidasDirectas, eventos };
}

// La barrera de acceso se carga después del puente de catálogo en la página.
// Debe transmitir las opciones P3c por todos los caminos permitidos.
assert.match(controlAcceso, /window\.storage\.set = async function \(key, value, shared, opcionesP3c\)/);
assert.equal([...controlAcceso.matchAll(/setOriginal\(key, value, shared, opcionesP3c\)/g)].length, 3);
for (const codigoUi of [bundle, recuperado]) {
  assert.match(codigoUi, /addEventListener\("productos-servidor-confirmados", onProductosServidor\)/);
  assert.match(codigoUi, /JSON\.stringify\(prev\) !== JSON\.stringify\(d3\.enviados\)/);
}

// El camino P3c envía referencia, lista y cambio humano en una única RPC.
{
  const llamadas = [];
  const e = entorno(async (nombre, args) => {
    llamadas.push({ nombre, args });
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: args.p_nuevo }, error: null };
  });
  const nuevo = [{ ...base[0], precioVenta: 1.5 }];
  const r = await e.window.storage.set("productos", JSON.stringify(nuevo), false, { venta: nuevo });
  assert.equal(r.catalogoYaSincronizado, true);
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].nombre, "abc_productos_guardar_lista");
  assert.equal(llamadas[0].args.p_empresa_id, "empresa-test");
  assert.equal(llamadas[0].args.p_local_id, "local-test");
  assert.equal(JSON.stringify(llamadas[0].args.p_base), textoBase);
  assert.equal(JSON.stringify(llamadas[0].args.p_nuevo), JSON.stringify(nuevo));
  assert.equal(JSON.stringify(llamadas[0].args.p_venta), JSON.stringify(nuevo));
  assert.equal(e.subidasDirectas.length, 0);
  assert.equal(e.datos.has("almacen__productos_base_pendiente_p3c"), false);
}

// Después de un guardado terminado, la siguiente edición usa la lista
// confirmada como base, incluidos los campos recibidos del otro dispositivo.
{
  const llamadas = [];
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    const confirmada = llamadas.length === 1
      ? [{ ...args.p_nuevo[0], costo: 0.7 }] : args.p_nuevo;
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: confirmada }, error: null };
  });
  const primero = [{ ...base[0], precioVenta: 1.5 }];
  await e.window.storage.set("productos", JSON.stringify(primero), false, { venta: primero });
  const segundo = [{ ...primero[0], costo: 0.7, nombre: "Agua nueva" }];
  await e.window.storage.set("productos", JSON.stringify(segundo), false, { venta: segundo });
  assert.equal(JSON.stringify(llamadas[1].p_base), JSON.stringify([{ ...primero[0], costo: 0.7 }]));
}

// Dos guardados del mismo dispositivo salen en fila. Si el segundo borrador
// nació mientras el primero subía, conserva la base original para que la RPC
// pueda detectar un conflicto en cualquier campo tocado durante esa espera.
{
  const llamadas = [];
  let resolverPrimera;
  let primeraEntró;
  const primeraEntróP = new Promise(resolve => { primeraEntró = resolve; });
  const e = entorno((nombre, args) => {
    llamadas.push(args);
    if (llamadas.length === 1) {
      primeraEntró();
      return new Promise(resolve => { resolverPrimera = resolve; });
    }
    return Promise.resolve({ data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: args.p_nuevo }, error: null });
  });
  const primero = [{ ...base[0], precioVenta: 1.5 }];
  const segundo = [{ ...primero[0], costo: 0.7 }];
  const p1 = e.window.storage.set("productos", JSON.stringify(primero), false, { venta: primero });
  await primeraEntróP;
  const p2 = e.window.storage.set("productos", JSON.stringify(segundo), false, {});
  resolverPrimera({ data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: primero }, error: null });
  await Promise.all([p1, p2]);
  assert.equal(llamadas.length, 2);
  assert.equal(JSON.stringify(llamadas[1].p_base), textoBase);
  assert.equal(e.subidasDirectas.length, 0);
}

// Dos dispositivos parten de la misma lista. El otro cambia el coste y este
// cambia el precio: el navegador adopta la fusión realmente confirmada.
{
  const remoto = [{ ...base[0], costo: 0.7 }];
  const fusion = [{ ...remoto[0], precioVenta: 1.5 }];
  const llamadas = [];
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: fusion }, error: null };
  });
  const nuevo = [{ ...base[0], precioVenta: 1.5 }];
  const r = await e.window.storage.set("productos", JSON.stringify(nuevo), false, { venta: nuevo });
  assert.equal(r.productosConfirmados, true);
  assert.equal(JSON.stringify(r.listaConfirmada), JSON.stringify(fusion));
  assert.equal(e.datos.get("almacen:productos"), JSON.stringify(fusion));
  assert.equal(e.datos.has("almacen__productos_base_pendiente_p3c"), false);
  assert.equal(e.eventos[0].type, "productos-servidor-confirmados");
  assert.equal(JSON.stringify(e.eventos[0].detail.confirmados), JSON.stringify(fusion));
  assert.equal(JSON.stringify(llamadas[0].p_base), textoBase);
  assert.equal(e.subidasDirectas.length, 0);
}

// Una instalación con la primera RPC solo devuelve contadores. La lectura
// posterior al guardado proporciona la lista fusionada.
{
  const fusion = [{ ...base[0], precioVenta: 1.5, costo: 0.7 }];
  const e = entorno(async () => ({ data: { ok: true, catalogo_ya_sincronizado: true }, error: null }), () => fusion);
  const nuevo = [{ ...base[0], precioVenta: 1.5 }];
  await e.window.storage.set("productos", JSON.stringify(nuevo), false, { venta: nuevo });
  assert.equal(e.datos.get("almacen:productos"), JSON.stringify(fusion));
  assert.equal(e.eventos[0].type, "productos-servidor-confirmados");
}

// Durante la primera subida hay otra edición local. No se reemplaza ese
// borrador ni se adelanta su base; la segunda RPC fusiona ambos cambios.
{
  const llamadas = [];
  let resolverPrimera;
  let resolverSegunda;
  let primeraEntro;
  const primeraEntroP = new Promise(resolve => { primeraEntro = resolve; });
  const e = entorno((nombre, args) => {
    llamadas.push(args);
    if (llamadas.length === 1) {
      primeraEntro();
      return new Promise(resolve => { resolverPrimera = resolve; });
    }
    return new Promise(resolve => { resolverSegunda = resolve; });
  });
  const primero = [{ ...base[0], precioVenta: 1.5 }];
  const segundo = [{ ...primero[0], nombre: "Agua nueva" }];
  const p1 = e.window.storage.set("productos", JSON.stringify(primero), false, { venta: primero });
  await primeraEntroP;
  const p2 = e.window.storage.set("productos", JSON.stringify(segundo), false, { venta: segundo });
  const fusionPrimera = [{ ...primero[0], costo: 0.7 }];
  resolverPrimera({ data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: fusionPrimera }, error: null });
  const r1 = await p1;
  assert.equal(r1.productosConfirmados, false);
  assert.equal(e.datos.get("almacen:productos"), JSON.stringify(segundo));
  assert.equal(e.datos.get("almacen__productos_base_pendiente_p3c"), textoBase);
  const fusionFinal = [{ ...segundo[0], costo: 0.7 }];
  resolverSegunda({ data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: fusionFinal }, error: null });
  await p2;
  assert.equal(JSON.stringify(llamadas[1].p_base), textoBase);
  assert.equal(e.datos.get("almacen:productos"), JSON.stringify(fusionFinal));
  assert.equal(e.datos.has("almacen__productos_base_pendiente_p3c"), false);
}

// Un conflicto deja el borrador local pendiente y no cae al upsert directo.
{
  const e = entorno(async () => ({ data: null, error: { code: "P0001", message: "abc_productos_conflicto_campo:p1:precioVenta" } }));
  const nuevo = [{ ...base[0], precioVenta: 2 }];
  const r = await e.window.storage.set("productos", JSON.stringify(nuevo), false, { venta: nuevo });
  assert.equal(r.catalogoBloqueado, true);
  assert.equal(e.subidasDirectas.length, 0);
  assert.equal(e.datos.has("almacen__productos_base_pendiente_p3c"), true);
  assert.deepEqual(JSON.parse(e.datos.get("almacen__pendientes")), ["productos"]);
}

// Un corte de red conserva la base y la intención comercial para el reintento.
{
  const llamadas = [];
  let sinRed = true;
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    if (sinRed) return { data: null, error: { code: "NETWORK", message: "sin red" } };
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: args.p_nuevo }, error: null };
  });
  const nuevo = [{ ...base[0], precioVenta: 1.8 }];
  const r = await e.window.storage.set("productos", JSON.stringify(nuevo), false, { venta: nuevo });
  assert.equal(r.catalogoBloqueado, true);
  assert.equal(e.datos.has("almacen__productos_base_pendiente_p3c"), true);
  assert.equal(e.datos.has("almacen__productos_venta_pendiente_p3c"), true);
  sinRed = false;
  e.window.__instalacionSyncPermitida = true;
  await e.window.subirPendientes();
  assert.equal(JSON.stringify(llamadas[1].p_base), textoBase);
  assert.equal(JSON.stringify(llamadas[1].p_venta), JSON.stringify(nuevo));
  assert.equal(e.datos.has("almacen__productos_base_pendiente_p3c"), false);
  assert.equal(e.datos.has("almacen__productos_venta_pendiente_p3c"), false);
  assert.equal(e.subidasDirectas.length, 0);
}

// Antes de instalar P3c, la ausencia de la RPC conserva el camino heredado.
{
  const e = entorno(async () => ({ data: null, error: { code: "PGRST202" } }));
  const nuevo = [{ ...base[0], costo: 0.7 }];
  const r = await e.window.storage.set("productos", JSON.stringify(nuevo), false, {});
  assert.equal(r.catalogoYaSincronizado, false);
  assert.equal(e.subidasDirectas.length, 1);
  assert.equal(e.datos.has("almacen__productos_base_pendiente_p3c"), false);
}

// El puente solo marca como cambio comercial una edición humana reciente y
// omite la antigua RPC P3 cuando el servidor confirmó la transacción P3c.
{
  const llamadas = [];
  const eventos = new Map();
  const window = {
    __nubeActiva: true,
    __instalacionSyncPermitida: true,
    addEventListener(tipo, fn) { eventos.set(tipo, fn); },
    dispatchEvent() {},
    storage: {
      async get() { return { key: "productos", value: textoBase }; },
      async set(key, value, shared, opciones) {
        llamadas.push({ key, value, opciones });
        return { key, value, catalogoYaSincronizado: true };
      }
    }
  };
  const localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  vm.runInNewContext(puente, {
    window, localStorage, console, Date, JSON, Math,
    setTimeout() { throw new Error("No debe programar la RPC P3 antigua"); },
    clearTimeout() {}, CustomEvent: class {}
  }, { filename: "ui-context-bridge.js" });
  await window.storage.get("productos");
  eventos.get("click")();
  const nuevo = [{ ...base[0], precioVenta: 1.5 }];
  await window.storage.set("productos", JSON.stringify(nuevo));
  assert.equal(llamadas.length, 1);
  assert.equal(JSON.stringify(llamadas[0].opciones.venta), JSON.stringify(nuevo));
  await window.storage.get("productos");
  // La carga reactiva sin nueva interacción no debe pedir una venta P3c.
  const carga = [{ ...base[0], precioVenta: 3 }];
  // El tiempo se avanza más de la ventana de interacción sin dormir.
  const fechaAntes = Date.now;
  Date.now = () => fechaAntes() + 4000;
  try { await window.storage.set("productos", JSON.stringify(carga)); }
  finally { Date.now = fechaAntes; }
  assert.equal(Array.isArray(llamadas[1].opciones.venta), false);
}

// Tras adoptar la fusión, el puente compara la siguiente edición con la
// lista confirmada y no interpreta un nombre remoto como edición humana.
{
  const eventos = new Map();
  const llamadas = [];
  const window = {
    __nubeActiva: true,
    __instalacionSyncPermitida: true,
    addEventListener(tipo, fn) { eventos.set(tipo, fn); },
    dispatchEvent(ev) { eventos.get(ev.type)?.(ev); },
    storage: {
      async get() { return { key: "productos", value: textoBase }; },
      async set(key, value, shared, opciones) {
        llamadas.push({ value, opciones });
        if (llamadas.length === 1) {
          const enviados = JSON.parse(value);
          const confirmados = [{ ...enviados[0], nombre: "Agua remota" }];
          window.dispatchEvent(new CustomEvent("productos-servidor-confirmados", { detail: { enviados, confirmados } }));
          return { key, value, catalogoYaSincronizado: true, productosConfirmados: true, listaConfirmada: confirmados };
        }
        return { key, value, catalogoYaSincronizado: true };
      }
    }
  };
  const localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init.detail; } };
  vm.runInNewContext(puente, {
    window, localStorage, console, Date, JSON, Math, CustomEvent,
    setTimeout(fn, ms) { if (ms === 0) Promise.resolve().then(fn); return 0; }, clearTimeout() {}
  }, { filename: "ui-context-bridge.js" });
  await window.storage.get("productos");
  eventos.get("click")();
  const primero = [{ ...base[0], precioVenta: 1.5 }];
  await window.storage.set("productos", JSON.stringify(primero));
  const segundo = [{ ...primero[0], nombre: "Agua remota", costo: 0.8 }];
  eventos.get("click")();
  await window.storage.set("productos", JSON.stringify(segundo));
  assert.equal(llamadas.length, 2);
  assert.equal(llamadas[1].opciones.venta.length, 0);
}

// Caso real de producción (9–13/12): este equipo tiene una base antigua sin un
// alta que otro equipo ya subió. La RPC rechaza con conflicto_alta; el cliente
// relee la nube, rehace el envío y reintenta una sola vez, y deja de bloquearse.
{
  const remotoAlta = { id: "p2", empresaId: "empresa-test", localId: "local-test", nombre: "Caja", stock: 0, proveedor: "Nube" };
  const nube = [{ ...base[0], costo: 0.7 }, remotoAlta];
  const llamadas = [];
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    if (llamadas.length === 1) return { data: null, error: { code: "P0001", message: "abc_productos_conflicto_alta:p2" } };
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: args.p_nuevo }, error: null };
  }, () => nube);
  // Este equipo: cambió el nombre de p1 y creó p2 por su cuenta (stock distinto, sin proveedor).
  const nuevo = [{ ...base[0], nombre: "Agua 1L" }, { id: "p2", empresaId: "empresa-test", localId: "local-test", nombre: "Caja", stock: 84 }];
  const r = await e.window.storage.set("productos", JSON.stringify(nuevo), false, {});
  assert.equal(llamadas.length, 2, "un único reintento");
  assert.equal(JSON.stringify(llamadas[1].p_base), JSON.stringify(nube), "la base del reintento es la lista real de la nube");
  const enviado = Object.fromEntries(llamadas[1].p_nuevo.map(p => [p.id, p]));
  assert.equal(enviado.p1.nombre, "Agua 1L", "el cambio de este equipo viaja");
  assert.equal(enviado.p1.costo, 0.7, "el cambio del otro equipo se conserva");
  assert.equal(enviado.p2.proveedor, "Nube", "lo que solo tiene la nube se conserva");
  assert.equal(r.productosConfirmados, true);
  assert.equal(e.datos.has("almacen__productos_base_pendiente_p3c"), false);
  assert.deepEqual(JSON.parse(e.datos.get("almacen__pendientes") || "[]"), []);
  assert.equal(e.subidasDirectas.length, 0);
  // Diferencias solo en stock (lo recalcula el servidor) no son un conflicto.
  assert.equal(e.eventos.filter(ev => ev.type === "conflicto-fusion").length, 0);
}

// Los dos equipos cambiaron el mismo campo: manda este equipo y se avisa con
// el valor del otro (misma regla que la fusión heredada).
{
  const nube = [{ ...base[0], costo: 0.9 }];
  const llamadas = [];
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    if (llamadas.length === 1) return { data: null, error: { code: "P0001", message: "abc_productos_conflicto_campo:p1:costo" } };
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: args.p_nuevo }, error: null };
  }, () => nube);
  const nuevo = [{ ...base[0], costo: 0.5 }];
  await e.window.storage.set("productos", JSON.stringify(nuevo), false, {});
  assert.equal(llamadas.length, 2);
  assert.equal(llamadas[1].p_nuevo[0].costo, 0.5);
  const aviso = e.eventos.find(ev => ev.type === "conflicto-fusion");
  assert.ok(aviso, "se avisa del conflicto");
  assert.equal(aviso.detail.key, "productos");
  assert.equal(JSON.stringify(aviso.detail.conflictos[0].campos), JSON.stringify(["costo"]));
  assert.equal(aviso.detail.conflictos[0].delOtro.costo, 0.9);
}

// El caso de empresaId heredado: la nube no lo tiene y este equipo lo añade.
// Viaja tal cual (el servidor arreglado lo acepta si es la empresa de la lista).
{
  const nube = [{ id: "p1", localId: "QA-A1", nombre: "Agua", precioVenta: 1, costo: 0.4 }];
  const llamadas = [];
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    if (llamadas.length === 1) return { data: null, error: { code: "P0001", message: "abc_productos_cambio_contexto_no_admitido:p1" } };
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: args.p_nuevo }, error: null };
  }, () => nube);
  const sinEmpresa = [{ id: "p1", localId: "QA-A1", nombre: "Agua", precioVenta: 1, costo: 0.4 }];
  e.datos.set("almacen:productos", JSON.stringify(sinEmpresa));
  const nuevo = [{ ...sinEmpresa[0], empresaId: "QA-EMP-A", costo: 0.5 }];
  await e.window.storage.set("productos", JSON.stringify(nuevo), false, {});
  assert.equal(llamadas.length, 2);
  assert.equal(llamadas[1].p_nuevo[0].empresaId, "QA-EMP-A");
  assert.equal(llamadas[1].p_nuevo[0].costo, 0.5);
}

// Si el reintento también falla, no hay bucle: dos llamadas, sigue pendiente,
// conserva su base y nunca cae al upsert directo.
{
  const llamadas = [];
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    return { data: null, error: { code: "P0001", message: "abc_productos_conflicto_alta:p9" } };
  });
  const nuevo = [{ ...base[0], costo: 0.6 }];
  const r = await e.window.storage.set("productos", JSON.stringify(nuevo), false, {});
  assert.equal(llamadas.length, 2);
  assert.equal(r.catalogoBloqueado, true);
  assert.equal(e.datos.get("almacen__productos_base_pendiente_p3c"), textoBase);
  assert.deepEqual(JSON.parse(e.datos.get("almacen__pendientes")), ["productos"]);
  assert.equal(e.subidasDirectas.length, 0);
}

// Un rechazo que no es de base desfasada (permisos, red) no relee ni reintenta.
{
  const llamadas = [];
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    return { data: null, error: { code: "42501", message: "abc_productos_no_autorizado" } };
  });
  await e.window.storage.set("productos", JSON.stringify([{ ...base[0], costo: 0.6 }]), false, {});
  assert.equal(llamadas.length, 1);
}

// Producción 13/12: tras iniciar sesión, la cola se pasa antes de conocer el
// local; el pendiente (etiquetado con su contexto) se saltaba y no volvía a
// intentarse hasta recargar. Al publicarse el contexto, se reintenta una vez.
{
  const llamadas = [];
  let sinRed = true;
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    if (sinRed) return { data: null, error: { code: "NETWORK", message: "sin red" } };
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: args.p_nuevo }, error: null };
  });
  const esperar = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  const nuevo = [{ ...base[0], costo: 0.55 }];
  await e.window.storage.set("productos", JSON.stringify(nuevo), false, {});
  assert.equal(llamadas.length, 1);
  assert.deepEqual(JSON.parse(e.datos.get("almacen__pendientes")), ["productos"]);

  // Nueva sesión: aún no se sabe la empresa ni el local.
  sinRed = false;
  e.window.__empresaActivaIdParaContexto = null;
  e.window.__localActivoIdParaContexto = null;
  e.window.__instalacionSyncPermitida = true;
  await e.window.subirPendientes();
  await esperar();
  assert.equal(llamadas.length, 1, "sin contexto, el pendiente no se sube");
  assert.deepEqual(JSON.parse(e.datos.get("almacen__pendientes")), ["productos"]);

  // Llega la empresa sola: todavía no basta.
  e.window.__empresaActivaIdParaContexto = "empresa-test";
  await esperar();
  assert.equal(llamadas.length, 1, "sin local, no se reintenta");

  // Llega el local: se reintenta una sola vez y la cola queda vacía.
  e.window.__localActivoIdParaContexto = "local-test";
  await esperar();
  assert.equal(llamadas.length, 2, "al conocer el local se reintenta el pendiente");
  assert.equal(llamadas[1].p_empresa_id, "empresa-test");
  assert.equal(llamadas[1].p_local_id, "local-test");
  assert.equal(JSON.stringify(llamadas[1].p_nuevo), JSON.stringify(nuevo));
  assert.deepEqual(JSON.parse(e.datos.get("almacen__pendientes")), []);
  assert.equal(e.subidasDirectas.length, 0);

  // Volver a publicar el mismo contexto, o uno sin pendientes, no sube nada.
  e.window.__localActivoIdParaContexto = "local-test";
  e.window.__localActivoIdParaContexto = "otro-local";
  await esperar();
  assert.equal(llamadas.length, 2);
}

// Un pendiente de otro local no se sube al publicar un contexto distinto, ni
// antes de validar la instalación.
{
  const llamadas = [];
  let sinRed = true;
  const e = entorno(async (nombre, args) => {
    llamadas.push(args);
    if (sinRed) return { data: null, error: { code: "NETWORK", message: "sin red" } };
    return { data: { ok: true, catalogo_ya_sincronizado: true, lista_confirmada: args.p_nuevo }, error: null };
  });
  const esperar = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  await e.window.storage.set("productos", JSON.stringify([{ ...base[0], costo: 0.6 }]), false, {});
  sinRed = false;
  e.window.__instalacionSyncPermitida = false;
  e.window.__localActivoIdParaContexto = null;
  e.window.__localActivoIdParaContexto = "local-test";
  await esperar();
  assert.equal(llamadas.length, 1, "sin instalación validada no se sube");
  e.window.__instalacionSyncPermitida = true;
  e.window.__localActivoIdParaContexto = "otro-local";
  await esperar();
  assert.equal(llamadas.length, 1, "un pendiente de otro local no se sube");
  assert.deepEqual(JSON.parse(e.datos.get("almacen__pendientes")), ["productos"]);
}

console.log("p3c-client-contract: OK");

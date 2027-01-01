// Regresión de PM-5, F1-01, F1-04 y F1-05 (auditoría del TPV, 13/12/2026).
//
// Cada bloque falla con el código de `release` anterior a esta corrección:
//   PM-5  el arqueo enseñaba «Local —» y «Terminal No disponible» al cerrar la
//         sesión, porque la pantalla nunca recibía el local y el contexto del
//         cierre no leía la caja ni los terminales vinculados a la sesión;
//   F1-01 un usuario limitado a un local reenviaba su vista recortada del
//         catálogo como si fuera el catálogo completo de la empresa, y el aviso
//         rojo de guardado se fijaba encima de la cabecera y del modo caja;
//   F1-04 el Cajero/a veía códigos internos (C07-D, F4, A05, B04, C12…) y
//         trozos de identificadores;
//   F1-05 «Cancelar pedido» se ofrecía a cualquier cargo, sin mirar el permiso
//         efectivo ABC_PEDIDO_CANCELAR.
//
// Las partes con lógica se ejecutan de verdad (vm) con dobles mínimos; el resto
// son contratos de texto sobre los dos fuentes, que deben ser idénticos en lo
// que aquí se comprueba.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const fuente = readFileSync('fuente.js', 'utf8');
const recuperado = readFileSync('source-recovery/fuente-recuperado.js', 'utf8');
const edge = readFileSync('edge-auth-patch.js', 'utf8');
const css = readFileSync('la-apariencia.css', 'utf8');
const index = readFileSync('index.html', 'utf8');

function trozo(texto, inicio, fin) {
  const a = texto.indexOf(inicio);
  assert.ok(a >= 0, `no se encuentra «${inicio}»`);
  const b = texto.indexOf(fin, a + inicio.length);
  assert.ok(b > a, `no se encuentra «${fin}» después de «${inicio}»`);
  return texto.slice(a, b);
}

// ---------------------------------------------------------------- paridad
for (const marca of [
  'async function nombresContextoCierrePM5(contexto)',
  'cajaId: sesion.caja_id || null',
  'localNombre: (locales.find((l22) => l22.id === localActivoId) || {}).nombre || ""',
  'const [puedeCancelarPedidoF105, setPuedeCancelarPedidoF105]',
  'function nombreColeccionAvisoF101(key)',
  'return "Otra persona del equipo";',
  'la-suite:terminal-asignado',
]) {
  assert.equal(fuente.split(marca).length, recuperado.split(marca).length, `paridad de fuentes rota en «${marca}»`);
  assert.ok(fuente.includes(marca), `falta en fuente.js: «${marca}»`);
}

// ------------------------------------------------------------------- PM-5
{
  assert.match(fuente, /select\("id,estado,version,caja_id"\)/, 'el contexto del cierre debe leer caja_id de la sesión');
  assert.match(
    fuente,
    /localId: localActivoId \|\| "",\s*localNombre: \(locales\.find\(\(l22\) => l22\.id === localActivoId\) \|\| \{\}\)\.nombre \|\| "",\s*renderAbrirCerrarCaja:/,
    'la App debe pasar el local activo y su nombre al arqueo',
  );
  assert.match(fuente, /const nombresPM5 = await nombresContextoCierrePM5\(contexto\);/);
  assert.match(fuente, /"data-arqueo-contexto-local": "1"/);
  assert.match(fuente, /"data-arqueo-contexto-terminal": "1"/);
  assert.match(fuente, /"data-arqueo-contexto-caja": "1"/);

  // Ejecución real de nombresContextoCierrePM5 con un Supabase de mentira.
  const codigo = trozo(fuente, 'async function nombresContextoCierrePM5(contexto)', 'async function consultarCierreCajaA10');
  function supabaseFalso(tablas) {
    const consultas = [];
    return {
      consultas,
      from(tabla) {
        const filtros = {};
        const q = {
          select() { return q; },
          eq(c, v) { filtros[c] = v; return q; },
          maybeSingle() {
            consultas.push({ tabla, filtros: { ...filtros } });
            const fila = (tablas[tabla] || []).find((f) => Object.entries(filtros).every(([c, v]) => f[c] === v));
            return Promise.resolve({ data: fila || null, error: null });
          },
          then(ok, ko) {
            consultas.push({ tabla, filtros: { ...filtros } });
            const filas = (tablas[tabla] || []).filter((f) => Object.entries(filtros).every(([c, v]) => f[c] === v));
            return Promise.resolve({ data: filas, error: null }).then(ok, ko);
          },
        };
        return q;
      },
    };
  }
  const ctx = vm.createContext({ Promise, String, Array, Set });
  vm.runInContext(`${codigo}; this.nombresContextoCierrePM5 = nombresContextoCierrePM5;`, ctx);
  const base = { empresa_id: 'E', local_id: 'L' };
  const tablas = {
    cajas_fisicas: [{ ...base, id: 'caja-1', nombre: 'Caja principal' }],
    caja_sesion_terminales: [{ ...base, session_id: 'S', terminal_id: 'T-hist' }],
    terminales_tpv: [
      { ...base, id: 'T-hist', nombre: 'Barra 1' },
      { ...base, id: 'T-actual', nombre: 'Terraza' },
    ],
  };
  // Sesión cerrada: el terminal es el vinculado a la sesión, no el del equipo actual.
  const cerrada = await ctx.nombresContextoCierrePM5({
    supabase: supabaseFalso(tablas), empresaId: 'E', localId: 'L', cajaId: 'caja-1',
    sessionId: 'S', sessionEstado: 'CERRADA', terminalId: 'T-actual',
  });
  assert.equal(cerrada.cajaNombre, 'Caja principal');
  assert.equal(cerrada.terminalNombre, 'Barra 1');
  assert.equal(cerrada.terminalIdSesion, 'T-hist');
  assert.equal(cerrada.terminalesSesion, 1);
  // Sesión abierta: el terminal que opera ahora.
  const abierta = await ctx.nombresContextoCierrePM5({
    supabase: supabaseFalso(tablas), empresaId: 'E', localId: 'L', cajaId: 'caja-1',
    sessionId: 'S', sessionEstado: 'ABIERTA', terminalId: 'T-actual',
  });
  assert.equal(abierta.terminalNombre, 'Terraza');
  // Varios terminales en una sesión cerrada: no se inventa uno.
  const varios = await ctx.nombresContextoCierrePM5({
    supabase: supabaseFalso({ ...tablas, caja_sesion_terminales: [
      { ...base, session_id: 'S', terminal_id: 'T-hist' },
      { ...base, session_id: 'S', terminal_id: 'T-actual' },
    ] }),
    empresaId: 'E', localId: 'L', cajaId: null, sessionId: 'S', sessionEstado: 'CERRADA', terminalId: 'T-actual',
  });
  assert.equal(varios.terminalNombre, null);
  assert.equal(varios.terminalIdSesion, null);
  assert.equal(varios.terminalesSesion, 2);
  assert.match(fuente, /terminales en esta sesi/, 'con varios terminales el arqueo lo dice en vez de «No disponible»');
  // Un fallo de red no rompe el arqueo.
  const roto = await ctx.nombresContextoCierrePM5({
    supabase: { from() { throw new Error('sin red'); } }, empresaId: 'E', localId: 'L', cajaId: 'c', sessionId: 'S', sessionEstado: 'CERRADA',
  });
  assert.deepEqual({ ...roto }, { cajaNombre: null, terminalNombre: null, terminalIdSesion: null, terminalesSesion: 0 });
}

// ------------------------------------------------------------------ F1-01
{
  // La escritura de `productos` de quien no es Propietario/a pasa por la
  // reconstrucción del catálogo completo.
  assert.match(
    edge,
    /if \(rol !== "Propietario" && key === "productos"\) \{\s*return guardarProductosVistaLocal\(value, contexto, shared, opcionesP3c\);/,
  );
  const bloque = trozo(edge, 'var CAMPOS_DERIVADOS_PRODUCTO_F101', 'window.__laSuiteF101');

  function preparar({ nube, pendientes = [], nubeActiva = true }) {
    const llamadas = { set: [], get: 0, lecturasNube: 0 };
    const almacen = new Map([['almacen__pendientes', JSON.stringify(pendientes)]]);
    const ctx = vm.createContext({
      JSON, Object, Array, String, Error, Promise,
      localStorage: { getItem: (k) => (almacen.has(k) ? almacen.get(k) : null) },
      window: {
        __nubeActiva: nubeActiva,
        __empresaActivaIdParaContexto: 'QA-EMP-A',
        __nubeCliente: {
          from(tabla) {
            assert.equal(tabla, 'almacen_kv');
            const filtros = {};
            const q = {
              select() { return q; },
              eq(c, v) { filtros[c] = v; return q; },
              maybeSingle() {
                llamadas.lecturasNube += 1;
                assert.deepEqual(filtros, { key: 'productos', empresa_id: 'QA-EMP-A' });
                return Promise.resolve({ data: { value: nube }, error: null });
              },
            };
            return q;
          },
        },
      },
      setOriginal: async (key, value, shared, op) => { llamadas.set.push({ key, value: JSON.parse(value), op }); return { key, value, confirmadoServidor: true }; },
      getOriginal: async () => { llamadas.get += 1; return { value: JSON.stringify(nube) }; },
    });
    vm.runInContext(`${bloque}; this.guardar = guardarProductosVistaLocal; this.completar = completarCatalogoVistaLocal;`, ctx);
    return { ctx, llamadas };
  }

  const p = (id, localId, extra = {}) => ({ id, nombre: id, localId, empresaId: 'QA-EMP-A', precioVenta: 2, activo: true, stock: 10, ...extra });
  // Catálogo de la empresa: dos productos de QA-A1 y dos de QA-A2 (en QA son 25 y 15).
  const nube = [p('a1-x', 'QA-A1'), p('a2-agua', 'QA-A2', { stock: 160 }), p('a1-y', 'QA-A1'), p('a2-pan', 'QA-A2')];
  const vistaA2 = () => JSON.parse(JSON.stringify(nube.filter((x) => x.localId === 'QA-A2')));
  const contextoA2 = { rol: 'Cajero/a', localId: 'QA-A2' };

  // 1) Caso exacto del hallazgo: solo cambia el stock que manda el servidor
  //    (Agua 160 → 156). No hay nada que subir y no se llama a la RPC.
  {
    const { ctx, llamadas } = preparar({ nube });
    const vista = vistaA2();
    vista[0].stock = 156;
    const r = await ctx.guardar(JSON.stringify(vista), contextoA2, false, undefined);
    assert.equal(llamadas.set.length, 0, 'un cambio solo de stock no debe subir el catálogo');
    assert.equal(r.confirmadoServidor, true);
    assert.equal(r.pendienteSincronizacion, false);
    assert.equal(llamadas.lecturasNube, 1);
  }
  // 2) Cambio real en un producto del propio local: se sube el catálogo
  //    COMPLETO, con los productos de QA-A1 intactos y en su orden.
  {
    const { ctx, llamadas } = preparar({ nube });
    const vista = vistaA2();
    vista[1].precioVenta = 3.5;
    await ctx.guardar(JSON.stringify(vista), contextoA2, false, undefined);
    assert.equal(llamadas.set.length, 1);
    const enviado = llamadas.set[0].value;
    assert.equal(enviado.length, nube.length, 'nunca se envía una lista más corta que la de la empresa');
    assert.deepEqual(enviado.map((x) => x.id), ['a1-x', 'a2-agua', 'a1-y', 'a2-pan']);
    assert.deepEqual(enviado[0], nube[0]);
    assert.deepEqual(enviado[2], nube[2]);
    assert.equal(enviado[3].precioVenta, 3.5);
  }
  // 3) Una vista que no trae un producto de su local no lo borra.
  {
    const { ctx, llamadas } = preparar({ nube });
    const vista = vistaA2().slice(0, 1);
    vista[0].nombre = 'Agua mineral';
    await ctx.guardar(JSON.stringify(vista), contextoA2, false, undefined);
    const enviado = llamadas.set[0].value;
    assert.ok(enviado.some((x) => x.id === 'a2-pan'), 'la ausencia en la vista no es un borrado');
    assert.equal(enviado.find((x) => x.id === 'a2-agua').nombre, 'Agua mineral');
  }
  // 4) Un alta del propio local se añade al final.
  {
    const { ctx, llamadas } = preparar({ nube });
    const vista = [...vistaA2(), p('a2-nuevo', 'QA-A2')];
    await ctx.guardar(JSON.stringify(vista), contextoA2, false, undefined);
    const enviado = llamadas.set[0].value;
    assert.equal(enviado.length, nube.length + 1);
    assert.equal(enviado.at(-1).id, 'a2-nuevo');
  }
  // 5) Un producto que la vista no puede ver (de otro local) no se pisa
  //    aunque llegue con el mismo id.
  {
    const r = preparar({ nube }).ctx.completar([{ ...nube[0], precioVenta: 99 }], nube, 'QA-A2');
    assert.equal(r.lista[0].precioVenta, 2);
    assert.equal(r.cambia, false);
  }
  // 6) Una subida que quedó atascada con la vista parcial (versión anterior)
  //    se repara escribiendo la lista completa, aunque no haya cambios.
  {
    const { ctx, llamadas } = preparar({ nube, pendientes: ['productos'] });
    await ctx.guardar(JSON.stringify(vistaA2()), contextoA2, false, undefined);
    assert.equal(llamadas.set.length, 1);
    assert.equal(llamadas.set[0].value.length, nube.length);
  }
  // 7) Sin conexión se usa la última copia completa de este equipo.
  {
    const { ctx, llamadas } = preparar({ nube, nubeActiva: false });
    const vista = vistaA2();
    vista[0].nombre = 'Agua sin gas';
    await ctx.guardar(JSON.stringify(vista), contextoA2, false, undefined);
    assert.equal(llamadas.get, 1);
    assert.equal(llamadas.set[0].value.length, nube.length);
  }
  // 8) Sin local conocido no se guarda nada: mejor un error visible que pisar
  //    el catálogo de la empresa.
  {
    const { ctx, llamadas } = preparar({ nube });
    await assert.rejects(ctx.guardar(JSON.stringify(vistaA2()), { rol: 'Cajero/a' }, false, undefined), /local/);
    assert.equal(llamadas.set.length, 0);
  }

  // El aviso de guardado ya no se fija encima de la cabecera ni del modo caja.
  assert.match(css, /\.la-orbita-shell > \.la-orbita-alert \{ top: calc\(var\(--la-shell-header-height\) \+ var\(--la-alerta-desde, 0px\)\) !important; left: var\(--la-shell-width\) !important;/);
  assert.match(css, /html\[data-tpv-caja="1"\] \.la-orbita-shell > \.la-orbita-alert \{ position: relative !important; inset: auto !important; grid-row: 2;/);
  assert.match(css, /html\[data-tpv-caja="1"\] \.la-orbita-shell:has\(> \.la-orbita-alert\) \{ grid-template-rows: minmax\(0, 1fr\) auto auto; \}/);
  assert.match(css, /html\[data-tpv-caja="1"\]:has\(\.la-orbita-shell > \.la-orbita-alert\) #estado-guardado \{ display: none !important; \}/);
  // Y nombra la colección con palabras, no con su clave interna.
  assert.match(fuente, /"\\u26A0 Un cambio no se ha podido guardar \(", nombreColeccionAvisoF101\(fallosGuardado\[0\]\.key\)/);
  assert.doesNotMatch(fuente, /no se ha podido guardar \(", fallosGuardado\[0\]\.key/);
  assert.match(fuente, /productos: "catálogo de productos"/);
  // Las capas cambiadas llevan marca nueva para que el CDN no sirva la anterior.
  // La versión de carga del parche cambia con cada arreglo suyo (F1-01 el 14/12; D-19, 2.ª parte, el 21/12;
  // cargo «Cocina», AP-56, el 26/12).
  assert.match(index, /edge-auth-patch\.js\?v=(d19b-apunte-modo-local-20261221|ap56-cargo-cocina-20261226|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101)/);
}

// ------------------------------------------------------------------ F1-04
{
  for (const interno of [
    'Fiscalización C07-D', 'Cobro · F4', 'A05 ha confirmado', 'A02/A04 han persistido', 'Ensayo C12',
    'incidencia B04', '"Usuario …" + id.slice(-8)',
  ]) {
    assert.ok(!fuente.includes(interno), `texto interno todavía visible: «${interno}»`);
    assert.ok(!recuperado.includes(interno), `texto interno todavía en el fuente recuperado: «${interno}»`);
  }
  assert.match(fuente, /"Sesión de caja ", \(\{ ABIERTA: "abierta"/, 'la cabecera de caja nombra el estado, no un trozo de id');
  assert.doesNotMatch(fuente, /"Sesión ", String\(sesionCajaC01\.sesion\?\.id \|\| ""\)\.slice\(-8\)/);
  // Al asignar un terminal se avisa a la pantalla para retirar el aviso viejo.
  assert.match(fuente, /new CustomEvent\("la-suite:terminal-asignado"/);
  assert.match(fuente, /window\.addEventListener\("la-suite:terminal-asignado", alAsignar\)/);
}

// ------------------------------------------------------------------ F1-05
{
  const efecto = trozo(fuente, 'const [puedeCancelarPedidoF105, setPuedeCancelarPedidoF105]', 'const [errorVenta, setErrorVenta]');
  assert.match(efecto, /configRpc\("abc_obtener_capacidades_rol"/);
  assert.match(efecto, /c3\.capacidad === "ABC_PEDIDO_CANCELAR"/);
  assert.match(efecto, /r2\.rol === rolPerfil/);
  assert.match(efecto, /celda\.efectivo === true/);
  const render = trozo(fuente, 'const cancelarPedidoPosible = !terminal && !tieneServidas;', 'const puedeEnviarPedido');
  assert.match(render, /const puedeCancelarPedido = cancelarPedidoPosible && puedeCancelarPedidoF105 === true;/);
  // Nada de listas fijas de cargos para decidir el botón.
  assert.doesNotMatch(efecto + render, /Cajero\/a|Camarero\/a|Encargado|Propietario/);
  assert.match(fuente, /"data-cancelar-pedido-sin-permiso": "1"/);
  assert.match(fuente, /rolPerfil: miPerfil\?\.rol \|\| ""/, 'la App pasa el cargo real del perfil al TPV');

  // Ejecución de la regla: permiso concedido por decisión del local a un
  // Cajero/a (cargo personalizado) → se ofrece; retirado al Encargado → no.
  const respuesta = { capacidades: [{ capacidad: 'ABC_PEDIDO_CANCELAR', roles: [
    { rol: 'Propietario', efectivo: true }, { rol: 'Encargado', efectivo: false },
    { rol: 'Cajero/a', efectivo: true }, { rol: 'Camarero/a', efectivo: false },
  ] }] };
  const decidir = (rolPerfil) => {
    const d2 = respuesta;
    const fila = (d2?.capacidades || []).find((c3) => c3.capacidad === 'ABC_PEDIDO_CANCELAR');
    const celda = fila ? (fila.roles || []).find((r2) => r2.rol === rolPerfil) : null;
    return celda ? celda.efectivo === true : false;
  };
  assert.equal(decidir('Cajero/a'), true);
  assert.equal(decidir('Encargado'), false);
  assert.equal(decidir('Camarero/a'), false);
  assert.equal(decidir('Cargo desconocido'), false);
}

// ------------------------------------------------------- ronda 2 (Codex)
{
  // PM-5: al asignar el terminal, el arqueo vuelve a consultar; si no identifica la sesión, dice por qué.
  const arqueo = trozo(fuente, 'function ArqueoCaja(', 'Contexto del arqueo');
  assert.match(arqueo, /window\.addEventListener\("la-suite:terminal-asignado", alAsignarTerminal\)/);
  assert.match(arqueo, /const alAsignarTerminal = \(\) => setRefrescoEsperado\(\(n\) => n \+ 1\);/);
  assert.match(fuente, /"data-arqueo-contexto-motivo": "1" \}, \/no tiene una sesi\[oó\]n de caja abierta\/i\.test\(String\(estadoCierre\.error \|\| ""\)\) \? "[^"]+" : \["No se ha podido identificar la sesi\\xF3n de caja de este terminal: ", estadoCierre\.error/);
  assert.match(fuente, /"data-arqueo-contexto-sesion": "1"/);
  assert.doesNotMatch(fuente, /esperadoServidor\.sessionId \|\| "Pendiente"\)/, 'la sesión ya no se queda en «Pendiente» sin explicación');

  // Diseño: «Categorías» no se superpone a la lista y «SALA» no se parte.
  assert.match(fuente, /\)\), !cajaOrbita && presentacionCategorias\.puedeConfigurar \? \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(Btn, \{ small: true, variant: "ghost", onClick: abrirEditorCategorias, claseExtra: "shrink-0 whitespace-nowrap" \}, "Categor\\u00edas"\) : null\), flechaCategoriasCaja\(1\), cajaOrbita && presentacionCategorias\.puedeConfigurar/);
  assert.match(fuente, /"text-\[12px\] font-semibold uppercase tracking-wide whitespace-nowrap shrink-0", style: \{ color: C2\.accent \}, "data-tpv-modo-etiqueta": "1" \}, esRapida \? "MOSTRADOR" : "SALA"\)/);

  // Descuentos y cortesías sin «A09» visible.
  const visibles = [...fuente.matchAll(/"((?:[^"\\\n]|\\.){0,300})"/g)].map((m) => m[1]).filter((t) => t.includes('A09') && t.includes(' '));
  assert.deepEqual(visibles, [], `textos con A09 visibles: ${visibles.join(' | ')}`);
  for (const t of ['"Añadir cargo"', '"Nombre exacto del cargo"', '"Configuraci\\xF3n inicial de descuentos y cortes\\xEDas"']) {
    assert.ok(fuente.includes(t) && recuperado.includes(t), `falta ${t}`);
  }
}

// ------------------------------------------------------- ronda 3 (Codex, Cajero/a de QA-A2)
{
  // F1-01: un error al leer el catálogo del local ya no se convierte en «no hay productos».
  const bloqueEdge = trozo(edge, 'function filtrarListaAlLocal', 'window.storage.get = async function');
  assert.doesNotMatch(trozo(edge, 'async function coleccionDelLocal', 'window.storage.get = async function'), /return respuestaStorage\(key, \[\]\)/, 'coleccionDelLocal no debe tragarse el error');
  const ctxEdge = (getOriginal) => {
    const ctx = vm.createContext({ JSON, Array, String, console: { warn() {} }, getOriginal,
      respuestaStorage: (key, valor) => ({ key, value: JSON.stringify(valor), shared: false }),
      respuestaVacia: (key) => ({ key, value: '', shared: false }) });
    vm.runInContext(`${bloqueEdge}; this.leer = coleccionDelLocal;`, ctx);
    return ctx;
  };
  const caido = new Error('fallo de red');
  await assert.rejects(ctxEdge(async () => { throw caido; }).leer('productos', { localId: 'L2' }, false), (e) => e === caido);
  await assert.rejects(ctxEdge(async () => ({ value: '{roto' })).leer('productos', { localId: 'L2' }, false));
  const filtrado = await ctxEdge(async () => ({ value: JSON.stringify([{ id: 'a', localId: 'L1' }, { id: 'b', localId: 'L2' }]) })).leer('productos', { localId: 'L2' }, false);
  assert.deepEqual(JSON.parse(filtrado.value), [{ id: 'b', localId: 'L2' }]);

  // F1-01: una cuenta que no es Propietario y arranca sin caché vuelve a leer su catálogo antes del stock.
  for (const [nombre, texto] of [['fuente.js', fuente], ['fuente-recuperado.js', recuperado]]) {
    assert.match(texto, /if \(perfilContextoListo && miPerfil\.rol !== "Propietario"\) \{\s*await rehidratarCatalogoLocalF101\(\{ setProductos, empresaId: empresaContexto, localActivoId, esContextoVigente \}\);\s*if \(!esContextoVigente\(\)\) return;\s*\}\s*(?:if \(perfilContextoListo\) \{\s*await rehidratarListasEmpresaLST\([^\n]*\);\s*if \(!esContextoVigente\(\)\) return;\s*\}\s*)?await sincronizarStockPm07\(/, `${nombre}: falta la relectura del catálogo para empleados`);
  }
  const rehidratar = trozo(fuente, 'async function rehidratarCatalogoLocalF101(', 'async function sincronizarContextoPm07(');
  assert.equal(rehidratar, trozo(recuperado, 'async function rehidratarCatalogoLocalF101(', 'async function sincronizarContextoPm07('));
  const probarRehidratar = async ({ valor, previo, vigente = true }) => {
    const ventana = { __empresaActivaIdParaContexto: null, storage: { get: async (k) => { assert.equal(k, 'productos'); return { value: valor }; } } };
    const ctx = vm.createContext({ window: ventana, JSON, Array, String, Error });
    vm.runInContext(`${rehidratar}; this.f = rehidratarCatalogoLocalF101;`, ctx);
    let estado = previo;
    const r = await ctx.f({ setProductos: (u) => { estado = typeof u === 'function' ? u(estado) : u; }, empresaId: 'E', localActivoId: 'L2', esContextoVigente: () => vigente });
    return { r, estado, ventana };
  };
  const lista = JSON.stringify([{ id: 'a', localId: 'L1' }, { id: 'b', localId: 'L2' }, { id: 'c', local_id: 'L2' }, { localId: 'L2' }]);
  const vacio = await probarRehidratar({ valor: lista, previo: [] });
  assert.deepEqual(vacio.estado.map((x) => x.id), ['b', 'c'], 'rellena solo con productos del local');
  assert.equal(vacio.ventana.__empresaActivaIdParaContexto, 'E');
  const conDatos = await probarRehidratar({ valor: lista, previo: [{ id: 'local' }] });
  assert.deepEqual(conDatos.estado, [{ id: 'local' }], 'no pisa una lista que ya tiene datos');
  const obsoleto = await probarRehidratar({ valor: lista, previo: [], vigente: false });
  assert.deepEqual(obsoleto.estado, [], 'no aplica un contexto obsoleto');
  await assert.rejects(probarRehidratar({ valor: '{roto', previo: [] }));

  // PM-5: el arqueo recibe de verdad la consulta del cierre (antes llegaba undefined).
  for (const [nombre, texto] of [['fuente.js', fuente], ['fuente-recuperado.js', recuperado]]) {
    assert.match(texto, /consultarCierreCajaA10: consultarCierreCajaA10Directo, listarEstacionesA10: estacionesCierreCajaPM5,/, nombre);
    assert.match(texto, /const consultarCierreCajaA10 = typeof consultarCierreCajaA10Directo === "function" \? consultarCierreCajaA10Directo : typeof estacionesCierreCajaPM5\?\.consultarCierreCajaA10 === "function" \? estacionesCierreCajaPM5\.consultarCierreCajaA10 : null;/, nombre);
    assert.match(texto, /listarEstacionesA10\.consultarCierreCajaA10 = consultarCierreCajaA10;/, nombre);
    // Las acciones de cierre siguen sin llegar a esta pantalla.
    assert.match(texto, /iniciarCierreSesionCajaA10, confirmarCierreProvisionalA10, finalizarCierreSesionCajaA10, reabrirCierreProvisionalA10, consultarCierreCajaA10: consultarCierreCajaA10Directo/, nombre);
    // Sin sesión abierta se distingue de «no identificada».
    assert.match(texto, /\? "Sin sesi\\xF3n abierta" : "No identificada"\)/, nombre);
    assert.match(texto, /ni un cierre que consultar\. Para empezar, usa «Abrir caja»\./, nombre);
  }
}

// ------------------------------------------------------- ronda 4 (Codex, Propietario retomando la cuenta de QA Cajero)
{
  for (const [nombre, texto] of [['fuente.js', fuente], ['fuente-recuperado.js', recuperado]]) {
    assert.equal(trozo(texto, 'const responsablesPedidosA07Ref', 'async function confirmarAsignacionMesaA07'), trozo(fuente, 'const responsablesPedidosA07Ref', 'async function confirmarAsignacionMesaA07'), `${nombre}: paridad del responsable`);
    assert.equal(trozo(texto, 'function nombreProductoAuditoriaA09(row)', 'function renderDescuentoCuentaA09()'), trozo(fuente, 'function nombreProductoAuditoriaA09(row)', 'function renderDescuentoCuentaA09()'), `${nombre}: paridad de la auditoría`);
    // Sin trozos de identificador en la auditoría del descuento; los identificadores quedan en data-* y title.
    const auditoria = trozo(texto, '"Historial de descuentos"', '"No hay registros de auditoría para esta cuenta."');
    assert.doesNotMatch(auditoria, /\.slice\(-16\)/, `${nombre}: queda un trozo de identificador visible`);
    assert.doesNotMatch(auditoria, /"Producto ", String\(row\?\.producto_id/, `${nombre}: el código del producto sigue visible`);
    for (const atributo of ['"data-producto-id": String(row?.producto_id || "")', '"data-linea-id": String(row?.id || "")', '"data-linea-id": String(row?.source_line_id || "")', '"data-operacion-id": String(row?.operation_id || "")']) {
      assert.ok(auditoria.includes(atributo), `${nombre}: falta ${atributo}`);
    }
    assert.match(texto, /\.select\("id,pedido_id,producto_id,cantidad,unidad,estado,version,descuento_total,base,impuestos,total,snapshot_comercial"\)/, `${nombre}: la línea trae el nombre de la venta`);
  }

  // El responsable: precarga silenciosa y nombre de relleno del servidor.
  const precarga = trozo(fuente, 'const responsablesPedidosA07Ref', 'function etiquetaResponsableA07(userId)');
  assert.match(precarga, /listarResponsablesCuentaA07\(\)\)\.then\(\(r2\) => \{\s*if \(vigente && r2\?\.ok && Array\.isArray\(r2\.responsables\)\) setResponsablesA07\(r2\.responsables\);\s*\}\)\.catch\(\(\) => \{/);
  assert.doesNotMatch(precarga, /setErrorSalaA07/, 'la precarga no debe enseñar errores');
  const etiqueta = trozo(fuente, 'function etiquetaResponsableA07(userId)', 'async function confirmarAsignacionMesaA07');
  const ctxEtiqueta = (responsables, mapa = {}) => {
    const ctx = vm.createContext({ String, responsablesA07: responsables, mapaSalaA07: mapa, nombreResponsableActualA07: 'Yo mismo' });
    vm.runInContext(`${etiqueta}; this.f = etiquetaResponsableA07;`, ctx);
    return ctx.f;
  };
  assert.equal(ctxEtiqueta([{ user_id: 'u1', nombre: 'QA Cajero', rol: 'Cajero/a' }])('u1'), 'QA Cajero');
  assert.equal(ctxEtiqueta([{ user_id: 'u1', nombre: 'Usuario 1a2b3c4d', rol: 'Cajero/a' }])('u1'), 'Cajero/a (sin nombre en su ficha)');
  assert.equal(ctxEtiqueta([])('u1'), 'Otra persona del equipo');
  assert.equal(ctxEtiqueta([], { currentUserId: 'u1' })('u1'), 'Yo mismo');

  // Nombre del producto y número de línea en la auditoría.
  const ayudantes = trozo(fuente, 'function nombreProductoAuditoriaA09(row)', 'function renderDescuentoCuentaA09()');
  const lineas = [
    { id: 'linea-uno', producto_id: 'QA-CAT-A2-AGUA', snapshot_comercial: { nombre: 'Agua 50 cl (QA)' } },
    { id: 'linea-dos', producto_id: 'QA-CAT-A2-CAFE' },
    { id: 'linea-tres', producto_id: 'BORRADO' }
  ];
  const ctxAud = vm.createContext({ String, productos: [{ id: 'QA-CAT-A2-CAFE', nombre: 'Café solo (QA)' }], auditoriaDescuentosA09: { efectosStock: lineas } });
  vm.runInContext(`${ayudantes}; this.nombre = nombreProductoAuditoriaA09; this.linea = etiquetaLineaAuditoriaA09;`, ctxAud);
  assert.equal(ctxAud.nombre(lineas[0]), 'Agua 50 cl (QA)');
  assert.equal(ctxAud.nombre(lineas[1]), 'Café solo (QA)');
  assert.equal(ctxAud.nombre(lineas[2]), 'Producto que ya no está en el catálogo');
  assert.equal(ctxAud.linea('linea-dos'), 'línea 2 (Café solo (QA))');
  assert.equal(ctxAud.linea('otra'), 'línea de la venta');
  for (const texto of [ctxAud.nombre(lineas[0]), ctxAud.linea('linea-uno')]) assert.doesNotMatch(texto, /QA-CAT|linea-uno/);
}

// ------------------------------------------------------- ronda 7 (Codex, recuperación tras puntero local corrupto)
// Un puntero local de la última cuenta no es evidencia de la cuenta ni protege
// contra duplicados. Si queda roto, el TPV debe retirarlo y permitir que la
// recuperación explícita lea el estado real del servidor.
{
  for (const [nombre, texto] of [['fuente.js', fuente], ['fuente-recuperado.js', recuperado]]) {
    const lector = trozo(texto, 'function leerContextoCuentaA02(', 'function guardarContextoCuentaA02(');
    assert.match(lector, /const clave = claveUltimaCuentaA02\(empresaId, localId\);/, `${nombre}: la lectura debe fijar la clave del puntero`);
    assert.match(lector, /localStorage\.removeItem\(clave\)/, `${nombre}: el puntero inválido debe eliminarse`);
    assert.match(lector, /catch \(e2\) \{[\s\S]*?removeItem\(clave\)[\s\S]*?return null;/, `${nombre}: JSON corrupto no debe bloquear la recuperación`);
    assert.match(lector, /validarContextoCuentaA02\(contexto, empresaId, localId\)[\s\S]*?catch \(e2\) \{[\s\S]*?removeItem\(clave\)[\s\S]*?return null;/, `${nombre}: contexto obsoleto no debe bloquear la recuperación`);
    assert.doesNotMatch(lector, /throw new Error\("contexto_cuenta_persistido_invalido"\)/, `${nombre}: no debe relanzar el error del puntero local`);
  }
  for (const [nombre, texto] of [['fuente.js', fuente], ['fuente-recuperado.js', recuperado]]) {
    assert.match(texto, /function uuidCanonicoServidorA02\(valor\)/, `${nombre}: debe aceptar UUID canónico server-side`);
    assert.match(texto, /uuidCanonicoServidorA02\(contexto\.terminalId\) \|\| !uuidCanonicoServidorA02\(contexto\.sessionId\)/, `${nombre}: terminal y sesión usan la validación server-side`);
  }
  const lector = trozo(fuente, 'function leerContextoCuentaA02(', 'function guardarContextoCuentaA02(');
  const estado = new Map([['la_suite_a02_1_ultima_cuenta_v1:E:L', '{roto']]);
  const localStorage = {
    getItem: (clave) => estado.get(clave) ?? null,
    removeItem: (clave) => estado.delete(clave),
  };
  const claveUltimaCuentaA02 = (empresaId, localId) => `la_suite_a02_1_ultima_cuenta_v1:${empresaId}:${localId}`;
  const contexto = vm.createContext({ localStorage, claveUltimaCuentaA02, JSON, Error, String, Number, Array, Date, RegExp });
  vm.runInContext(`${lector}; this.leer = leerContextoCuentaA02;`, contexto);
  assert.equal(contexto.leer('E', 'L'), null, 'JSON corrupto se trata como puntero ausente');
  assert.equal(estado.size, 0, 'JSON corrupto se limpia sin tocar otras claves');
}

// ------------------------------------------------------- ronda 6 (Codex, H-44 en pantalla: historial del descuento)
// F1-04b: la Cajero/a veía «PERCENT», «ESCALADO», «CUENTA_DESCUENTO_APLICADO», fechas ISO y «Stack aplicado».
for (const [nombre, texto] of [['fuente.js', fuente], ['fuente-recuperado.js', recuperado]]) {
  const panel = trozo(texto, 'function renderDescuentoCuentaA09()', '// H-28 / H-29: confirmacion y resultado');
  for (const crudo of ['"Stack aplicado', '"Eventos server-side', '" · ESCALADO"', '" · DOBLE AUTORIZACIÓN"',
    'String(row?.decision || "INTENTO")', 'String(row?.event_type || "EVENTO")', 'String(row?.estado || ""), " · ", String(op?.tipo',
    'row?.solicitada_at || "sin fecha"', 'row?.occurred_at || "sin fecha"', 'row?.created_at || "sin fecha"']) {
    assert.ok(!panel.includes(crudo), `${nombre}: el panel del descuento todavía enseña ${crudo}`);
  }
  for (const tecnico of ['"data-evento"', '"data-estado"', '"data-tipo"', '"data-decision"', '"data-fecha"', '"Descuentos aplicados · "', '"Eventos registrados en el servidor · "']) {
    assert.ok(panel.includes(tecnico), `${nombre}: falta ${tecnico} en el panel del descuento`);
  }
}
{
  const ayudantes = trozo(fuente, 'function textoAuditoriaA09(valor, porDefecto)', 'function renderDescuentoCuentaA09()');
  const ctx = vm.createContext({ String, Object, Number, Date });
  vm.runInContext(`${ayudantes}; this.texto = textoAuditoriaA09; this.fecha = fechaAuditoriaA09;`, ctx);
  assert.equal(ctx.texto('PERCENT'), 'Porcentaje');
  assert.equal(ctx.texto('APLICADA'), 'Aplicada');
  assert.equal(ctx.texto('APROBAR'), 'Aprobación');
  assert.equal(ctx.texto('CUENTA_DESCUENTO_APLICADO'), 'Descuento aplicado a la cuenta');
  assert.equal(ctx.texto('CIERRE_PROVISIONAL'), 'Cierre provisional');
  assert.equal(ctx.texto('efectivo_insuficiente'), 'Efectivo insuficiente');
  assert.equal(ctx.texto('registrado'), 'registrado');
  assert.equal(ctx.texto('', 'Intento'), 'Intento');
  const fecha = ctx.fecha('2026-12-14T12:00:00Z');
  assert.match(fecha, /^14\/12\/2026,? \d{2}:\d{2}$/);
  assert.doesNotMatch(fecha, /T|Z/);
  assert.equal(ctx.fecha(null), 'sin fecha');
  assert.equal(ctx.fecha('no es fecha'), 'no es fecha');
}

console.log('PASS PM-5, F1-01, F1-04 y F1-05: contexto del arqueo, catálogo por local, textos y permiso de cancelar');

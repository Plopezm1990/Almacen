// CUADRA PRO · fase 5C: «Publicar» en el cuadrante y avisos en «Mi cuadrante».
//
// Con datos inventados y un cliente falso (sin red ni base de datos), comprueba que:
// - el botón «Publicar cuadrante» solo se puede pulsar con el borrador guardado y sin problemas;
// - antes de publicar se explica qué pasará y se puede volver sin publicar;
// - publicar envía el cuadrante, la revisión y una operación, y una repetición tras un fallo de red
//   usa la misma operación (el servidor no publica dos veces);
// - si el servidor lo rechaza al volver a comprobarlo, se muestran sus problemas;
// - los errores del servidor salen con un texto claro;
// - una versión publicada dice cuándo se publicó y se puede seguir editando: lo nuevo es un
//   borrador y el equipo sigue viendo la publicada hasta publicar otra vez;
// - «Mi cuadrante» muestra los avisos sin leer, los marca como leídos y lleva a su semana.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido: indica una carpeta con node_modules (jsdom).');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');
const REPO = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const APP = readFileSync(join(REPO, 'cuadra-pro/app.js'), 'utf8');

let fallos = 0;
function ok(nombre, cond, detalle = '') {
  if (cond) console.log(`[OK]   ${nombre}`);
  else { fallos++; console.log(`[FAIL] ${nombre}${detalle ? ` — ${String(detalle).slice(0, 500)}` : ''}`); }
}
const espera = (ms = 20) => new Promise((s) => setTimeout(s, ms));
function lunes(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function mas(isoDia, n) { const d = new Date(`${isoDia}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); }
const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const SEMANA = iso(lunes());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const valida = () => ({ estado: 'valido', validoParaPublicar: true, conflictos: [], resumen: { rojo: 0, naranja: 0, azul: 0 }, horas: [], pendientes: [], validadoAt: '2027-01-11T09:00:00Z' });
const conRojo = () => ({ estado: 'con_errores', validoParaPublicar: false, resumen: { rojo: 1, naranja: 0, azul: 0 }, horas: [], pendientes: [], validadoAt: '2027-01-11T09:30:00Z',
  conflictos: [{ codigo: 'fuera_disponibilidad', severidad: 'rojo', empleadoId: 'e1', fecha: SEMANA, texto: 'La persona no está disponible en esa franja.' }] });
const turno = { empleadoId: 'e1', fecha: SEMANA, estado: 'asignado', plantillaId: null, bloqueado: false,
  tramos: [{ inicio: `${SEMANA}T09:00:00+01:00`, fin: `${SEMANA}T13:00:00+01:00`, puestoId: 'barra', pausaMinutos: 0 }] };

function montar({ cuadrante, publicar = [] } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'https://preview.test/cuadra-pro/index.html?empresaId=emp-prueba&localId=loc-prueba', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  const llamadas = [];
  const respuestas = [...publicar];
  let actual = structuredClone(cuadrante);
  w.__nubeCliente = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'token-de-prueba' } } }) },
    rpc: async (nombre, args) => {
      llamadas.push([nombre, structuredClone(args)]);
      if (nombre === 'cp_leer_config_local') return { data: { revision: 3, zonaHoraria: 'Europe/Madrid', configuracion: { puestos: ['barra'], plantillas: [], necesidades: [] } }, error: null };
      if (nombre === 'cp_leer_equipo_planificacion') return { data: { empleados: [{ id: 'e1', nombre: 'Persona Uno', puesto: 'barra', contratos: [], puestosCualificados: ['barra'], disponibilidades: [], ausenciasLegibles: true, ausencias: [], solicitudesAusencia: [] }] }, error: null };
      if (nombre === 'cp_leer_cuadrante') return { data: structuredClone(actual), error: null };
      if (nombre === 'cp_leer_solicitudes_ausencia') return { data: { solicitudes: [] }, error: null };
      if (nombre === 'cp_publicar_cuadrante') {
        const r = respuestas.shift();
        if (r?.red) throw new TypeError('Failed to fetch');
        if (r?.error) return { data: null, error: { message: r.error } };
        if (r?.data?.publicado) actual = { ...actual, estado: 'publicado', versionEstado: 'publicada', versionPublicada: actual.revision, publicadoAt: r.data.publicadoAt };
        return { data: r?.data ?? null, error: null };
      }
      return { data: null, error: { message: 'RPC de prueba no implementado' } };
    },
  };
  w.eval(APP);
  const raiz = w.document.getElementById('app');
  const clic = async (selector) => {
    const el = typeof selector === 'string' ? raiz.querySelector(selector) : selector;
    if (!el) return false;
    el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await espera(40);
    return true;
  };
  const semana = async () => { await espera(40); await clic('[data-view="week"]'); await espera(40); };
  return { w, raiz, llamadas, clic, semana, texto: () => raiz.textContent.replace(/\s+/g, ' ') };
}
const ultima = (app, nombre) => app.llamadas.filter(([n]) => n === nombre).at(-1)?.[1];
const todas = (app, nombre) => app.llamadas.filter(([n]) => n === nombre).map(([, a]) => a);
const borrador = (extra = {}) => ({ existe: true, cuadranteId: 'c1', revision: 4, estado: 'borrador', versionEstado: 'borrador', versionPublicada: null, publicadoAt: null,
  snapshotRevision: { configLocal: 3 }, validacion: valida(), asignaciones: [structuredClone(turno)], ...extra });

// ---------- 1. Borrador sin problemas: confirmar y publicar ----------
{
  const app = montar({ cuadrante: borrador(), publicar: [{ data: { publicado: true, idempotente: false, cuadranteId: 'c1', revision: 4, versionPublicada: 4, publicadoAt: '2027-01-11T09:05:00Z', avisos: 3, validacion: valida() } }] });
  await app.semana();
  const boton = app.raiz.querySelector('[data-action="publish-week"]');
  ok('publicar: hay un botón «Publicar cuadrante» y se puede pulsar', !!boton && /Publicar cuadrante/.test(boton.textContent) && !boton.disabled, app.raiz.querySelector('.rota-panel')?.textContent.replace(/\s+/g, ' ').slice(-900));
  ok('publicar: la insignia dice que es un borrador', /Borrador v4/.test(app.raiz.querySelector('.rota-panel .badge')?.textContent || ''));
  await app.clic(boton);
  const confirmar = app.raiz.querySelector('[data-confirmar-publicacion]');
  ok('confirmar: antes de publicar explica qué pasará', !!confirmar && /El equipo verá esta versión en «Mi cuadrante»/.test(confirmar.textContent) && /avis/.test(confirmar.textContent), confirmar?.textContent);
  ok('confirmar: todavía no llama al servidor', todas(app, 'cp_publicar_cuadrante').length === 0);
  ok('confirmar: el foco va al botón que publica', app.w.document.activeElement?.dataset?.action === 'publish-confirm', app.w.document.activeElement?.outerHTML);
  await app.clic('[data-action="publish-cancel"]');
  ok('volver: cierra la confirmación sin publicar', !app.raiz.querySelector('[data-confirmar-publicacion]') && todas(app, 'cp_publicar_cuadrante').length === 0);
  await app.clic('[data-action="publish-week"]');
  await app.clic('[data-action="publish-confirm"]');
  await espera(60);
  const p = ultima(app, 'cp_publicar_cuadrante');
  ok('publicar: envía empresa, local, cuadrante, revisión y operación', p?.p_empresa_id === 'emp-prueba' && p?.p_local_id === 'loc-prueba' && p?.p_cuadrante_id === 'c1'
    && p?.p_revision_esperada === 4 && UUID.test(p?.p_operation_id || ''), JSON.stringify(p));
  const t = app.texto();
  ok('publicado: lo dice con el número de avisos', /Cuadrante publicado/.test(t) && /3 personas/.test(t), t.slice(0, 900));
  ok('publicado: vuelve a leer la semana', todas(app, 'cp_leer_cuadrante').length >= 2);
  ok('publicado: la insignia pasa a «Publicada v4» y el botón desaparece', /Publicada v4/.test(app.raiz.querySelector('.rota-panel .badge')?.textContent || '') && !app.raiz.querySelector('[data-action="publish-week"]'),
    app.raiz.querySelector('.rota-panel .badge')?.outerHTML);
}

// ---------- 2. Borrador con problemas: no se puede publicar ----------
{
  const app = montar({ cuadrante: borrador({ validacion: conRojo() }) });
  await app.semana();
  const boton = app.raiz.querySelector('[data-action="publish-week"]');
  ok('con problemas: el botón no se puede pulsar y se dice por qué', (!boton || boton.disabled) && /Todavía no se puede publicar/.test(app.texto()), boton?.outerHTML);
}

// ---------- 3. Versión publicada: consulta y edición en borrador nuevo ----------
{
  const app = montar({ cuadrante: borrador({ estado: 'publicado', versionEstado: 'publicada', versionPublicada: 4, publicadoAt: '2027-01-11T09:05:00Z' }) });
  await app.semana();
  const t = app.texto();
  ok('publicada: insignia «Publicada v4»', /Publicada v4/.test(app.raiz.querySelector('.rota-panel .badge')?.textContent || ''));
  ok('publicada: dice cuándo se publicó y que el equipo la ve', /Publicada el 11\/01 a las 10:05/.test(t) && /El equipo la ve en «Mi cuadrante»/.test(t), t.slice(-1200));
  ok('publicada: explica que un cambio se guarda como borrador nuevo', /borrador nuevo/.test(t));
  ok('publicada: no ofrece publicar otra vez la misma versión', !app.raiz.querySelector('[data-action="publish-week"]'));
  const celda = app.raiz.querySelector('[data-action="edit-cell"]');
  const guardar = app.raiz.querySelector('[data-action="save-week"]');
  ok('publicada: las celdas y «Guardar borrador» se pueden usar', !!celda && !celda.disabled && !!guardar && !guardar.disabled, `${celda?.outerHTML} ${guardar?.outerHTML}`);
  ok('publicada: desaparece el texto antiguo de «siguiente paso»', !/se incorporará en el siguiente paso/.test(t));
}

// ---------- 4. Borrador sobre una versión publicada ----------
{
  const app = montar({ cuadrante: borrador({ estado: 'publicado', revision: 5, versionEstado: 'borrador', versionPublicada: 4, publicadoAt: '2027-01-11T09:05:00Z' }),
    publicar: [{ data: { publicado: true, idempotente: false, cuadranteId: 'c1', revision: 5, versionPublicada: 5, publicadoAt: '2027-01-12T08:00:00Z', avisos: 1, validacion: valida() } }] });
  await app.semana();
  const t = app.texto();
  ok('borrador nuevo: insignia «Borrador v5»', /Borrador v5/.test(app.raiz.querySelector('.rota-panel .badge')?.textContent || ''));
  ok('borrador nuevo: el equipo sigue viendo la versión 4', /El equipo sigue viendo la versión 4/.test(t), t.slice(-1200));
  await app.clic('[data-action="publish-week"]');
  ok('borrador nuevo: la confirmación dice que solo se avisa a quien cambia', /solo a quien tenga cambios/.test(app.raiz.querySelector('[data-confirmar-publicacion]')?.textContent || ''), app.raiz.querySelector('[data-confirmar-publicacion]')?.textContent);
  await app.clic('[data-action="publish-confirm"]');
  await espera(60);
  ok('borrador nuevo: publica con la revisión 5', ultima(app, 'cp_publicar_cuadrante')?.p_revision_esperada === 5);
  ok('borrador nuevo: un aviso en singular', /1 persona\b/.test(app.texto()), app.texto().slice(0, 600));
}

// ---------- 5. El servidor no lo publica al volver a comprobarlo ----------
{
  const app = montar({ cuadrante: borrador(), publicar: [{ data: { publicado: false, idempotente: false, cuadranteId: 'c1', revision: 4, validacion: conRojo() } }] });
  await app.semana();
  await app.clic('[data-action="publish-week"]');
  await app.clic('[data-action="publish-confirm"]');
  await espera(60);
  const t = app.texto();
  ok('rechazado: dice que no se ha publicado y por qué', /No se ha publicado/.test(t) && /al volver a comprobarlo/.test(t), t.slice(0, 900));
  ok('rechazado: se ven los problemas nuevos', /Impiden publicar \(1\)/.test(t) && /no está disponible en esa franja/.test(t));
  const boton = app.raiz.querySelector('[data-action="publish-week"]');
  ok('rechazado: ya no se puede pulsar «Publicar»', !boton || boton.disabled);
}

// ---------- 6. Errores del servidor ----------
for (const [codigo, texto] of [
  ['cuadra_revision_desactualizada', /Otra persona cambió este cuadrante/],
  ['cuadra_version_ya_publicada', /Esta versión ya está publicada/],
  ['cuadra_local_no_autorizado', /Tu cargo no permite publicar/],
  ['Could not find the function public.cp_publicar_cuadrante in the schema cache', /cuando se active la fase 5/],
]) {
  const app = montar({ cuadrante: borrador(), publicar: [{ error: codigo }] });
  await app.semana();
  await app.clic('[data-action="publish-week"]');
  await app.clic('[data-action="publish-confirm"]');
  await espera(60);
  ok(`error: ${codigo.slice(0, 40)} se explica`, texto.test(app.texto()), app.texto().slice(0, 700));
}

// ---------- 7. Sin red: repetir no publica dos veces ----------
{
  const app = montar({ cuadrante: borrador(), publicar: [{ red: true }, { data: { publicado: true, idempotente: true, cuadranteId: 'c1', revision: 4, versionPublicada: 4, publicadoAt: '2027-01-11T09:05:00Z', avisos: 2, validacion: valida() } }] });
  await app.semana();
  await app.clic('[data-action="publish-week"]');
  await app.clic('[data-action="publish-confirm"]');
  await espera(60);
  ok('sin red: lo dice y que repetir no publica dos veces', /No se ha podido conectar/.test(app.texto()) && /no se publicará dos veces/.test(app.texto()), app.texto().slice(0, 700));
  await app.clic('[data-action="publish-week"]');
  await app.clic('[data-action="publish-confirm"]');
  await espera(60);
  const [a, b] = todas(app, 'cp_publicar_cuadrante');
  ok('sin red: el segundo intento usa la misma operación', !!a && !!b && a.p_operation_id === b.p_operation_id, JSON.stringify([a, b]));
  ok('sin red: al final queda publicado', /Cuadrante publicado/.test(app.texto()));
}

// ---------- 8. Mi cuadrante: avisos ----------
function montarPropio({ errorMarcar = null } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'https://preview.test/cuadra-pro/index.html?vista=mi-cuadrante', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  const llamadas = [];
  const fetches = [];
  let avisos = [
    { id: 'a1', tipo: 'publicado', cuadranteId: 'c1', fechaInicio: mas(SEMANA, 7), fechaFin: mas(SEMANA, 13), localId: 'loc-prueba', localNombre: 'Local de prueba', versionPublicada: 1, creadoAt: '2027-01-11T09:05:00Z' },
    { id: 'a2', tipo: 'modificado', cuadranteId: 'c2', fechaInicio: mas(SEMANA, 14), fechaFin: mas(SEMANA, 20), localId: 'loc-prueba', localNombre: 'Local de prueba', versionPublicada: 3, creadoAt: '2027-01-11T10:00:00Z' },
  ];
  w.__CUADRA_PRO_API_URL = 'https://api.preview.test';
  w.fetch = async (url) => {
    fetches.push(String(url));
    return { ok: true, json: async () => ({ asignaciones: [], avisos: structuredClone(avisos) }) };
  };
  w.__nubeCliente = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'token-de-prueba' } } }) },
    rpc: async (nombre, args) => {
      llamadas.push([nombre, structuredClone(args)]);
      if (nombre === 'cp_leer_mis_solicitudes_ausencia') return { data: { empleadoId: 'yo', hoy: SEMANA, solicitudes: [], ausencias: [], ausenciasLegibles: true }, error: null };
      if (nombre === 'cp_marcar_avisos_cuadrante_leidos') {
        if (errorMarcar) return { data: null, error: { message: errorMarcar } };
        avisos = avisos.filter((a) => !args.p_ids.includes(a.id));
        return { data: { marcados: args.p_ids.length }, error: null };
      }
      return { data: null, error: { message: 'RPC de prueba no implementado' } };
    },
  };
  w.eval(APP);
  const raiz = w.document.getElementById('app');
  const clic = async (selector) => { const el = raiz.querySelector(selector); if (!el) return false; el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await espera(50); return true; };
  return { w, raiz, llamadas, fetches, clic, texto: () => raiz.textContent.replace(/\s+/g, ' ') };
}
{
  const app = montarPropio();
  await espera(80);
  const lista = app.raiz.querySelector('[data-avisos-cuadrante]');
  const l = lista?.textContent.replace(/\s+/g, ' ') || '';
  ok('avisos: se ven los dos sin leer', lista?.querySelectorAll('[data-aviso]').length === 2, lista?.outerHTML || app.texto().slice(0, 600));
  ok('avisos: dicen si se publicó o cambió, la semana y el local', /Se ha publicado tu cuadrante/.test(l) && /Ha cambiado tu cuadrante/.test(l)
    && l.includes(dm(mas(SEMANA, 7))) && l.includes(dm(mas(SEMANA, 13))) && /Local de prueba/.test(l), l);
  ok('avisos: la lista se anuncia como región con título', !!lista?.querySelector('h3') && lista?.getAttribute('aria-labelledby'), lista?.outerHTML.slice(0, 300));
  await app.clic('[data-action="notice-read"][data-aviso-id="a1"]');
  const m = app.llamadas.find(([n]) => n === 'cp_marcar_avisos_cuadrante_leidos');
  ok('leído: marca solo ese aviso', JSON.stringify(m?.[1]) === JSON.stringify({ p_ids: ['a1'] }), JSON.stringify(m));
  ok('leído: el aviso desaparece de la lista', app.raiz.querySelectorAll('[data-avisos-cuadrante] [data-aviso]').length === 1);
  ok('leído: con un solo aviso no se ofrece «Marcar todos»', !app.raiz.querySelector('[data-action="notice-read-all"]'));
  await app.clic('[data-action="notice-open-week"][data-aviso-id="a2"]');
  ok('ver semana: pide los turnos de esa semana', app.fetches.at(-1)?.includes(`fecha_inicio=${mas(SEMANA, 14)}`), app.fetches.at(-1));
  ok('ver semana: el aviso sigue sin leer', app.raiz.querySelectorAll('[data-avisos-cuadrante] [data-aviso]').length === 1);
}
{
  const app = montarPropio();
  await espera(80);
  await app.clic('[data-action="notice-read-all"]');
  const ms = app.llamadas.filter(([n]) => n === 'cp_marcar_avisos_cuadrante_leidos');
  ok('todos: marca los dos de una vez', ms.length === 1 && JSON.stringify(ms[0][1]) === JSON.stringify({ p_ids: ['a1', 'a2'] }), JSON.stringify(ms));
  ok('todos: sin avisos ya no sale la lista', !app.raiz.querySelector('[data-avisos-cuadrante]'));
}
{
  const app = montarPropio({ errorMarcar: 'cuadra_trabajador_no_vinculado' });
  await espera(80);
  await app.clic('[data-action="notice-read"][data-aviso-id="a1"]');
  const alerta = app.raiz.querySelector('[data-avisos-cuadrante] [role="alert"]');
  ok('leído con error: lo explica junto a la lista y el aviso sigue', /No se han podido marcar/.test(alerta?.textContent || '') && app.raiz.querySelectorAll('[data-avisos-cuadrante] [data-aviso]').length === 2, app.raiz.querySelector('[data-avisos-cuadrante]')?.textContent);
}

if (fallos) { console.log(`FALLOS=${fallos}`); process.exit(1); }
console.log('CUADRA_PRO_FASE5C_PANTALLA_OK');

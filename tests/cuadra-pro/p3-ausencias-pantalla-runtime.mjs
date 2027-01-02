// CUADRA PRO · fase 3D: la pantalla muestra las ausencias y gestiona las solicitudes.
//
// Con datos inventados y un cliente falso (sin red ni base de datos), comprueba que:
// - la cuadrícula marca los días con ausencia registrada en Personal y las solicitudes pendientes;
// - sin permiso para ver el tipo, la celda dice «Ausencia» y no el tipo;
// - avisa de las personas cuyas ausencias de Personal no se pueden leer;
// - «Pasar las ausencias de Personal al borrador» rellena solo los días vacíos o libres,
//   no toca los turnos y obliga a guardar;
// - el panel «Solicitudes de ausencia» muestra nota, coincidencias y turnos afectados,
//   aprueba y rechaza (con motivo) con cp_resolver_solicitud_ausencia y la revisión leída;
// - aprobar no vuelve a leer ni cambia el borrador;
// - «Buscar sustituto» solo aparece con el motor conectado y pide solo esos días;
// - «Mi cuadrante» permite pedir (Vacaciones u Otro), ver «Mis solicitudes» y retirar.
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
  else { fallos++; console.log(`[FAIL] ${nombre}${detalle ? ` — ${String(detalle).slice(0, 400)}` : ''}`); }
}
const espera = (ms = 20) => new Promise((s) => setTimeout(s, ms));

function lunes(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function mas(isoDia, n) { const d = new Date(`${isoDia}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); }
const SEMANA = iso(lunes());
const dm = (isoDia) => `${isoDia.slice(8, 10)}/${isoDia.slice(5, 7)}`;

function equipoBase() {
  return [
    { id: 'e1', nombre: 'Persona Uno', puesto: 'barra', contratos: [], puestosCualificados: ['barra'], disponibilidades: [], ausenciasLegibles: true,
      ausencias: [{ id: 'au1', tipo: 'Vacaciones', estadoCelda: 'vacaciones', tipoVisible: true, fechaInicio: mas(SEMANA, 2), fechaFin: mas(SEMANA, 3) }], solicitudesAusencia: [] },
    { id: 'e2', nombre: 'Persona Dos', puesto: 'cocina', contratos: [], puestosCualificados: [], disponibilidades: [], ausenciasLegibles: true,
      ausencias: [{ id: 'au2', tipo: 'Ausencia', estadoCelda: 'ausencia', tipoVisible: false, fechaInicio: mas(SEMANA, 4), fechaFin: mas(SEMANA, 4) }],
      solicitudesAusencia: [{ id: 's1', tipo: 'Vacaciones', estado: 'pendiente', fechaInicio: mas(SEMANA, 5), fechaFin: mas(SEMANA, 6), revision: 1 }] },
    { id: 'e3', nombre: 'Persona Tres', puesto: 'barra', contratos: [], puestosCualificados: [], disponibilidades: [], ausenciasLegibles: false, ausencias: [], solicitudesAusencia: [] },
  ];
}
function solicitudesBase() {
  return [
    { id: 's1', empleadoId: 'e2', empleadoNombre: 'Persona Dos', tipo: 'Vacaciones', estado: 'pendiente', fechaInicio: mas(SEMANA, 5), fechaFin: mas(SEMANA, 6), dias: 2, revision: 1,
      nota: 'Boda de un familiar', puedeResolver: true,
      coincidencias: [{ empleadoId: 'e1', empleadoNombre: 'Persona Uno', origen: 'registrada', fechaInicio: mas(SEMANA, 5), fechaFin: mas(SEMANA, 5) }],
      turnosAfectados: [{ fecha: mas(SEMANA, 5), estado: 'asignado', estadoCuadrante: 'borrador' }] },
    { id: 's2', empleadoId: 'e3', empleadoNombre: 'Persona Tres', tipo: 'Ausencia', estado: 'pendiente', fechaInicio: mas(SEMANA, 1), fechaFin: mas(SEMANA, 1), dias: 1, revision: 1,
      puedeResolver: false, coincidencias: [], turnosAfectados: [] },
    { id: 's3', empleadoId: 'e1', empleadoNombre: 'Persona Uno', tipo: 'Vacaciones', estado: 'aprobada', fechaInicio: mas(SEMANA, 2), fechaFin: mas(SEMANA, 3), dias: 2, revision: 2,
      nota: null, puedeResolver: false, coincidencias: [], turnosAfectados: [{ fecha: mas(SEMANA, 2), estado: 'asignado', estadoCuadrante: 'borrador' }] },
  ];
}
function validacion() {
  return {
    estado: 'con_errores', validoParaPublicar: false, coberturaConfigurada: false, cobertura: [],
    conflictos: [
      { codigo: 'turno_en_ausencia', severidad: 'rojo', empleadoId: 'e1', fecha: mas(SEMANA, 2), texto: 'La persona tiene una ausencia registrada en Personal este día y el cuadrante le pone trabajo.' },
      { codigo: 'solicitud_pendiente', severidad: 'naranja', empleadoId: 'e2', fecha: mas(SEMANA, 5), texto: 'Hay una solicitud de ausencia sin responder para estos días.' },
    ],
    resumen: { rojo: 1, naranja: 1, azul: 0 },
    horas: [{ empleadoId: 'e1', semanaInicio: SEMANA, semanaFin: mas(SEMANA, 6), minutosPlanificados: 480, minutosObjetivo: 2400, diferenciaMinutos: null, estado: 'pendiente_ausencias' }],
    pendientes: ['descansos', 'reglas de convenio'], validadoAt: '2027-01-11T09:05:00Z',
  };
}

function montar({ api = false, errorResolver = null, errorSolicitudes = null } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'https://preview.test/cuadra-pro/index.html?empresaId=emp-prueba&localId=loc-prueba', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  const llamadas = [];
  const fetches = [];
  let solicitudes = solicitudesBase();
  let revisionBorrador = 4;
  const asignaciones = () => [
    { empleadoId: 'e1', fecha: mas(SEMANA, 2), estado: 'asignado', bloqueado: false, tramos: [{ inicio: `${mas(SEMANA, 2)}T07:00:00Z`, fin: `${mas(SEMANA, 2)}T15:00:00Z`, minutosEfectivos: 480, puestoId: 'barra' }] },
    { empleadoId: 'e2', fecha: mas(SEMANA, 4), estado: 'libre', bloqueado: false, tramos: [] },
  ];
  if (api) {
    w.__CUADRA_PRO_API_URL = 'https://motor.test';
    w.fetch = async (url, opts) => { fetches.push([String(url), JSON.parse(opts?.body || '{}')]); return { ok: true, json: async () => ({ proposalId: 'p1', solverStatus: 'OPTIMAL', periodo: { fechaInicio: SEMANA, fechaFin: mas(SEMANA, 6) }, propuestas: [], diagnostics: [] }) }; };
  }
  w.__nubeCliente = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'token-de-prueba' } } }) },
    rpc: async (nombre, args) => {
      llamadas.push([nombre, structuredClone(args)]);
      if (nombre === 'cp_leer_config_local') return { data: { revision: 3, zonaHoraria: 'Europe/Madrid', configuracion: { puestos: ['barra', 'cocina'], plantillas: [], necesidades: [] } }, error: null };
      if (nombre === 'cp_leer_equipo_planificacion') return { data: { empleados: equipoBase() }, error: null };
      if (nombre === 'cp_leer_cuadrante') return { data: { existe: true, cuadranteId: 'c1', revision: revisionBorrador, estado: 'borrador', snapshotRevision: { configLocal: 3 }, validacion: validacion(), asignaciones: asignaciones() }, error: null };
      if (nombre === 'cp_guardar_borrador') { revisionBorrador++; return { data: { cuadranteId: 'c1', revision: revisionBorrador, estado: 'borrador', validacionEstado: 'con_errores', ...validacion() }, error: null }; }
      if (nombre === 'cp_leer_solicitudes_ausencia') {
        if (errorSolicitudes) return { data: null, error: { message: errorSolicitudes } };
        return { data: { fechaInicio: args.p_fecha_inicio, fechaFin: args.p_fecha_fin, solicitudes: structuredClone(solicitudes) }, error: null };
      }
      if (nombre === 'cp_resolver_solicitud_ausencia') {
        if (errorResolver) return { data: null, error: { message: errorResolver } };
        const s = solicitudes.find((x) => x.id === args.p_solicitud_id);
        s.estado = args.p_decision === 'aprobar' ? 'aprobada' : 'rechazada'; s.revision++; s.puedeResolver = false; s.motivoRespuesta = args.p_motivo;
        return { data: { replay: false, solicitud: structuredClone(s) }, error: null };
      }
      return { data: null, error: { message: 'RPC de prueba no implementado' } };
    },
  };
  w.eval(APP);
  const raiz = w.document.getElementById('app');
  const clic = async (selector, texto = null) => {
    const el = [...raiz.querySelectorAll(selector)].find((x) => texto == null || x.textContent.includes(texto));
    if (!el) return false;
    el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await espera();
    return true;
  };
  const celda = (emp, dia) => raiz.querySelector(`[data-action="edit-cell"][data-employee="${emp}"][data-date="${mas(SEMANA, dia)}"]`)?.closest('td');
  return { w, raiz, llamadas, fetches, clic, celda, texto: () => raiz.textContent.replace(/\s+/g, ' ') };
}
const cuenta = (app, nombre) => app.llamadas.filter(([n]) => n === nombre).length;

// ---------- 1. Cuadrícula ----------
{
  const app = montar();
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  const c12 = app.celda('e1', 2), c13 = app.celda('e1', 3), c24 = app.celda('e2', 4), c25 = app.celda('e2', 5), c10 = app.celda('e1', 0);
  ok('celda: el día con vacaciones registradas lo indica', !!c13 && c13.hasAttribute('data-ausencia') && /Vacaciones en Personal/.test(c13.textContent), c13?.outerHTML);
  ok('celda: un turno dentro de la ausencia sigue visible y marcado', !!c12 && /Vacaciones en Personal/.test(c12.textContent) && /Barra|barra|Turno|\d\d:\d\d/.test(c12.textContent), c12?.textContent);
  ok('celda: sin permiso para ver el tipo dice «Ausencia en Personal»', !!c24 && /Ausencia en Personal/.test(c24.textContent) && !/Vacaciones|Baja/.test(c24.textContent), c24?.textContent);
  ok('celda: la solicitud pendiente se ve en sus días', !!c25 && /Solicitud pendiente/.test(c25.textContent), c25?.textContent);
  ok('celda: un día sin ausencia no lleva marca', !!c10 && !c10.hasAttribute('data-ausencia') && !/en Personal/.test(c10.textContent), c10?.outerHTML);
  const t = app.texto();
  ok('aviso: nombra a quien tiene las ausencias ilegibles', /No se pueden leer las ausencias de Personal de Persona Tres/.test(t), t.slice(0, 800));
  ok('avisos: el rojo de turno en ausencia sale en «Impiden publicar»', /Impiden publicar \(1\)/.test(t) && /ausencia registrada en Personal este día/.test(t));
  ok('horas: la semana con ausencias dice «Pendiente de ausencias»', /Pendiente de ausencias/.test(t));

  // ---------- 2. Pasar las ausencias al borrador ----------
  const boton = app.raiz.querySelector('[data-action="apply-absences"]');
  ok('pasar: hay botón «Pasar las ausencias de Personal al borrador»', !!boton && !boton.disabled && /Pasar las ausencias de Personal al borrador/.test(boton.textContent), boton?.outerHTML);
  const guardadosAntes = cuenta(app, 'cp_guardar_borrador');
  await app.clic('[data-action="apply-absences"]');
  const t2 = app.texto();
  ok('pasar: no guarda por su cuenta', cuenta(app, 'cp_guardar_borrador') === guardadosAntes);
  ok('pasar: el día vacío pasa a Vacaciones', /Vacaciones/.test(app.celda('e1', 3)?.querySelector('[data-action="edit-cell"]')?.textContent || ''), app.celda('e1', 3)?.textContent);
  ok('pasar: el día libre pasa a Ausencia', /Ausencia/.test(app.celda('e2', 4)?.querySelector('[data-action="edit-cell"]')?.textContent || ''), app.celda('e2', 4)?.textContent);
  ok('pasar: dice cuántos días ha pasado y qué turno no ha tocado', /2 días pasados al borrador/.test(t2) && /1 día tiene turno y no se ha cambiado/.test(t2), t2.slice(0, 600));
  ok('pasar: pide guardar y «Comprobar de nuevo» queda bloqueado', /Guarda el borrador/.test(t2) && app.raiz.querySelector('[data-action="revalidate-week"]')?.disabled === true);
  await app.clic('[data-action="save-week"]');
  await espera(40);
  const g = app.llamadas.filter(([n]) => n === 'cp_guardar_borrador').at(-1)?.[1];
  const de = (emp, dia) => g?.p_asignaciones.find((a) => a.empleadoId === emp && a.fecha === mas(SEMANA, dia));
  ok('guardar: envía vacaciones, ausencia y deja el turno', de('e1', 3)?.estado === 'vacaciones' && de('e2', 4)?.estado === 'ausencia' && de('e1', 2)?.estado === 'asignado' && (de('e1', 3)?.tramos || []).length === 0, JSON.stringify(g?.p_asignaciones));
}

// ---------- 3. Panel de solicitudes ----------
{
  const app = montar();
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  const leida = app.llamadas.find(([n]) => n === 'cp_leer_solicitudes_ausencia');
  ok('solicitudes: se leen para la semana del local', !!leida && leida[1].p_empresa_id === 'emp-prueba' && leida[1].p_local_id === 'loc-prueba' && leida[1].p_fecha_inicio === SEMANA && leida[1].p_fecha_fin === mas(SEMANA, 6), JSON.stringify(leida));
  const panel = app.raiz.querySelector('[data-panel-solicitudes]');
  ok('solicitudes: hay panel «Solicitudes de ausencia»', !!panel && /Solicitudes de ausencia/.test(panel.textContent));
  const s1 = panel?.querySelector('[data-solicitud="s1"]');
  const t1 = s1?.textContent.replace(/\s+/g, ' ') || '';
  ok('solicitud: persona, tipo, fechas y días', /Persona Dos/.test(t1) && /Vacaciones/.test(t1) && t1.includes(dm(mas(SEMANA, 5))) && t1.includes(dm(mas(SEMANA, 6))) && /2 días/.test(t1), t1);
  ok('solicitud: enseña la nota', /Boda de un familiar/.test(t1), t1);
  ok('solicitud: coincidencias con otras personas', /Coincide con/.test(t1) && /Persona Uno/.test(t1), t1);
  ok('solicitud: turnos afectados en el cuadrante', /1 turno en el cuadrante/.test(t1) && t1.includes(dm(mas(SEMANA, 5))), t1);
  ok('solicitud: botones Aprobar y Rechazar', !!s1?.querySelector('[data-action="approve-request"]') && !!s1?.querySelector('[data-action="reject-request"]'));
  const s2 = panel?.querySelector('[data-solicitud="s2"]');
  ok('solicitud sin permiso: sin botones y lo explica', !!s2 && !s2.querySelector('[data-action="approve-request"]') && /No puedes resolverla/.test(s2.textContent), s2?.textContent);
  const s3 = panel?.querySelector('[data-solicitud="s3"]');
  ok('solicitud aprobada: sale como «Aprobada»', !!s3 && /Aprobada/.test(s3.textContent), s3?.textContent);
  ok('sustituto: sin motor conectado no hay botón', !app.raiz.querySelector('[data-action="find-substitute"]'));

  // Aprobar
  const cuadrantesAntes = cuenta(app, 'cp_leer_cuadrante'), equiposAntes = cuenta(app, 'cp_leer_equipo_planificacion');
  await app.clic('[data-action="approve-request"][data-request="s1"]');
  await espera(30);
  const r = app.llamadas.find(([n]) => n === 'cp_resolver_solicitud_ausencia');
  ok('aprobar: llama con la revisión leída', !!r && r[1].p_solicitud_id === 's1' && r[1].p_decision === 'aprobar' && r[1].p_revision_esperada === 1 && r[1].p_motivo == null, JSON.stringify(r));
  ok('aprobar: confirma y avisa del turno afectado', /Solicitud aprobada y registrada en Personal/.test(app.texto()) && /1 turno/.test(app.texto()), app.texto().slice(0, 500));
  ok('aprobar: vuelve a leer equipo y solicitudes, no el borrador', cuenta(app, 'cp_leer_cuadrante') === cuadrantesAntes && cuenta(app, 'cp_leer_equipo_planificacion') > equiposAntes && cuenta(app, 'cp_leer_solicitudes_ausencia') >= 2);
  ok('aprobar: la solicitud ya no ofrece botones', !app.raiz.querySelector('[data-solicitud="s1"] [data-action="approve-request"]'));
}
{
  const app = montar();
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  await app.clic('[data-action="reject-request"][data-request="s1"]');
  const dialogo = app.raiz.querySelector('[role="dialog"]');
  ok('rechazar: abre una ventana con el motivo', !!dialogo && !!dialogo.querySelector('textarea[data-reject-reason]') && /Rechazar la solicitud · Persona Dos/.test(dialogo.textContent), dialogo?.outerHTML.slice(0, 300));
  await app.clic('[data-action="confirm-reject"]');
  ok('rechazar: sin motivo no llama al servidor y lo pide', cuenta(app, 'cp_resolver_solicitud_ausencia') === 0 && /Escribe el motivo del rechazo/.test(app.texto()));
  const area = app.raiz.querySelector('textarea[data-reject-reason]');
  if (area) area.value = 'Coincide con el inventario anual';
  await app.clic('[data-action="confirm-reject"]');
  await espera(30);
  const r = app.llamadas.find(([n]) => n === 'cp_resolver_solicitud_ausencia');
  ok('rechazar: llama con el motivo', !!r && r[1].p_decision === 'rechazar' && r[1].p_motivo === 'Coincide con el inventario anual' && r[1].p_revision_esperada === 1, JSON.stringify(r));
  ok('rechazar: cierra la ventana y confirma', !app.raiz.querySelector('[role="dialog"]') && /Solicitud rechazada/.test(app.texto()));
}
{
  const app = montar({ errorResolver: 'cuadra_revision_desactualizada' });
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  const antes = cuenta(app, 'cp_leer_solicitudes_ausencia');
  await app.clic('[data-action="approve-request"][data-request="s1"]');
  await espera(30);
  ok('aprobar: si otra persona la cambió, lo dice y vuelve a leer', /Otra persona cambió esta solicitud/.test(app.texto()) && cuenta(app, 'cp_leer_solicitudes_ausencia') > antes, app.texto().slice(0, 400));
}
{
  const app = montar({ errorSolicitudes: 'cuadra_local_no_autorizado' });
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  const t = app.texto();
  ok('solicitudes: sin acceso a Personal lo explica y la semana se ve', /No tienes acceso a las ausencias del personal de este local/.test(t) && !!app.celda('e1', 0), t.slice(0, 500));
}
{
  const app = montar({ errorSolicitudes: 'function public.cp_leer_solicitudes_ausencia does not exist' });
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  ok('solicitudes: sin la fase 3 en la base lo dice', /Las solicitudes de ausencia estarán disponibles cuando se active la fase 3/.test(app.texto()));
}

// ---------- 4. Buscar sustituto ----------
{
  const app = montar({ api: true });
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  const b = app.raiz.querySelector('[data-solicitud="s3"] [data-action="find-substitute"]');
  ok('sustituto: con motor, la aprobada con turnos lo ofrece', !!b && /Buscar sustituto/.test(b.textContent), app.raiz.querySelector('[data-solicitud="s3"]')?.outerHTML.slice(0, 400));
  ok('sustituto: la pendiente no lo ofrece', !app.raiz.querySelector('[data-solicitud="s1"] [data-action="find-substitute"]'));
  await app.clic('[data-solicitud="s3"] [data-action="find-substitute"]');
  await espera(30);
  const f = app.fetches.find(([u]) => u.endsWith('/v1/propuestas/generar'));
  ok('sustituto: pide propuesta solo para esos días', !!f && f[1].fecha_inicio === SEMANA && f[1].fecha_fin === mas(SEMANA, 6) && f[1].regenerar_desde === mas(SEMANA, 2) && f[1].regenerar_hasta === mas(SEMANA, 3) && f[1].solo_celdas_vacias === false, JSON.stringify(f));
  ok('propuesta: ya no dice que las ausencias no se comprueban', !/Las ausencias y los descansos aún no se comprueban/.test(app.texto()) && /Los descansos aún no se comprueban/.test(app.texto()), app.texto().match(/Propuesta guardada.{0,200}/)?.[0]);
}

// ---------- 5. Mi cuadrante ----------
function montarPropio({ errorLeer = null, fallarRed = 0, errorPedir = null } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'https://preview.test/cuadra-pro/index.html?vista=mi-cuadrante', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  const llamadas = [];
  let fallos = fallarRed;
  const mias = [
    { id: 'm1', empleadoId: 'yo', tipo: 'Vacaciones', estado: 'pendiente', fechaInicio: mas(SEMANA, 14), fechaFin: mas(SEMANA, 18), dias: 5, revision: 1, nota: 'Viaje', motivoRespuesta: null },
    { id: 'm2', empleadoId: 'yo', tipo: 'Otro', estado: 'rechazada', fechaInicio: mas(SEMANA, 7), fechaFin: mas(SEMANA, 7), dias: 1, revision: 2, nota: null, motivoRespuesta: 'Coincide con el inventario anual' },
  ];
  w.__nubeCliente = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'token-de-prueba' } } }) },
    rpc: async (nombre, args) => {
      llamadas.push([nombre, structuredClone(args)]);
      if (nombre === 'cp_leer_mis_solicitudes_ausencia') {
        if (errorLeer) return { data: null, error: { message: errorLeer } };
        return { data: { empleadoId: 'yo', hoy: SEMANA, solicitudes: structuredClone(mias), ausencias: [{ id: 'a9', tipo: 'Vacaciones', estadoCelda: 'vacaciones', fechaInicio: mas(SEMANA, 28), fechaFin: mas(SEMANA, 30) }], ausenciasLegibles: true }, error: null };
      }
      if (nombre === 'cp_solicitar_ausencia') {
        if (fallos > 0) { fallos--; throw new TypeError('Failed to fetch'); }
        if (errorPedir) return { data: null, error: { message: errorPedir } };
        mias.unshift({ id: 'm3', empleadoId: 'yo', tipo: args.p_tipo, estado: 'pendiente', fechaInicio: args.p_fecha_inicio, fechaFin: args.p_fecha_fin, dias: 1, revision: 1, nota: args.p_nota });
        return { data: { replay: false, solicitud: mias[0] }, error: null };
      }
      if (nombre === 'cp_retirar_solicitud_ausencia') { const s = mias.find((x) => x.id === args.p_solicitud_id); s.estado = 'retirada'; s.revision++; return { data: { solicitud: s }, error: null }; }
      return { data: null, error: { message: 'RPC de prueba no implementado' } };
    },
  };
  w.eval(APP);
  const raiz = w.document.getElementById('app');
  const clic = async (selector) => { const el = raiz.querySelector(selector); if (!el) return false; el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await espera(); return true; };
  const poner = (selector, valor) => { const el = raiz.querySelector(selector); if (el) el.value = valor; return !!el; };
  return { w, raiz, llamadas, clic, poner, texto: () => raiz.textContent.replace(/\s+/g, ' ') };
}
{
  const app = montarPropio();
  await espera(60);
  const form = app.raiz.querySelector('[data-form-solicitud]');
  const tipos = [...(form?.querySelectorAll('select[data-request-field="tipo"] option') || [])].map((o) => o.value);
  ok('mi cuadrante: formulario para pedir vacaciones o ausencia', !!form && JSON.stringify(tipos) === '["Vacaciones","Otro"]', form?.outerHTML.slice(0, 300));
  ok('mi cuadrante: fechas con el día de hoy como mínimo', form?.querySelector('input[type="date"][data-request-field="fechaInicio"]')?.getAttribute('min') === SEMANA && !!form?.querySelector('input[type="date"][data-request-field="fechaFin"]'));
  ok('mi cuadrante: nota de 300 caracteres y aviso de salud', form?.querySelector('textarea[data-request-field="nota"]')?.getAttribute('maxlength') === '300' && /No escribas datos de salud/.test(form?.textContent || ''));
  const lista = app.raiz.querySelector('[data-mis-solicitudes]');
  const l = lista?.textContent.replace(/\s+/g, ' ') || '';
  ok('mis solicitudes: estado y fechas', /Pendiente/.test(l) && /Rechazada/.test(l) && l.includes(dm(mas(SEMANA, 14))) && l.includes(dm(mas(SEMANA, 18))), l);
  ok('mis solicitudes: el motivo del rechazo', /Coincide con el inventario anual/.test(l), l);
  ok('mis solicitudes: «Retirar» solo en la pendiente', lista?.querySelectorAll('[data-action="withdraw-request"]').length === 1 && !!lista?.querySelector('[data-action="withdraw-request"][data-request="m1"]'));
  ok('mis ausencias: las registradas en Personal', /Ausencias registradas/.test(app.texto()) && app.texto().includes(dm(mas(SEMANA, 28))), app.texto().slice(0, 800));

  await app.clic('[data-action="send-request"]');
  ok('pedir: sin fechas lo dice y no llama', /Indica la fecha de inicio y la de fin/.test(app.texto()) && !app.llamadas.some(([n]) => n === 'cp_solicitar_ausencia'));
  app.poner('[data-request-field="fechaInicio"]', mas(SEMANA, 10));
  app.poner('[data-request-field="fechaFin"]', mas(SEMANA, 9));
  await app.clic('[data-action="send-request"]');
  ok('pedir: fin antes que inicio lo dice', /La fecha de fin no puede ser anterior a la de inicio/.test(app.texto()) && !app.llamadas.some(([n]) => n === 'cp_solicitar_ausencia'));
  app.poner('[data-request-field="fechaInicio"]', mas(SEMANA, 10));
  app.poner('[data-request-field="fechaFin"]', mas(SEMANA, 80));
  await app.clic('[data-action="send-request"]');
  ok('pedir: más de 61 días lo dice', /61 días seguidos/.test(app.texto()) && !app.llamadas.some(([n]) => n === 'cp_solicitar_ausencia'));
  app.poner('[data-request-field="tipo"]', 'Otro');
  app.poner('[data-request-field="fechaInicio"]', mas(SEMANA, 10));
  app.poner('[data-request-field="fechaFin"]', mas(SEMANA, 10));
  app.poner('[data-request-field="nota"]', 'Mudanza');
  await app.clic('[data-action="send-request"]');
  await espera(30);
  const p = app.llamadas.find(([n]) => n === 'cp_solicitar_ausencia');
  ok('pedir: envía tipo, fechas, nota y operación', !!p && p[1].p_tipo === 'Otro' && p[1].p_fecha_inicio === mas(SEMANA, 10) && p[1].p_fecha_fin === mas(SEMANA, 10) && p[1].p_nota === 'Mudanza' && /^[0-9a-f-]{36}$/.test(p[1].p_operation_id || ''), JSON.stringify(p));
  ok('pedir: confirma y la lista se actualiza', /Solicitud enviada/.test(app.texto()) && !!app.raiz.querySelector('[data-mis-solicitudes] [data-action="withdraw-request"][data-request="m3"]'), app.texto().slice(0, 600));

  await app.clic('[data-action="withdraw-request"][data-request="m1"]');
  await espera(30);
  const rt = app.llamadas.find(([n]) => n === 'cp_retirar_solicitud_ausencia');
  ok('retirar: llama con la revisión leída', !!rt && rt[1].p_solicitud_id === 'm1' && rt[1].p_revision_esperada === 1, JSON.stringify(rt));
  ok('retirar: confirma y queda como «Retirada»', /Solicitud retirada/.test(app.texto()) && /Retirada/.test(app.raiz.querySelector('[data-mis-solicitudes]')?.textContent || ''));
}
{
  const app = montarPropio({ fallarRed: 1 });
  await espera(60);
  app.poner('[data-request-field="fechaInicio"]', mas(SEMANA, 10));
  app.poner('[data-request-field="fechaFin"]', mas(SEMANA, 11));
  await app.clic('[data-action="send-request"]');
  await espera(20);
  ok('pedir: si se corta la conexión lo dice', /No se ha podido confirmar el envío/.test(app.texto()), app.texto().slice(0, 400));
  await app.clic('[data-action="send-request"]');
  await espera(30);
  const ps = app.llamadas.filter(([n]) => n === 'cp_solicitar_ausencia');
  ok('pedir: al reintentar usa la misma operación (no duplica)', ps.length === 2 && ps[0][1].p_operation_id === ps[1][1].p_operation_id, JSON.stringify(ps.map((x) => x[1].p_operation_id)));
}
{
  const app = montarPropio({ errorPedir: 'cuadra_solicitud_solapada' });
  await espera(60);
  app.poner('[data-request-field="fechaInicio"]', mas(SEMANA, 14));
  app.poner('[data-request-field="fechaFin"]', mas(SEMANA, 15));
  await app.clic('[data-action="send-request"]');
  await espera(30);
  ok('pedir: solapada con otra lo explica', /Ya tienes una solicitud pendiente o aprobada en esas fechas/.test(app.texto()), app.texto().slice(0, 400));
}
{
  const app = montarPropio({ errorLeer: 'cuadra_trabajador_no_vinculado' });
  await espera(60);
  ok('mi cuadrante: sin ficha vinculada lo explica y no ofrece el formulario', /Tu usuario no está vinculado a una ficha de Personal/.test(app.texto()) && !app.raiz.querySelector('[data-form-solicitud]'), app.texto().slice(0, 400));
}
{
  const app = montarPropio({ errorLeer: 'function public.cp_leer_mis_solicitudes_ausencia() does not exist' });
  await espera(60);
  ok('mi cuadrante: sin la fase 3 en la base lo dice', /Las solicitudes de ausencia estarán disponibles cuando se active la fase 3/.test(app.texto()) && !app.raiz.querySelector('[data-form-solicitud]'));
}

if (fallos) { console.log(`FALLOS=${fallos}`); process.exit(1); }
console.log('CUADRA_PRO_FASE3D_PANTALLA_OK');

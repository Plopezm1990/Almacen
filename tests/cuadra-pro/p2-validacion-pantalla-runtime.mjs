// CUADRA PRO · fase 2D: la pantalla muestra la validación del servidor.
//
// Con datos inventados y un cliente falso (sin red ni base de datos), comprueba que:
// - los avisos del servidor salen agrupados: «Impiden publicar», «Revisar» e «Información»;
// - la pantalla ya no compara por su cuenta las horas con el contrato (lo hace el servidor);
// - la tabla de horas de la semana sale de `validacion.horas`;
// - «Comprobar de nuevo» llama a cp_validar_cuadrante y muestra la hora de la comprobación;
// - con cambios sin guardar, «Comprobar de nuevo» no se puede pulsar y dice por qué;
// - el mensaje al guardar cuenta solo lo que impide publicar (rojo) y nombra lo pendiente;
// - la ficha «Puestos que puede cubrir» guarda con cp_guardar_cualificaciones_empleado;
// - el editor de disponibilidad explica la precedencia de las reglas.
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

function validacionInicial() {
  return {
    estado: 'con_errores', validoParaPublicar: false, coberturaConfigurada: false, cobertura: [],
    conflictos: [
      { codigo: 'sin_cualificacion', severidad: 'rojo', empleadoId: 'e2', fecha: SEMANA, puesto: 'barra', texto: 'La persona no tiene este puesto entre los que puede cubrir.' },
      { codigo: 'jornada_contrato_superada', severidad: 'naranja', empleadoId: 'e1', semanaInicio: SEMANA, semanaFin: mas(SEMANA, 6), texto: 'La semana supera la jornada del contrato.' },
      { codigo: 'cualificacion_sin_configurar', severidad: 'azul', empleadoId: 'e2', fecha: SEMANA, texto: 'No se han indicado los puestos que puede cubrir esta persona.' },
    ],
    resumen: { rojo: 1, naranja: 1, azul: 1 },
    horas: [
      { empleadoId: 'e1', semanaInicio: SEMANA, semanaFin: mas(SEMANA, 6), minutosPlanificados: 2700, minutosObjetivo: 2400, diferenciaMinutos: 300, estado: 'supera' },
      { empleadoId: 'e2', semanaInicio: SEMANA, semanaFin: mas(SEMANA, 6), minutosPlanificados: 480, minutosObjetivo: null, diferenciaMinutos: null, estado: 'sin_contrato' },
    ],
    pendientes: ['descansos', 'reglas de convenio', 'cualificación por puesto'],
    cualificacionPendiente: true,
    validadoAt: '2027-01-11T09:05:00Z',
  };
}
function validacionSegunda() {
  return {
    estado: 'pendiente', validoParaPublicar: false, coberturaConfigurada: false, cobertura: [],
    conflictos: [{ codigo: 'cualificacion_sin_configurar', severidad: 'azul', empleadoId: 'e2', fecha: SEMANA, texto: 'No se han indicado los puestos que puede cubrir esta persona.' }],
    resumen: { rojo: 0, naranja: 0, azul: 1 }, horas: [], pendientes: ['descansos', 'reglas de convenio'],
    cualificacionPendiente: true, validadoAt: '2027-01-11T10:30:00Z',
  };
}

function montar({ puestos = ['barra', 'cocina'], errorCualif = null } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'https://preview.test/cuadra-pro/index.html?empresaId=emp-prueba&localId=loc-prueba', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  const llamadas = [];
  const equipo = [
    { id: 'e1', nombre: 'Persona Uno', puesto: 'barra', contratos: [{ vigenteDesde: '2020-01-01', minutosSemanalesObjetivo: 2400 }], puestosCualificados: ['barra'], revisionCualificaciones: 1, disponibilidades: [] },
    { id: 'e2', nombre: 'Persona Dos', puesto: 'cocina', contratos: [], puestosCualificados: [], revisionCualificaciones: 0, disponibilidades: [] },
  ];
  let revisionBorrador = 4;
  let validacion = validacionInicial();
  const asignaciones = () => [
    // e1: 45 h en la semana; la pantalla antigua compararía esto con el contrato por su cuenta.
    ...[0, 1, 2, 3, 4].map((d) => ({ empleadoId: 'e1', fecha: mas(SEMANA, d), estado: 'asignado', bloqueado: d === 1, tramos: [{ inicio: `${mas(SEMANA, d)}T07:00:00Z`, fin: `${mas(SEMANA, d)}T16:00:00Z`, minutosEfectivos: 540, puestoId: 'barra' }] })),
    { empleadoId: 'e2', fecha: SEMANA, estado: 'asignado', bloqueado: false, tramos: [{ inicio: `${SEMANA}T07:00:00Z`, fin: `${SEMANA}T15:00:00Z`, minutosEfectivos: 480, puestoId: 'barra' }] },
  ];
  w.__nubeCliente = {
    rpc: async (nombre, args) => {
      llamadas.push([nombre, structuredClone(args)]);
      if (nombre === 'cp_leer_config_local') return { data: { revision: 3, zonaHoraria: 'Europe/Madrid', configuracion: { puestos, plantillas: [], necesidades: [] } }, error: null };
      if (nombre === 'cp_leer_equipo_planificacion') return { data: { empleados: structuredClone(equipo) }, error: null };
      if (nombre === 'cp_leer_cuadrante') return { data: { existe: true, cuadranteId: 'c1', revision: revisionBorrador, estado: 'borrador', snapshotRevision: { configLocal: 3 }, validacion: structuredClone(validacion), asignaciones: asignaciones() }, error: null };
      if (nombre === 'cp_validar_cuadrante') { validacion = validacionSegunda(); return { data: { existe: true, cuadranteId: 'c1', revision: revisionBorrador, estadoCuadrante: 'borrador', ...structuredClone(validacion) }, error: null }; }
      if (nombre === 'cp_guardar_borrador') { revisionBorrador++; validacion = validacionSegunda(); return { data: { cuadranteId: 'c1', revision: revisionBorrador, estado: 'borrador', validacionEstado: 'pendiente', ...structuredClone(validacion) }, error: null }; }
      if (nombre === 'cp_guardar_cualificaciones_empleado') {
        if (errorCualif) return { data: null, error: { message: errorCualif } };
        const p = equipo.find((e) => e.id === args.p_empleado_id);
        p.puestosCualificados = args.p_puestos; p.revisionCualificaciones = args.p_revision_esperada + 1;
        return { data: { revision: p.revisionCualificaciones, puestos: args.p_puestos }, error: null };
      }
      if (nombre === 'cp_leer_disponibilidades_empleado') return { data: { revision: 0, reglas: [] }, error: null };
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
  return { w, raiz, llamadas, clic, texto: () => raiz.textContent.replace(/\s+/g, ' ') };
}

// ---------- 1. Semana: avisos agrupados, horas y pendientes ----------
{
  const app = montar();
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  const t = app.texto();
  const grupo = (titulo) => [...app.raiz.querySelectorAll('[data-grupo-avisos]')].find((g) => g.querySelector('h3, h4, strong')?.textContent.includes(titulo));
  const rojo = grupo('Impiden publicar'), naranja = grupo('Revisar'), azul = grupo('Información');
  ok('avisos: grupo «Impiden publicar» con el rojo del servidor', !!rojo && rojo.textContent.includes('no tiene este puesto') && rojo.textContent.includes('Persona Dos'), rojo?.textContent || t.slice(0, 600));
  ok('avisos: el grupo rojo dice cuántos son', !!rojo && /Impiden publicar\s*\(1\)/.test(rojo.textContent), rojo?.textContent);
  ok('avisos: grupo «Revisar» con el naranja y la semana', !!naranja && naranja.textContent.includes('supera la jornada') && /semana del/i.test(naranja.textContent), naranja?.textContent);
  ok('avisos: grupo «Información» con el azul', !!azul && azul.textContent.includes('No se han indicado los puestos'), azul?.textContent);
  ok('avisos: cada aviso va solo en su grupo', !!rojo && !rojo.textContent.includes('supera la jornada') && !!azul && !azul.textContent.includes('no tiene este puesto'));
  ok('la pantalla ya no compara las horas con el contrato por su cuenta', !/objetivo contractual/.test(t), t.match(/.{80}objetivo contractual.{40}/)?.[0]);

  const horas = app.raiz.querySelector('[data-tabla-horas]');
  ok('horas: hay tabla de horas de la semana del servidor', !!horas, t.slice(0, 300));
  const filaUno = [...(horas?.querySelectorAll('tbody tr') || [])].find((r) => r.textContent.includes('Persona Uno'))?.textContent.replace(/\s+/g, ' ') || '';
  const filaDos = [...(horas?.querySelectorAll('tbody tr') || [])].find((r) => r.textContent.includes('Persona Dos'))?.textContent.replace(/\s+/g, ' ') || '';
  ok('horas: planificadas, objetivo y diferencia (45 h, 40 h, +5 h)', /45 h/.test(filaUno) && /40 h/.test(filaUno) && /\+5 h/.test(filaUno) && /Supera el contrato/.test(filaUno), filaUno);
  ok('horas: sin contrato lo dice y no inventa objetivo', /Sin contrato/.test(filaDos) && /8 h/.test(filaDos) && !/\+/.test(filaDos), filaDos);

  ok('publicar: dice qué falta por comprobar con los pendientes del servidor', /Todavía no se puede publicar\. Hay 1 problema que lo impide\. Pendiente: descansos, reglas de convenio y cualificación por puesto\./.test(t), t.slice(0, 1200));
  ok('publicar: fuera el texto fijo antiguo', !/Faltan validaciones de cobertura, disponibilidad, descansos y jornada contractual/.test(t));
  ok('comprobación: muestra la hora y el día de la última comprobación (hora de Madrid)', /Comprobado a las 10:05 del 11\/01/.test(t), t.match(/Comprobad.{0,40}/)?.[0]);

  // ---------- 2. Comprobar de nuevo ----------
  const boton = [...app.raiz.querySelectorAll('[data-action="revalidate-week"]')][0];
  ok('comprobar: hay botón «Comprobar de nuevo» activo', !!boton && !boton.disabled && boton.textContent.includes('Comprobar de nuevo'));
  await app.clic('[data-action="revalidate-week"]');
  await espera(30);
  const llamada = app.llamadas.find(([n]) => n === 'cp_validar_cuadrante');
  ok('comprobar: llama a cp_validar_cuadrante con empresa, local y semana', !!llamada && llamada[1].p_empresa_id === 'emp-prueba' && llamada[1].p_local_id === 'loc-prueba' && llamada[1].p_fecha_inicio === SEMANA && llamada[1].p_fecha_fin === mas(SEMANA, 6), JSON.stringify(llamada));
  const t2 = app.texto();
  ok('comprobar: se actualizan los avisos (ya no hay rojos)', !/Impiden publicar/.test(t2) && /Información/.test(t2), t2.slice(0, 600));
  ok('comprobar: se actualiza la hora', /Comprobado a las 11:30/.test(t2), t2.match(/Comprobad.{0,40}/)?.[0]);

  // ---------- 3. Cambios sin guardar ----------
  await app.clic('[data-action="unlock-cell"]');
  const b2 = app.raiz.querySelector('[data-action="revalidate-week"]');
  ok('sin guardar: «Comprobar de nuevo» no se puede pulsar', !!b2 && b2.disabled);
  ok('sin guardar: dice por qué', /Guarda el borrador para comprobar los cambios/.test(app.texto()));

  // ---------- 4. Mensaje al guardar ----------
  await app.clic('[data-action="save-week"]');
  await espera(40);
  const aviso = app.raiz.querySelector('.notice.ok, .notice.warn, .notice.error');
  const t3 = app.texto();
  ok('guardar: con solo avisos azules no dice «con conflictos»', !/guardado con conflictos/.test(t3), t3.slice(0, 500));
  ok('guardar: dice que nada impide publicar y lo que falta', /Borrador v5 guardado/.test(t3) && /ningún problema que impida publicar/.test(t3) && /Pendiente: descansos y reglas de convenio\./.test(t3), t3.match(/Borrador v5.{0,200}/)?.[0]);
  ok('guardar: el mensaje no es rojo', !!aviso && !aviso.classList.contains('error'), aviso?.className);
}

// ---------- 5. Puestos que puede cubrir ----------
{
  const app = montar();
  await espera(60);
  await app.clic('[data-step="2"]');
  const tabla = app.raiz.querySelector('table');
  const t = app.texto();
  ok('equipo: columna «Puestos que puede cubrir»', /Puestos que puede cubrir/.test(t));
  ok('equipo: muestra los puestos de cada persona o «Sin indicar»', /barra/.test(t) && /Sin indicar/.test(t), t.slice(0, 800));
  ok('equipo: botón «Puestos» por persona', app.raiz.querySelectorAll('[data-action="edit-qualifications"]').length === 2, tabla?.outerHTML.slice(0, 300));
  await app.clic('[data-action="edit-qualifications"][data-employee="e2"]');
  const dialogo = app.raiz.querySelector('[role="dialog"]');
  const casillas = [...(dialogo?.querySelectorAll('input[type="checkbox"][data-qualification]') || [])];
  ok('puestos: se abre una ventana con una casilla por puesto del local', !!dialogo && casillas.length === 2 && casillas.every((c) => !c.checked), dialogo?.outerHTML.slice(0, 400));
  ok('puestos: la ventana tiene título con la persona', /Puestos que puede cubrir · Persona Dos/.test(dialogo?.textContent || ''));
  const cocina = casillas.find((c) => c.dataset.qualification === 'cocina');
  if (cocina) cocina.checked = true;
  await app.clic('[data-action="save-qualifications"]');
  await espera(30);
  const g = app.llamadas.find(([n]) => n === 'cp_guardar_cualificaciones_empleado');
  ok('puestos: guarda con la revisión leída y solo lo marcado', !!g && g[1].p_empleado_id === 'e2' && g[1].p_revision_esperada === 0 && JSON.stringify(g[1].p_puestos) === '["cocina"]' && g[1].p_empresa_id === 'emp-prueba' && g[1].p_local_id === 'loc-prueba', JSON.stringify(g));
  ok('puestos: cierra la ventana y confirma', !app.raiz.querySelector('[role="dialog"]') && /Puestos guardados/.test(app.texto()), app.texto().slice(0, 400));
  ok('puestos: vuelve a leer el equipo y se ve el cambio', app.llamadas.filter(([n]) => n === 'cp_leer_equipo_planificacion').length >= 2 && !/Sin indicar/.test(app.texto()));
}
{
  const app = montar({ errorCualif: 'cuadra_revision_desactualizada' });
  await espera(60);
  await app.clic('[data-step="2"]');
  await app.clic('[data-action="edit-qualifications"][data-employee="e1"]');
  await app.clic('[data-action="save-qualifications"]');
  await espera(30);
  ok('puestos: si otra persona los cambió, lo dice y vuelve a leer', /Otra persona cambió los puestos/.test(app.texto()) && app.llamadas.filter(([n]) => n === 'cp_leer_equipo_planificacion').length >= 2, app.texto().slice(0, 400));
}
{
  const app = montar({ puestos: [] });
  await espera(60);
  await app.clic('[data-step="2"]');
  await app.clic('[data-action="edit-qualifications"][data-employee="e1"]');
  const dialogo = app.raiz.querySelector('[role="dialog"]');
  ok('puestos: sin puestos en el local, lo explica y no ofrece guardar', !!dialogo && /Primero añade los puestos del local/.test(dialogo.textContent) && !dialogo.querySelector('[data-action="save-qualifications"]'), dialogo?.textContent);
}

// ---------- 6. Editor de disponibilidad: precedencia ----------
{
  const app = montar();
  await espera(60);
  await app.clic('[data-step="2"]');
  await app.clic('[data-action="edit-availability"][data-employee="e1"]');
  await espera(20);
  const d = app.raiz.querySelector('[role="dialog"]')?.textContent.replace(/\s+/g, ' ') || '';
  ok('disponibilidad: explica que la fecha concreta sustituye a la semanal', /Una regla de una fecha concreta sustituye ese día a las reglas semanales del mismo tipo/.test(d), d.slice(0, 600));
  ok('disponibilidad: explica las ventanas positivas y las preferencias', /el turno tiene que caber dentro de esas horas/.test(d) && /Las preferencias solo avisan/.test(d), d.slice(0, 600));
  ok('disponibilidad: fuera el texto antiguo de «pendiente de validación»', !/su uso como límite automático del turno aún está pendiente/.test(d));
}

if (fallos) { console.log(`FALLOS=${fallos}`); process.exit(1); }
console.log('CUADRA_PRO_FASE2D_PANTALLA_OK');

// CUADRA PRO · fase 6D: necesidades especiales, mapa de cobertura, alternativas y control de horas.
//
// Con datos inventados y un cliente falso (sin red ni base de datos), comprueba que:
// - en Configuración cada necesidad puede ser semanal, de temporada o de un día concreto, con
//   etiqueta, y se guarda con el formato que acepta el servidor (y se avisa si falta algo);
// - el cuadrante semanal muestra un mapa de cobertura por horas y días, con texto en cada casilla
//   (no solo color) y filtro por puesto;
// - «Ver alternativas» pide al servidor las personas que pueden cubrir una franja sin cubrir,
//   las enseña con sus motivos y, al elegir una, la pasa al borrador sin guardar nada;
// - desde un turno se puede buscar quién lo sustituye;
// - la pestaña «Control de horas» enseña lo planificado frente a lo fichado, las alertas y la
//   tolerancia del local, que se puede cambiar.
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
  else { fallos++; console.log(`[FAIL] ${nombre}${detalle ? ` — ${String(detalle).slice(0, 600)}` : ''}`); }
}
const espera = (ms = 20) => new Promise((s) => setTimeout(s, ms));
function lunes(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function mas(isoDia, n) { const d = new Date(`${isoDia}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); }
const SEMANA = iso(lunes());
const DOMINGO = mas(SEMANA, 6);

const NECESIDADES = [
  { diaSemana: 1, puesto: 'barra', desde: '10:00', hasta: '12:00', minimo: 1, maximo: null },
  { diaSemana: 6, vigenteDesde: '2027-06-01', vigenteHasta: '2027-09-15', etiqueta: 'Verano', puesto: 'barra', desde: '10:00', hasta: '14:00', minimo: 2, maximo: 3 },
  { fecha: '2027-12-24', etiqueta: 'Nochebuena', puesto: 'barra', desde: '18:00', hasta: '20:00', minimo: 1, maximo: null },
];
const cobertura = () => [
  { fecha: SEMANA, puesto: 'barra', origen: 'general', etiqueta: null, desde: '10:00', hasta: '12:00', minimo: 1, maximo: null, asignados: 0, falta: 1, minutosSinCubrir: 120, exceso: 0, estado: 'falta' },
  { fecha: SEMANA, puesto: 'barra', origen: 'general', etiqueta: null, desde: '12:00', hasta: '14:00', minimo: 1, maximo: null, asignados: 1, falta: 0, minutosSinCubrir: 0, exceso: 0, estado: 'correcto' },
  { fecha: mas(SEMANA, 1), puesto: 'cocina', origen: 'temporada', etiqueta: 'Verano', desde: '10:00', hasta: '11:00', minimo: 1, maximo: 1, asignados: 2, falta: 0, minutosSinCubrir: 0, exceso: 1, estado: 'exceso' },
  { fecha: mas(SEMANA, 4), puesto: 'barra', origen: 'especial', etiqueta: 'Nochebuena', desde: '11:00', hasta: '12:00', minimo: 1, maximo: null, asignados: 0, falta: 1, minutosSinCubrir: 60, exceso: 0, estado: 'falta' },
];
const valida = () => ({ estado: 'valido', validoParaPublicar: false, coberturaConfigurada: true, cobertura: cobertura(), conflictos: [], resumen: { rojo: 0, naranja: 0, azul: 0 }, horas: [], pendientes: [], validadoAt: '2027-01-11T09:00:00Z' });
const turno = { empleadoId: 'e1', fecha: SEMANA, estado: 'asignado', plantillaId: null, bloqueado: false,
  tramos: [{ inicio: `${SEMANA}T12:00:00+01:00`, fin: `${SEMANA}T14:00:00+01:00`, puestoId: 'barra', pausaMinutos: 0, minutosEfectivos: 120 }] };
const borrador = (extra = {}) => ({ existe: true, cuadranteId: 'c1', revision: 4, estado: 'borrador', versionEstado: 'borrador', versionPublicada: null, publicadoAt: null,
  snapshotRevision: { configLocal: 3 }, validacion: valida(), asignaciones: [structuredClone(turno)], ...extra });
const EQUIPO = [
  { id: 'e1', nombre: 'Persona Uno', puesto: 'barra', contratos: [], puestosCualificados: ['barra'], disponibilidades: [], ausenciasLegibles: true, ausencias: [], solicitudesAusencia: [] },
  { id: 'e2', nombre: 'Persona Dos', puesto: 'barra', contratos: [], puestosCualificados: ['barra'], disponibilidades: [], ausenciasLegibles: true, ausencias: [], solicitudesAusencia: [] },
  { id: 'e3', nombre: 'Persona Tres', puesto: 'cocina', contratos: [], puestosCualificados: ['cocina'], disponibilidades: [], ausenciasLegibles: true, ausencias: [], solicitudesAusencia: [] },
];
const alternativas = (extra = {}) => ({ fecha: SEMANA, desde: '10:00', hasta: '12:00', puesto: 'barra', excluido: null, revision: 4, coberturaSinCubrirMinutos: 120,
  pendientes: ['descanso entre jornadas'], nota: 'Son propuestas. Al elegir una se copia al borrador, que se vuelve a comprobar al guardar; ninguna alerta roja se acepta.',
  candidatos: [
    { empleadoId: 'e2', nombre: 'Persona Dos', apto: true, motivos: [], avisos: [{ codigo: 'era_dia_libre', severidad: 'naranja', texto: 'En el borrador este día es libre para esta persona.' }],
      mejoraCoberturaMinutos: 120, horasSemana: { semanaInicio: SEMANA, estado: 'por_debajo', minutosObjetivo: 2400, diferenciaMinutos: -600 } },
    { empleadoId: 'e3', nombre: 'Persona Tres', apto: false, motivos: [{ codigo: 'sin_cualificacion', severidad: 'rojo', texto: 'La persona no tiene este puesto entre los que puede cubrir.' }],
      avisos: [], mejoraCoberturaMinutos: 0, horasSemana: null },
  ], ...extra });
const controlHoras = (extra = {}) => ({ desde: SEMANA, hasta: DOMINGO, zonaHoraria: 'Europe/Madrid', hoy: mas(SEMANA, 3),
  tolerancia: { configurada: false, entradaMinutos: null, salidaMinutos: null, revision: 0 },
  personas: [{ empleadoId: 'e1', nombre: 'Persona Uno' }, { empleadoId: 'e2', nombre: 'Persona Dos' }],
  dias: [
    { empleadoId: 'e1', fecha: SEMANA, planificacion: 'publicada', estadoPlanificado: 'asignado', inicioPlanificado: '09:00', finPlanificado: '13:00',
      minutosPresenciaPlanificada: 240, minutosEfectivosPlanificados: 240, fichajes: [{ entrada: '09:20', salida: '13:05', fechaSalida: SEMANA, manual: false }],
      minutosFichados: 225, diferenciaMinutos: -15,
      incidencias: [{ codigo: 'entrada_diferente', severidad: 'azul', minutos: 20, sentido: 'despues', texto: 'Entró 20 min después de la hora planificada.' }] },
    { empleadoId: 'e1', fecha: mas(SEMANA, 1), planificacion: 'publicada', estadoPlanificado: 'asignado', inicioPlanificado: '09:00', finPlanificado: '13:00',
      minutosPresenciaPlanificada: 240, minutosEfectivosPlanificados: 240, fichajes: [], minutosFichados: 0, diferenciaMinutos: -240,
      incidencias: [{ codigo: 'sin_fichaje', severidad: 'naranja', texto: 'Tenía turno publicado y no hay fichajes en este local.' }] },
    { empleadoId: 'e2', fecha: mas(SEMANA, 2), planificacion: 'publicada', estadoPlanificado: 'libre', inicioPlanificado: null, finPlanificado: null,
      minutosPresenciaPlanificada: 0, minutosEfectivosPlanificados: 0, fichajes: [{ entrada: '17:00', salida: null, fechaSalida: null, manual: true }],
      minutosFichados: 0, diferenciaMinutos: 0,
      incidencias: [{ codigo: 'fichaje_sin_salida', severidad: 'naranja', texto: 'Hay una entrada sin salida; ese tramo no cuenta en las horas fichadas.' },
        { codigo: 'fichaje_sin_turno', severidad: 'naranja', texto: 'Hay fichajes en un día sin turno publicado para esta persona.' }] },
  ],
  semanas: [
    { empleadoId: 'e1', semanaInicio: SEMANA, semanaFin: DOMINGO, minutosEfectivosPlanificados: 480, minutosPresenciaPlanificada: 480, minutosFichados: 225, minutosObjetivo: 2400, diferenciaFichadoMinutos: -255 },
    { empleadoId: 'e2', semanaInicio: SEMANA, semanaFin: DOMINGO, minutosEfectivosPlanificados: 0, minutosPresenciaPlanificada: 0, minutosFichados: 0, minutosObjetivo: null, diferenciaFichadoMinutos: 0 },
  ],
  resumen: { naranja: 3, azul: 1, personas: 2, dias: 3 },
  nota: 'El saldo es informativo. La compensación de horas depende del convenio y CUADRA PRO no la calcula.', ...extra });

function montar({ cuadrante = borrador(), config = {}, respuestas = {} } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'https://preview.test/cuadra-pro/index.html?empresaId=emp-prueba&localId=loc-prueba', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  const llamadas = [];
  const colas = Object.fromEntries(Object.entries(respuestas).map(([k, v]) => [k, [...v]]));
  let actual = structuredClone(cuadrante);
  w.__nubeCliente = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'token-de-prueba' } } }) },
    rpc: async (nombre, args) => {
      llamadas.push([nombre, structuredClone(args)]);
      const cola = colas[nombre];
      if (cola?.length) {
        const r = cola.shift();
        if (r?.red) throw new TypeError('Failed to fetch');
        if (r?.error) return { data: null, error: { message: r.error } };
        return { data: structuredClone(r.data ?? null), error: null };
      }
      if (nombre === 'cp_leer_config_local') return { data: { revision: 3, zonaHoraria: 'Europe/Madrid', intervaloCoberturaMin: 60, configuracion: { puestos: ['barra', 'cocina'], plantillas: [], necesidades: structuredClone(NECESIDADES), ...config } }, error: null };
      if (nombre === 'cp_guardar_config_local') return { data: { revision: 4 }, error: null };
      if (nombre === 'cp_leer_equipo_planificacion') return { data: { empleados: structuredClone(EQUIPO) }, error: null };
      if (nombre === 'cp_leer_cuadrante') return { data: structuredClone(actual), error: null };
      if (nombre === 'cp_leer_solicitudes_ausencia') return { data: { solicitudes: [] }, error: null };
      if (nombre === 'cp_alternativas_turno') return { data: alternativas(), error: null };
      if (nombre === 'cp_leer_control_horas') return { data: controlHoras({ desde: args.p_desde, hasta: args.p_hasta }), error: null };
      if (nombre === 'cp_guardar_tolerancia_fichaje') return { data: { configurada: true, entradaMinutos: args.p_entrada_minutos, salidaMinutos: args.p_salida_minutos, revision: 1, actualizadoAt: '2027-01-11T09:00:00Z' }, error: null };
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
  const cambiar = async (selector, valor) => {
    const el = typeof selector === 'string' ? raiz.querySelector(selector) : selector;
    if (!el) return false;
    if (el.type === 'checkbox') el.checked = valor; else el.value = valor;
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
    await espera(30);
    return true;
  };
  const vista = async (v) => { await espera(40); await clic(`[data-view="${v}"]`); await espera(60); };
  return { w, raiz, llamadas, clic, cambiar, vista, texto: () => raiz.textContent.replace(/\s+/g, ' ') };
}
const ultima = (app, nombre) => app.llamadas.filter(([n]) => n === nombre).at(-1)?.[1];
const todas = (app, nombre) => app.llamadas.filter(([n]) => n === nombre).map(([, a]) => a);
const filas = (app) => [...app.raiz.querySelectorAll('[data-necesidad]')];

// ---------- 1. Necesidades semanales, de temporada y de un día concreto ----------
{
  const app = montar();
  await espera(60);
  await app.clic('[data-step="2"]');
  const [general, temporada, especial] = filas(app);
  ok('necesidades: una fila por necesidad con su tipo', filas(app).length === 3
    && general?.querySelector('[data-need-field="tipo"]')?.value === 'general'
    && temporada?.querySelector('[data-need-field="tipo"]')?.value === 'temporada'
    && especial?.querySelector('[data-need-field="tipo"]')?.value === 'especial', app.raiz.querySelector('[data-necesidades]')?.outerHTML.slice(0, 900));
  ok('necesidades: el tipo se ofrece con palabras del local', /Cada semana/.test(general?.textContent || '') && /Temporada/.test(general?.textContent || '') && /Día concreto/.test(general?.textContent || ''));
  ok('temporada: tiene día de la semana y fechas de inicio y fin',
    temporada?.querySelector('[data-need-field="diaSemana"]')?.value === '6'
    && temporada?.querySelector('[data-need-field="vigenteDesde"]')?.value === '2027-06-01'
    && temporada?.querySelector('[data-need-field="vigenteHasta"]')?.value === '2027-09-15', temporada?.outerHTML);
  ok('día concreto: tiene la fecha y no pide día de la semana',
    especial?.querySelector('[data-need-field="fecha"]')?.value === '2027-12-24' && !especial?.querySelector('[data-need-field="diaSemana"]'), especial?.outerHTML);
  ok('semanal: no pide fechas', !general?.querySelector('[data-need-field="fecha"]') && !general?.querySelector('[data-need-field="vigenteDesde"]'));
  ok('etiqueta: cada fila la tiene, con 60 caracteres como máximo',
    filas(app).every((f) => f.querySelector('[data-need-field="etiqueta"]')?.getAttribute('maxlength') === '60')
    && temporada?.querySelector('[data-need-field="etiqueta"]')?.value === 'Verano', general?.outerHTML);
  ok('accesible: cada campo de la fila tiene nombre', filas(app).every((f) => [...f.querySelectorAll('input,select')].every((el) => (el.getAttribute('aria-label') || '').length > 3)),
    filas(app).flatMap((f) => [...f.querySelectorAll('input,select')].filter((el) => !el.getAttribute('aria-label')).map((el) => el.outerHTML)).join(' '));
  ok('explica cuál vale cada día', /día concreto/i.test(app.texto()) && /temporada/i.test(app.texto()) && /sustituye/i.test(app.texto()) && !/más adelante/.test(app.texto()),
    app.raiz.querySelector('[data-necesidades]')?.textContent.replace(/\s+/g, ' ').slice(0, 600));

  await app.cambiar(general.querySelector('[data-need-field="tipo"]'), 'especial');
  const cambiada = filas(app)[0];
  ok('cambiar el tipo: la fila pasa a pedir la fecha', !!cambiada?.querySelector('[data-need-field="fecha"]') && !cambiada?.querySelector('[data-need-field="diaSemana"]'), cambiada?.outerHTML);
  await app.clic('[data-action="save"]');
  ok('sin fecha: no se guarda y se dice qué falta', todas(app, 'cp_guardar_config_local').length === 0 && /fecha del día concreto/.test(app.texto()), app.raiz.querySelector('.notice')?.textContent);
  await app.cambiar(filas(app)[0].querySelector('[data-need-field="tipo"]'), 'general');
  await app.cambiar(filas(app)[1].querySelector('[data-need-field="vigenteHasta"]'), '2027-05-01');
  await app.clic('[data-action="save"]');
  ok('temporada al revés: no se guarda y se explica', todas(app, 'cp_guardar_config_local').length === 0 && /temporada/i.test(app.raiz.querySelector('.notice')?.textContent || ''), app.raiz.querySelector('.notice')?.textContent);
  await app.cambiar(filas(app)[1].querySelector('[data-need-field="vigenteHasta"]'), '2027-09-30');
  await app.cambiar(filas(app)[2].querySelector('[data-need-field="etiqueta"]'), '  Nochebuena  ');
  await app.clic('[data-action="save"]');
  const enviado = ultima(app, 'cp_guardar_config_local')?.p_configuracion?.necesidades || [];
  ok('guardar: la semanal va sin fechas', enviado[0] && enviado[0].diaSemana === 1 && !('fecha' in enviado[0]) && !('vigenteDesde' in enviado[0]) && !('tipo' in enviado[0]), JSON.stringify(enviado[0]));
  ok('guardar: la de temporada lleva día y las dos fechas', enviado[1]?.diaSemana === 6 && enviado[1]?.vigenteDesde === '2027-06-01' && enviado[1]?.vigenteHasta === '2027-09-30' && enviado[1]?.etiqueta === 'Verano' && !('fecha' in enviado[1]), JSON.stringify(enviado[1]));
  ok('guardar: la de un día concreto lleva la fecha y no el día de la semana', enviado[2]?.fecha === '2027-12-24' && !('diaSemana' in enviado[2]) && !('vigenteDesde' in enviado[2]) && enviado[2]?.etiqueta === 'Nochebuena', JSON.stringify(enviado[2]));
  ok('guardar: no se envían campos internos de la pantalla', enviado.every((n) => Object.keys(n).every((k) => !k.startsWith('_') && k !== 'tipo')), JSON.stringify(enviado));
}

{
  const app = montar();
  await espera(60);
  await app.clic('[data-step="2"]');
  await app.cambiar(filas(app)[0].querySelector('[data-need-field="tipo"]'), 'especial');
  await app.cambiar(filas(app)[0].querySelector('[data-need-field="fecha"]'), '2027-12-31');
  await app.clic('[data-action="save"]');
  const n = ultima(app, 'cp_guardar_config_local')?.p_configuracion?.necesidades?.[0];
  ok('semanal pasada a día concreto: se guarda con la fecha y sin el día de la semana', n?.fecha === '2027-12-31' && !('diaSemana' in n), JSON.stringify(n));
}

// ---------- 2. Mapa de cobertura ----------
{
  const app = montar();
  await app.vista('week');
  const mapa = app.raiz.querySelector('[data-mapa-cobertura]');
  ok('mapa: aparece con un título y una tabla de horas por día', !!mapa && /Mapa de cobertura/.test(mapa.textContent) && !!mapa.querySelector('table'), app.texto().slice(-1500));
  const horas = [...(mapa?.querySelectorAll('tbody th') || [])].map((x) => x.textContent.trim());
  ok('mapa: una fila por intervalo configurado (60 min)', JSON.stringify(horas) === JSON.stringify(['10:00', '11:00', '12:00', '13:00']), JSON.stringify(horas));
  ok('mapa: siete columnas de días', mapa?.querySelectorAll('thead th').length === 8, mapa?.querySelector('thead')?.outerHTML);
  const casilla = (h, d) => mapa?.querySelector(`[data-hora="${h}"][data-fecha="${d}"]`);
  ok('mapa: cada casilla dice el estado con palabras', /Falta 1/.test(casilla('10:00', SEMANA)?.textContent || '') && /Bien/.test(casilla('12:00', SEMANA)?.textContent || '')
    && /Sobra 1/.test(casilla('10:00', mas(SEMANA, 1))?.textContent || '') && /Sin necesidad/.test(casilla('13:00', mas(SEMANA, 2))?.getAttribute('aria-label') || casilla('13:00', mas(SEMANA, 2))?.textContent || ''),
    `${casilla('10:00', SEMANA)?.outerHTML} ${casilla('12:00', SEMANA)?.outerHTML} ${casilla('13:00', mas(SEMANA, 2))?.outerHTML}`);
  ok('mapa: el color acompaña al texto', casilla('10:00', SEMANA)?.classList.contains('heat-bad') && casilla('12:00', SEMANA)?.classList.contains('heat-good') && casilla('10:00', mas(SEMANA, 1))?.classList.contains('heat-warn'));
  ok('mapa: dice si es un día especial o de temporada', /Nochebuena/.test(casilla('11:00', mas(SEMANA, 4))?.getAttribute('title') || '') , casilla('11:00', mas(SEMANA, 4))?.outerHTML);
  await app.cambiar('[data-mapa-puesto]', 'cocina');
  const mapa2 = app.raiz.querySelector('[data-mapa-cobertura]');
  ok('mapa: el filtro por puesto deja solo ese puesto', /Sobra 1/.test(mapa2?.querySelector(`[data-hora="10:00"][data-fecha="${mas(SEMANA, 1)}"]`)?.textContent || '')
    && !/Falta/.test(mapa2?.querySelector('tbody')?.textContent || ''), mapa2?.querySelector('tbody')?.textContent.replace(/\s+/g, ' '));
  const tabla = app.raiz.querySelector('[data-tabla-cobertura]');
  ok('tabla de cobertura: enseña el origen y la etiqueta', /Nochebuena/.test(tabla?.textContent || '') && /Día concreto/.test(tabla?.textContent || '') && /Temporada/.test(tabla?.textContent || ''), tabla?.textContent.replace(/\s+/g, ' ').slice(0, 600));
}

// ---------- 3. Ver alternativas para una franja sin cubrir ----------
{
  const app = montar();
  await app.vista('week');
  const botones = [...app.raiz.querySelectorAll('[data-action="find-alternatives"]')];
  ok('alternativas: solo las franjas sin cubrir tienen «Ver alternativas»', botones.length === 2 && botones.every((b) => /Ver alternativas/.test(b.textContent) && !b.disabled), botones.map((b) => b.outerHTML).join(' '));
  await app.clic(botones[0]);
  await espera(40);
  const a = ultima(app, 'cp_alternativas_turno');
  ok('alternativas: piden la franja con la revisión del borrador', a?.p_empresa_id === 'emp-prueba' && a?.p_local_id === 'loc-prueba' && a?.p_cuadrante_id === 'c1' && a?.p_revision_esperada === 4
    && a?.p_fecha === SEMANA && a?.p_desde === '10:00' && a?.p_hasta === '12:00' && a?.p_puesto === 'barra' && a?.p_excluir_empleado_id === null, JSON.stringify(a));
  const dlg = app.raiz.querySelector('[data-alternativas]');
  ok('alternativas: se abren en una ventana con título', dlg?.getAttribute('role') === 'dialog' && dlg?.getAttribute('aria-modal') === 'true' && !!dlg?.querySelector(`#${dlg.getAttribute('aria-labelledby')}`), dlg?.outerHTML.slice(0, 300));
  const items = [...(dlg?.querySelectorAll('[data-candidato]') || [])];
  ok('alternativas: las personas que pueden cubrirlo van primero', items[0]?.dataset.candidato === 'e2' && /Puede cubrirlo/.test(items[0]?.textContent || '') && /No puede/.test(items[1]?.textContent || ''), items.map((x) => x.textContent.replace(/\s+/g, ' ')).join(' | '));
  ok('alternativas: dicen cuánto cubren y las horas de la semana', /Cubre 2 h que faltan/.test(items[0]?.textContent || '') && /10 h por debajo/.test(items[0]?.textContent || ''), items[0]?.textContent.replace(/\s+/g, ' '));
  ok('alternativas: enseñan los avisos y los motivos', /es libre para esta persona/.test(items[0]?.textContent || '') && /no tiene este puesto/.test(items[1]?.textContent || ''));
  ok('alternativas: quien no puede no se puede elegir', !items[1]?.querySelector('[data-action="alternative-pick"]') && !!items[0]?.querySelector('[data-action="alternative-pick"]'));
  ok('alternativas: avisan de lo que no se comprueba y de que es una propuesta', /descanso entre jornadas/.test(dlg?.textContent || '') && /propuestas/.test(dlg?.textContent || ''));
  ok('alternativas: el foco va a la ventana', dlg?.contains(app.w.document.activeElement), app.w.document.activeElement?.outerHTML);
  const guardadosAntes = todas(app, 'cp_guardar_borrador').length;
  await app.clic(items[0].querySelector('[data-action="alternative-pick"]'));
  const nueva = app.raiz.querySelector(`[data-action="edit-cell"][data-employee="e2"][data-date="${SEMANA}"]`);
  ok('elegir: la persona pasa al borrador en esa franja', /10:00/.test(nueva?.textContent || '') && /12:00/.test(nueva?.textContent || ''), nueva?.outerHTML);
  ok('elegir: la ventana se cierra y se pide guardar', !app.raiz.querySelector('[data-alternativas]') && /Guarda el borrador/.test(app.texto()), app.raiz.querySelector('.notice')?.textContent);
  ok('elegir: no se guarda nada en el servidor sin pulsar «Guardar borrador»', todas(app, 'cp_guardar_borrador').length === guardadosAntes);
  const otra = app.raiz.querySelector('[data-action="find-alternatives"]');
  ok('con cambios sin guardar: no se buscan alternativas y se dice por qué', (!otra || otra.disabled) && /Guarda el borrador para buscar alternativas/.test(app.texto()), otra?.outerHTML);
}
{
  const app = montar({ respuestas: { cp_alternativas_turno: [{ error: 'cuadra_revision_desactualizada' }] } });
  await app.vista('week');
  await app.clic('[data-action="find-alternatives"]');
  await espera(40);
  const dlg = app.raiz.querySelector('[data-alternativas]');
  ok('error: si otra persona cambió el cuadrante se explica en la ventana', /Otra persona ha cambiado este cuadrante/.test(dlg?.textContent || '') && !!dlg?.querySelector('[role="alert"]'), dlg?.textContent);
  await app.clic('[data-action="close-alternatives"]');
  ok('cerrar: la ventana se cierra y el foco vuelve al botón', !app.raiz.querySelector('[data-alternativas]') && app.w.document.activeElement?.dataset?.action === 'find-alternatives', app.w.document.activeElement?.outerHTML);
}
{
  const app = montar({ respuestas: { cp_alternativas_turno: [{ error: 'Could not find the function public.cp_alternativas_turno in the schema cache' }] } });
  await app.vista('week');
  await app.clic('[data-action="find-alternatives"]');
  await espera(40);
  ok('error: sin la función en el servidor se dice que falta activarla', /todavía no está activada/.test(app.raiz.querySelector('[data-alternativas]')?.textContent || ''), app.raiz.querySelector('[data-alternativas]')?.textContent);
}
{
  const app = montar({ cuadrante: borrador({ estado: 'publicado', versionEstado: 'publicada', versionPublicada: 4, publicadoAt: '2027-01-11T09:05:00Z' }) });
  await app.vista('week');
  const b = app.raiz.querySelector('[data-action="find-alternatives"]');
  ok('publicada: no se buscan alternativas y se explica que es sobre un borrador', (!b || b.disabled) && /sobre un borrador/.test(app.texto()), b?.outerHTML);
}

// ---------- 4. Buscar quién sustituye un turno ----------
{
  const app = montar({ respuestas: { cp_alternativas_turno: [{ data: alternativas({ desde: '12:00', hasta: '14:00', excluido: 'e1' }) }] } });
  await app.vista('week');
  await app.clic(`[data-action="edit-cell"][data-employee="e1"][data-date="${SEMANA}"]`);
  const sust = app.raiz.querySelector('[data-action="find-substitute-segment"][data-index="0"]');
  ok('sustituto: cada tramo del turno tiene «Buscar sustituto»', !!sust && /Buscar sustituto/.test(sust.textContent) && !sust.disabled, app.raiz.querySelector('.editor-dialog')?.innerHTML.slice(0, 600));
  await app.clic(sust);
  await espera(40);
  const a = ultima(app, 'cp_alternativas_turno');
  ok('sustituto: pide el tramo sin la persona que falta', a?.p_excluir_empleado_id === 'e1' && a?.p_desde === '12:00' && a?.p_hasta === '14:00' && a?.p_fecha === SEMANA && a?.p_puesto === 'barra', JSON.stringify(a));
  ok('sustituto: la ventana dice a quién se sustituye', /Sustituir a Persona Uno/.test(app.raiz.querySelector('[data-alternativas]')?.textContent || ''), app.raiz.querySelector('[data-alternativas]')?.textContent.slice(0, 300));
  await app.clic('[data-action="alternative-pick"][data-employee="e2"]');
  const e1 = app.raiz.querySelector(`[data-action="edit-cell"][data-employee="e1"][data-date="${SEMANA}"]`);
  const e2 = app.raiz.querySelector(`[data-action="edit-cell"][data-employee="e2"][data-date="${SEMANA}"]`);
  ok('sustituto: el tramo pasa a la otra persona', /12:00/.test(e2?.textContent || '') && /Añadir/.test(e1?.textContent || ''), `${e1?.outerHTML} ${e2?.outerHTML}`);
  ok('sustituto: el editor se cierra y se pide guardar', !app.raiz.querySelector('.editor-dialog') && /Guarda el borrador/.test(app.texto()));
}

// ---------- 5. Control de horas ----------
{
  const app = montar();
  await espera(60);
  const pestaña = app.raiz.querySelector('[data-view="hours"]');
  ok('pestaña: existe «Control de horas»', /Control de horas/.test(pestaña?.textContent || ''), app.raiz.querySelector('.view-tabs')?.outerHTML);
  await app.vista('hours');
  const p = ultima(app, 'cp_leer_control_horas');
  ok('lectura: pide la semana actual del local', p?.p_empresa_id === 'emp-prueba' && p?.p_local_id === 'loc-prueba' && p?.p_desde === SEMANA && p?.p_hasta === DOMINGO, JSON.stringify(p));
  ok('pestaña: queda marcada como actual', app.raiz.querySelector('[data-view="hours"]')?.getAttribute('aria-current') === 'page');
  const t = app.texto();
  ok('resumen: cuenta las alertas por color con palabras', /3 alertas para revisar/.test(t) && /1 aviso informativo/.test(t), t.slice(0, 1200));
  const sem = app.raiz.querySelector('[data-horas-semanas]');
  const fila1 = sem?.querySelector('[data-persona="e1"]');
  ok('semana: planificado, fichado, diferencia y objetivo del contrato', /Persona Uno/.test(fila1?.textContent || '') && /8 h/.test(fila1?.textContent || '') && /3 h 45 min/.test(fila1?.textContent || '')
    && /−4 h 15 min/.test(fila1?.textContent || '') && /40 h/.test(fila1?.textContent || ''), fila1?.textContent.replace(/\s+/g, ' '));
  ok('semana: sin contrato se dice', /Sin contrato/.test(sem?.querySelector('[data-persona="e2"]')?.textContent || ''), sem?.querySelector('[data-persona="e2"]')?.textContent);
  const dias = [...app.raiz.querySelectorAll('[data-horas-dia]')];
  ok('días: cada día con su planificado y sus fichajes', dias.length === 3 && /09:00–13:00/.test(dias[0].textContent) && /09:20–13:05/.test(dias[0].textContent), dias.map((d) => d.textContent.replace(/\s+/g, ' ')).join(' | '));
  ok('días: menos de una hora se escribe en minutos («−15 min», no «−0 h 15 min»)', /−15 min/.test(dias[0].textContent) && !/0 h 15 min/.test(dias[0].textContent), dias[0].textContent.replace(/\s+/g, ' '));
  ok('días: la entrada sin salida y el fichaje manual se dicen', /17:00–sin salida/.test(dias[2]?.textContent || '') && /manual/.test(dias[2]?.textContent || ''), dias[2]?.textContent.replace(/\s+/g, ' '));
  ok('días: las alertas se marcan con su gravedad en texto', /Revisar/.test(dias[1]?.textContent || '') && /no hay fichajes/.test(dias[1]?.textContent || '') && /Información/.test(dias[0]?.textContent || ''), dias[1]?.textContent.replace(/\s+/g, ' '));
  ok('nota: se dice que el saldo es informativo', /informativo/.test(t) && /convenio/.test(t));
  ok('tolerancia: se dice que no está configurada', /Sin tolerancia configurada/.test(app.raiz.querySelector('[data-tolerancia-panel]')?.textContent || ''), app.raiz.querySelector('[data-tolerancia-panel]')?.textContent);
  await app.cambiar('[data-horas-solo-alertas]', true);
  ok('filtro: «Solo días para revisar» deja los días con alertas naranjas', app.raiz.querySelectorAll('[data-horas-dia]').length === 2, app.raiz.querySelectorAll('[data-horas-dia]').length);
  await app.cambiar('[data-horas-solo-alertas]', false);

  await app.cambiar('[data-tolerancia="entrada"]', '200');
  await app.cambiar('[data-tolerancia="salida"]', '10');
  await app.clic('[data-action="save-tolerance"]');
  ok('tolerancia: fuera de 0 a 120 no se guarda y se explica', todas(app, 'cp_guardar_tolerancia_fichaje').length === 0 && /entre 0 y 120/.test(app.raiz.querySelector('[data-tolerancia-panel]')?.textContent || ''), app.raiz.querySelector('[data-tolerancia-panel]')?.textContent);
  await app.cambiar('[data-tolerancia="entrada"]', '5');
  await app.clic('[data-action="save-tolerance"]');
  await espera(40);
  const g = ultima(app, 'cp_guardar_tolerancia_fichaje');
  ok('tolerancia: se guarda con la revisión que había', g?.p_empresa_id === 'emp-prueba' && g?.p_local_id === 'loc-prueba' && g?.p_entrada_minutos === 5 && g?.p_salida_minutos === 10 && g?.p_revision_esperada === 0, JSON.stringify(g));
  ok('tolerancia: después vuelve a leer el control de horas', todas(app, 'cp_leer_control_horas').length === 2);
  ok('tolerancia: se confirma el cambio', /Tolerancia guardada/.test(app.texto()));

  await app.clic('[data-action="hours-prev"]');
  await espera(40);
  const p2 = ultima(app, 'cp_leer_control_horas');
  ok('semana anterior: pide la semana anterior', p2?.p_desde === mas(SEMANA, -7) && p2?.p_hasta === mas(SEMANA, -1), JSON.stringify(p2));
}
{
  const app = montar({ respuestas: { cp_leer_control_horas: [{ data: controlHoras({ dias: [], semanas: [], personas: [], resumen: { naranja: 0, azul: 0, personas: 0, dias: 0 } }) }] } });
  await espera(60);
  await app.vista('hours');
  ok('vacío: se dice que no hay turnos publicados ni fichajes', /No hay turnos publicados ni fichajes/.test(app.texto()), app.texto().slice(0, 900));
}
{
  const app = montar({ respuestas: { cp_leer_control_horas: [{ error: 'cuadra_local_no_autorizado' }] } });
  await espera(60);
  await app.vista('hours');
  ok('sin permiso: se explica con claridad', /No tienes permiso para ver el control de horas de este local/.test(app.texto()), app.texto().slice(0, 900));
}
{
  const app = montar({ respuestas: { cp_leer_control_horas: [{ error: 'Could not find the function public.cp_leer_control_horas in the schema cache' }] } });
  await espera(60);
  await app.vista('hours');
  ok('sin la función: se dice que falta activarla', /todavía no está activado/.test(app.texto()), app.texto().slice(0, 900));
}
{
  const app = montar({ respuestas: { cp_guardar_tolerancia_fichaje: [{ error: 'cuadra_revision_desactualizada' }] } });
  await espera(60);
  await app.vista('hours');
  await app.cambiar('[data-tolerancia="entrada"]', '5');
  await app.cambiar('[data-tolerancia="salida"]', '5');
  await app.clic('[data-action="save-tolerance"]');
  await espera(40);
  ok('tolerancia: si otra persona la cambió se dice y se vuelve a leer', /Otra persona cambió la tolerancia/.test(app.texto()) && todas(app, 'cp_leer_control_horas').length === 2, app.raiz.querySelector('[data-tolerancia-panel]')?.textContent);
}

if (fallos) { console.log(`FALLOS=${fallos}`); process.exit(1); }
console.log('CUADRA_PRO_FASE6D_PANTALLA_OK');

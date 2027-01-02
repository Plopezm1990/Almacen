// CUADRA PRO · fase 4D: pantalla «Reglas laborales» y avisos nuevos del validador.
//
// Con datos inventados y un cliente falso (sin red ni base de datos), comprueba que:
// - la pestaña «Reglas laborales» lee cp_leer_reglas_local del local activo;
// - el Propietario confirma el marco laboral (con contratos y condiciones revisados) y lo retira;
// - «Usar la referencia del Estatuto» rellena los valores sin confirmar la regla;
// - guardar una regla envía lo escrito, y editar una versión usa su id y su revisión;
// - los errores del servidor salen con un texto claro;
// - quien no es Propietario solo consulta (sin formularios ni botones de guardar);
// - en el cuadrante, los avisos de descansos y jornada llevan sus cifras, las horas dicen
//   cuánto cuentan las ausencias y lo pendiente lleva a «Reglas laborales».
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
const SEMANA = iso(lunes());
const REF = 'Real Decreto Legislativo 2/2015 (Estatuto de los Trabajadores)';

function catalogo() {
  return [
    { codigo: 'descanso_entre_jornadas', titulo: 'Descanso entre jornadas', parametros: [{ clave: 'minutosMinimos', tipo: 'minutos', min: 60, max: 1440 }],
      referencia: { parametros: { minutosMinimos: 720 }, fuente: REF, articulo: 'art. 34.3' } },
    { codigo: 'jornada_diaria_maxima', titulo: 'Jornada diaria máxima', parametros: [{ clave: 'minutosMaximos', tipo: 'minutos', min: 60, max: 1440 }],
      referencia: { parametros: { minutosMaximos: 540 }, fuente: REF, articulo: 'art. 34.3' } },
    { codigo: 'pausa_jornada_continuada', titulo: 'Pausa en jornada continuada', parametros: [{ clave: 'umbralMinutos', tipo: 'minutos', min: 60, max: 720 }, { clave: 'pausaMinutos', tipo: 'minutos', min: 5, max: 180 }],
      referencia: { parametros: { umbralMinutos: 360, pausaMinutos: 15 }, fuente: REF, articulo: 'art. 34.4' } },
    { codigo: 'descanso_semanal', titulo: 'Descanso semanal', parametros: [{ clave: 'periodoDias', tipo: 'opcion', opciones: [7, 14] }, { clave: 'diasLibresMinimos', tipo: 'dias', min: 0, max: 14 }, { clave: 'minutosContinuosMinimos', tipo: 'minutos', min: 0, max: 20160 }],
      referencia: { parametros: { periodoDias: 7, diasLibresMinimos: 1, minutosContinuosMinimos: 2160 }, fuente: REF, articulo: 'art. 37.1' } },
    { codigo: 'computo_ausencias', titulo: 'Cómputo de ausencias', parametros: [{ clave: 'diasLaborablesSemana', tipo: 'dias', min: 1, max: 7 }, { clave: 'formacionComputa', tipo: 'si_no' }], referencia: null },
  ];
}
function reglasBase(puedeConfirmar) {
  return {
    puedeConfirmar, catalogo: catalogo(), noSeComprueba: ['festivos', 'jornada anual', 'nocturnidad', 'horas extraordinarias', 'menores de edad'],
    marcos: [{ id: '11111111-1111-4111-8111-111111111111', vigenteDesde: '2026-12-01', vigenteHasta: null, convenio: 'Convenio de hostelería de prueba',
      convenioCodigo: 'CP-001', categoriaCentro: 'Cafetería', plantillaCentro: 6, contratosRevisados: true, otrasCondicionesRevisadas: true,
      fuente: 'Texto del convenio de prueba', nota: null, estado: 'confirmado', revision: 3, confirmadoAt: '2026-12-01T10:00:00Z' }],
    reglas: [{ id: '22222222-2222-4222-8222-222222222222', codigo: 'jornada_diaria_maxima', titulo: 'Jornada diaria máxima', ambito: 'interna',
      aplicabilidad: 'verificada', parametros: { minutosMaximos: 540 }, fuente: 'Norma interna de prueba', articulo: null, nota: null,
      vigenteDesde: '2026-12-01', vigenteHasta: null, revision: 2, confirmadoAt: '2026-12-01T10:00:00Z' }],
  };
}
function validacion() {
  return {
    estado: 'con_errores', validoParaPublicar: false, coberturaConfigurada: false, cobertura: [],
    conflictos: [
      { codigo: 'descanso_entre_jornadas_insuficiente', severidad: 'rojo', empleadoId: 'e1', fecha: mas(SEMANA, 1), minutosDescanso: 600, minutosMinimos: 720,
        texto: 'Entre esta jornada y la anterior hay menos descanso que el mínimo confirmado para el local.' },
      { codigo: 'jornada_diaria_superada', severidad: 'rojo', empleadoId: 'e1', fecha: mas(SEMANA, 2), minutosEfectivos: 600, minutosMaximos: 540,
        texto: 'La jornada de este día supera el máximo de trabajo efectivo confirmado para el local.' },
      { codigo: 'pausa_insuficiente', severidad: 'rojo', empleadoId: 'e1', fecha: mas(SEMANA, 3), minutosBloque: 480, minutosPausa: 0, umbralMinutos: 360, pausaMinutos: 15,
        texto: 'Un bloque seguido de trabajo supera el umbral confirmado para el local y no tiene la pausa mínima.' },
      { codigo: 'descanso_semanal_insuficiente', severidad: 'rojo', empleadoId: 'e1', fecha: SEMANA, semanaInicio: SEMANA, diasLibres: 1, diasLibresMinimos: 2,
        minutosContinuos: 1830, minutosContinuosMinimos: 2160, texto: 'El periodo no llega a los días libres o al descanso seguido mínimos confirmados para el local.' },
      { codigo: 'descanso_semanal_sin_comprobar', severidad: 'azul', fecha: SEMANA, semanaInicio: SEMANA, motivo: 'periodo_incompleto',
        texto: 'El periodo de descanso semanal no cabe entero en este cuadrante ni en cuadrantes publicados del local; no se comprueba.' },
    ],
    resumen: { rojo: 4, naranja: 0, azul: 1 },
    horas: [{ empleadoId: 'e1', semanaInicio: SEMANA, semanaFin: mas(SEMANA, 6), minutosPlanificados: 1920, minutosObjetivo: 2400, minutosAusencias: 480, diferenciaMinutos: 0, estado: 'correcto' }],
    pendientes: ['descanso semanal', 'marco laboral del local'], reglasLegales: 'parciales',
    reglasLaborales: { marcoCompleto: false, aplicadas: ['descanso_entre_jornadas'], pendientes: ['descanso_semanal'], noSeComprueba: ['festivos'] },
    validadoAt: '2027-01-11T09:05:00Z',
  };
}

function montar({ puedeConfirmar = true, errorGuardarRegla = null, sinFase4 = false } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', {
    url: 'https://preview.test/cuadra-pro/index.html?empresaId=emp-prueba&localId=loc-prueba', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  const llamadas = [];
  w.__nubeCliente = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'token-de-prueba' } } }) },
    rpc: async (nombre, args) => {
      llamadas.push([nombre, structuredClone(args)]);
      if (nombre === 'cp_leer_config_local') return { data: { revision: 3, zonaHoraria: 'Europe/Madrid', configuracion: { puestos: ['barra'], plantillas: [], necesidades: [] } }, error: null };
      if (nombre === 'cp_leer_equipo_planificacion') return { data: { empleados: [{ id: 'e1', nombre: 'Persona Uno', puesto: 'barra', contratos: [], puestosCualificados: ['barra'], disponibilidades: [], ausenciasLegibles: true, ausencias: [], solicitudesAusencia: [] }] }, error: null };
      if (nombre === 'cp_leer_cuadrante') return { data: { existe: true, cuadranteId: 'c1', revision: 4, estado: 'borrador', snapshotRevision: { configLocal: 3 }, validacion: validacion(), asignaciones: [] }, error: null };
      if (nombre === 'cp_leer_solicitudes_ausencia') return { data: { solicitudes: [] }, error: null };
      if (nombre === 'cp_leer_reglas_local') {
        if (sinFase4) return { data: null, error: { message: 'Could not find the function public.cp_leer_reglas_local in the schema cache' } };
        return { data: reglasBase(puedeConfirmar), error: null };
      }
      if (nombre === 'cp_guardar_marco_laboral') return { data: { marco: { ...args.p_marco, revision: 1 } }, error: null };
      if (nombre === 'cp_guardar_regla_local') {
        if (errorGuardarRegla) return { data: null, error: { message: errorGuardarRegla } };
        return { data: { regla: { ...args.p_regla, revision: 1 } }, error: null };
      }
      return { data: null, error: { message: 'RPC de prueba no implementado' } };
    },
  };
  w.eval(APP);
  const raiz = w.document.getElementById('app');
  const clic = async (selector, dentro = raiz) => {
    const el = typeof selector === 'string' ? dentro.querySelector(selector) : selector;
    if (!el) return false;
    el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await espera(30);
    return true;
  };
  const poner = (el, valor) => {
    if (!el) return;
    if (el.type === 'checkbox') el.checked = !!valor; else el.value = String(valor);
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  const tarjeta = (codigo) => raiz.querySelector(`[data-regla-codigo="${codigo}"]`);
  return { w, raiz, llamadas, clic, poner, tarjeta, texto: () => raiz.textContent.replace(/\s+/g, ' ') };
}
const ultima = (app, nombre) => app.llamadas.filter(([n]) => n === nombre).at(-1)?.[1];
const cuenta = (app, nombre) => app.llamadas.filter(([n]) => n === nombre).length;

// ---------- 1. Propietario: lectura ----------
{
  const app = montar();
  await espera(40);
  const pestana = app.raiz.querySelector('[data-view="rules"]');
  ok('pestaña: «Reglas laborales» junto a Configuración y Cuadrante', !!pestana && /Reglas laborales/.test(pestana.textContent), app.raiz.querySelector('.view-tabs')?.outerHTML);
  await app.clic('[data-view="rules"]');
  await espera(40);
  const leida = ultima(app, 'cp_leer_reglas_local');
  ok('lectura: pide las reglas del local activo', leida?.p_empresa_id === 'emp-prueba' && leida?.p_local_id === 'loc-prueba', JSON.stringify(leida));
  const t = app.texto();
  ok('lectura: explica que solo el Propietario confirma y que no decide el convenio', /Solo el Propietario confirma/.test(t) && /no decide qué convenio/.test(t), t.slice(0, 800));
  ok('marco: se ve el marco confirmado con su convenio, centro y plantilla', /Convenio de hostelería de prueba/.test(t) && /CP-001/.test(t) && /Cafetería/.test(t) && /6 personas/.test(t) && /Confirmado/.test(t), t.slice(0, 1500));
  ok('reglas: hay una tarjeta por cada regla del catálogo', ['descanso_entre_jornadas', 'jornada_diaria_maxima', 'pausa_jornada_continuada', 'descanso_semanal', 'computo_ausencias'].every((c) => app.tarjeta(c)));
  const jornada = app.tarjeta('jornada_diaria_maxima')?.textContent.replace(/\s+/g, ' ') || '';
  ok('reglas: la versión confirmada dice su valor, su ámbito y «Confirmada»', /9 h/.test(jornada) && /Interna del local/.test(jornada) && /Confirmada/.test(jornada), jornada);
  ok('reglas: sin versión, la regla dice que falta confirmarla', /Sin confirmar/.test(app.tarjeta('descanso_semanal')?.textContent || ''));
  ok('lista: dice lo que CUADRA PRO no comprueba', /No se comprueba/.test(t) && /festivos/.test(t) && /menores de edad/.test(t));

  // ---------- 2. Marco laboral ----------
  const form = app.raiz.querySelector('[data-form-marco]');
  ok('marco: el Propietario tiene el formulario del marco', !!form);
  await app.clic('[data-action="marco-guardar"]');
  ok('marco: sin datos no llama al servidor y dice qué falta dentro del formulario', cuenta(app, 'cp_guardar_marco_laboral') === 0 && /Completa/.test(app.raiz.querySelector('[data-form-marco] [role="alert"]')?.textContent || ''), app.texto().slice(0, 600));
  const campo = (k) => app.raiz.querySelector(`[data-form-marco] [data-marco="${k}"]`);
  app.poner(campo('vigenteDesde'), '2027-02-01');
  app.poner(campo('convenio'), 'Convenio nuevo de prueba');
  app.poner(campo('convenioCodigo'), 'CP-002');
  app.poner(campo('categoriaCentro'), 'Cafetería');
  app.poner(campo('plantillaCentro'), '7');
  app.poner(campo('fuente'), 'Boletín de prueba');
  await app.clic('[data-action="marco-guardar"]');
  ok('marco: sin marcar contratos y condiciones revisados no se confirma', cuenta(app, 'cp_guardar_marco_laboral') === 0 && /contratos/.test(app.texto()), app.texto().slice(0, 600));
  app.poner(app.raiz.querySelector('[data-form-marco] [data-marco="contratosRevisados"]'), true);
  app.poner(app.raiz.querySelector('[data-form-marco] [data-marco="otrasCondicionesRevisadas"]'), true);
  await app.clic('[data-action="marco-guardar"]');
  await espera(40);
  const m = ultima(app, 'cp_guardar_marco_laboral');
  ok('marco: envía lo escrito, revisión 0 y vuelve a leer', !!m && m.p_revision_esperada === 0 && m.p_empresa_id === 'emp-prueba' && m.p_local_id === 'loc-prueba'
    && m.p_marco.vigenteDesde === '2027-02-01' && m.p_marco.vigenteHasta === null && m.p_marco.convenio === 'Convenio nuevo de prueba'
    && m.p_marco.plantillaCentro === 7 && m.p_marco.contratosRevisados === true && m.p_marco.otrasCondicionesRevisadas === true
    && m.p_marco.estado === 'confirmado' && !('id' in m.p_marco) && cuenta(app, 'cp_leer_reglas_local') >= 2, JSON.stringify(m));
  ok('marco: dice que se ha confirmado en el apartado del marco', /Marco laboral confirmado/.test(app.raiz.querySelector('[data-panel-marco]')?.textContent || ''));
  await app.clic('[data-action="marco-retirar"]');
  await espera(40);
  const r = ultima(app, 'cp_guardar_marco_laboral');
  ok('marco: «Retirar» envía el mismo marco con su id, su revisión y estado retirado', r?.p_marco?.id === '11111111-1111-4111-8111-111111111111'
    && r?.p_marco?.estado === 'retirado' && r?.p_revision_esperada === 3 && r?.p_marco?.convenio === 'Convenio de hostelería de prueba', JSON.stringify(r));

  // ---------- 3. Referencia del Estatuto ----------
  const antes = app.llamadas.length;
  await app.clic('[data-action="regla-referencia"]', app.tarjeta('descanso_entre_jornadas'));
  const card = app.tarjeta('descanso_entre_jornadas');
  const val = (k) => card?.querySelector(`[data-regla="${k}"]`)?.value;
  ok('referencia: rellena 12 h, la fuente y el artículo', val('param:minutosMinimos') === '720' && val('fuente') === REF && val('articulo') === 'art. 34.3' && val('ambito') === 'legal',
    JSON.stringify({ m: val('param:minutosMinimos'), f: val('fuente'), a: val('articulo'), s: val('ambito') }));
  ok('referencia: no confirma la regla ni llama al servidor', val('aplicabilidad') === 'pendiente' && app.llamadas.length === antes && /Revisa los valores/.test(card?.textContent || ''), val('aplicabilidad'));

  // ---------- 4. Guardar una regla ----------
  app.poner(card.querySelector('[data-regla="aplicabilidad"]'), 'verificada');
  app.poner(card.querySelector('[data-regla="vigenteDesde"]'), '2027-02-01');
  await app.clic('[data-action="regla-guardar"]', app.tarjeta('descanso_entre_jornadas'));
  await espera(40);
  const g = ultima(app, 'cp_guardar_regla_local');
  ok('regla: envía código, ámbito, estado, valores, fuente y fechas con revisión 0', !!g && g.p_revision_esperada === 0 && g.p_regla.codigo === 'descanso_entre_jornadas'
    && g.p_regla.ambito === 'legal' && g.p_regla.aplicabilidad === 'verificada' && g.p_regla.parametros?.minutosMinimos === 720
    && g.p_regla.fuente === REF && g.p_regla.articulo === 'art. 34.3' && g.p_regla.vigenteDesde === '2027-02-01' && g.p_regla.vigenteHasta === null && !('id' in g.p_regla), JSON.stringify(g));
  ok('regla: dice que se ha guardado en su tarjeta', /Regla guardada/.test(app.tarjeta('descanso_entre_jornadas')?.textContent || ''));

  // ---------- 5. Editar una versión ----------
  await app.clic('[data-action="regla-editar"]', app.tarjeta('jornada_diaria_maxima'));
  const cj = app.tarjeta('jornada_diaria_maxima');
  ok('editar: carga la versión en el formulario', cj?.querySelector('[data-regla="param:minutosMaximos"]')?.value === '540' && cj?.querySelector('[data-regla="ambito"]')?.value === 'interna');
  app.poner(cj.querySelector('[data-regla="vigenteHasta"]'), '2027-03-31');
  await app.clic('[data-action="regla-guardar"]', cj);
  await espera(40);
  const e = ultima(app, 'cp_guardar_regla_local');
  ok('editar: envía el id y la revisión de la versión', e?.p_regla?.id === '22222222-2222-4222-8222-222222222222' && e?.p_revision_esperada === 2 && e?.p_regla?.vigenteHasta === '2027-03-31', JSON.stringify(e));
}

// ---------- 6. Errores del servidor ----------
{
  const app = montar({ errorGuardarRegla: 'cuadra_regla_solapada' });
  await espera(40);
  await app.clic('[data-view="rules"]');
  await espera(40);
  const card = app.tarjeta('descanso_semanal');
  await app.clic('[data-action="regla-referencia"]', card);
  app.poner(app.tarjeta('descanso_semanal').querySelector('[data-regla="aplicabilidad"]'), 'verificada');
  app.poner(app.tarjeta('descanso_semanal').querySelector('[data-regla="vigenteDesde"]'), '2027-02-01');
  await app.clic('[data-action="regla-guardar"]', app.tarjeta('descanso_semanal'));
  await espera(40);
  const aviso = app.tarjeta('descanso_semanal')?.querySelector('[role="alert"]');
  ok('error: una versión que se solapa lo explica dentro de su tarjeta, junto al botón', /Ya hay una versión de esta regla en esas fechas/.test(aviso?.textContent || ''), app.tarjeta('descanso_semanal')?.textContent.slice(0, 600));
  ok('error: el aviso no se repite en lo alto de la página', !app.raiz.querySelector('.rules-intro + .notice'));
  const g = ultima(app, 'cp_guardar_regla_local');
  ok('error: los días de descanso semanal van como números', g?.p_regla?.parametros?.periodoDias === 7 && g?.p_regla?.parametros?.diasLibresMinimos === 1 && g?.p_regla?.parametros?.minutosContinuosMinimos === 2160, JSON.stringify(g));
  const sinFecha = montar();
  await espera(40);
  await sinFecha.clic('[data-view="rules"]');
  await espera(40);
  const c2 = sinFecha.tarjeta('computo_ausencias');
  sinFecha.poner(c2.querySelector('[data-regla="aplicabilidad"]'), 'no_aplicable');
  await sinFecha.clic('[data-action="regla-guardar"]', sinFecha.tarjeta('computo_ausencias'));
  ok('regla: sin fecha de inicio no se envía y lo dice en su tarjeta', cuenta(sinFecha, 'cp_guardar_regla_local') === 0 && /desde qué fecha/.test(sinFecha.tarjeta('computo_ausencias')?.querySelector('[role="alert"]')?.textContent || ''), sinFecha.texto().slice(0, 500));
}

// ---------- 7. Quien no es Propietario solo consulta ----------
{
  const app = montar({ puedeConfirmar: false });
  await espera(40);
  await app.clic('[data-view="rules"]');
  await espera(40);
  const t = app.texto();
  ok('consulta: lo dice', /Solo consulta/.test(t), t.slice(0, 600));
  ok('consulta: no hay formularios ni botones de guardar, retirar o editar', !app.raiz.querySelector('[data-form-marco]') && !app.raiz.querySelector('[data-action="regla-guardar"]')
    && !app.raiz.querySelector('[data-action="marco-retirar"]') && !app.raiz.querySelector('[data-action="regla-editar"]') && !app.raiz.querySelector('[data-action="regla-referencia"]'));
  ok('consulta: sí ve el marco y las reglas confirmadas', /Convenio de hostelería de prueba/.test(t) && /Confirmada/.test(t));
}

// ---------- 8. Sin la fase 4 en la base ----------
{
  const app = montar({ sinFase4: true });
  await espera(40);
  await app.clic('[data-view="rules"]');
  await espera(40);
  ok('sin fase 4: lo dice con un texto claro', /Las reglas laborales estarán disponibles cuando se active la fase 4/.test(app.texto()), app.texto().slice(0, 500));
}

// ---------- 9. Avisos del cuadrante ----------
{
  const app = montar();
  await espera(40);
  await app.clic('[data-view="week"]');
  await espera(40);
  const t = app.texto();
  ok('avisos: descanso entre jornadas con horas', /10 h de descanso; mínimo 12 h/.test(t), t.slice(0, 1500));
  ok('avisos: jornada diaria con horas', /10 h de trabajo; máximo 9 h/.test(t));
  ok('avisos: pausa con el bloque y la pausa', /bloque de 8 h con 0 min de pausa; mínimo 15 min/.test(t));
  ok('avisos: descanso semanal con días libres y descanso seguido', /1 día libre \(mínimo 2\)/.test(t) && /30 h 30 min seguidas \(mínimo 36 h\)/.test(t));
  ok('avisos: el periodo sin comprobar sale en «Información»', /Información \(1\)/.test(t) && /no se comprueba/.test(t));
  ok('horas: dice cuánto cuentan las ausencias', /incluye 8 h de ausencias/.test(t), app.raiz.querySelector('[data-tabla-horas]')?.textContent);
  const ir = app.raiz.querySelector('.notice [data-view="rules"]');
  ok('pendiente: lleva a «Reglas laborales»', !!ir && /Abrir reglas laborales/.test(ir.textContent), app.raiz.querySelector('.notice.warn')?.outerHTML);
  await app.clic(ir);
  await espera(40);
  ok('pendiente: el botón abre la pestaña', !!app.raiz.querySelector('[data-regla-codigo]'));
}

if (fallos) { console.log(`FALLOS=${fallos}`); process.exit(1); }
console.log('CUADRA_PRO_FASE4D_PANTALLA_OK');

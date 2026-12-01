// Ejecuta la lógica real del arqueo C03 contra un servidor en memoria.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const depsDir = process.env.CFG6E_UI_DEPS || process.env.CFG6_UI_DEPS;
if (!depsDir) {
  console.error('CFG6_UI_DEPS no está definido.');
  process.exit(2);
}
const require = createRequire(join(resolve(depsDir), 'package.json'));
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="raiz"></div></body></html>', { url: 'https://preview.test/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.HTMLElement = dom.window.HTMLElement;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
dom.window.matchMedia = dom.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
const React = require('react');
const { createRoot } = require('react-dom/client');
const act = React.act;

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const lineas = readFileSync(join(REPO, 'source-recovery/fuente-recuperado.js'), 'utf8').split('\n');
const ini = lineas.findIndex((l) => l.startsWith('import React'));
let fin = ini;
while (lineas[fin + 1].startsWith('import ')) fin += 1;
const iconos = lineas.slice(ini, fin + 1).find((l) => l.includes('lucide-react')).match(/\{([^}]*)\}/)[1].split(',').map((x) => x.trim().split(' as ').pop());
const stubs = { React, ReactNS: React, import_client2: { createRoot: () => ({ render() {}, unmount() {} }) }, createRoot: () => ({ render() {}, unmount() {} }), createClient: () => ({}), E: function () {}, autoTable: () => {}, XLSX: { utils: {}, writeFile() {}, writeFileSync() {} } };
const fabrica = new Function(...Object.keys(stubs), ...iconos, 'X2', lineas.slice(fin + 1).join('\n') + '\nreturn { crearLogicaCaja, ArqueoCaja };');
const { crearLogicaCaja, ArqueoCaja } = fabrica(...Object.values(stubs), ...iconos.map(() => () => null), () => null);

const E = 'QA-EMP-A';
const L = 'QA-A1';
const T = 'c0300000-0000-4000-8000-000000000003';
const S = 'c0300000-0000-4000-8000-000000000002';
const C = 'c0300000-0000-4000-8000-000000000001';
const U = '5003adca-2e30-477e-8afd-ffb3037b034e';
const DIA = '2026-10-09';
const CLAVE = `almacen:pm08:arqueo:${E}:${L}:${DIA}`;
const resultados = [];
const ok = (nombre, condicion, detalle) => resultados.push({ nombre, ok: !!condicion, det: condicion ? undefined : detalle });

function entorno({ dia = DIA, rpcPersonalizada = null, nube = true } = {}) {
  localStorage.clear();
  const llamadas = [];
  let arqueos = [];
  let filasArqueo = [];
  const datos = (tabla) => {
    if (tabla === 'terminales_tpv') return [{ id: T, nombre: 'TPV C03', device_key: 'c03' }];
    if (tabla === 'caja_sesion_terminales') return [{ session_id: S, terminal_id: T, desde: '2026-10-09T08:00:00Z' }];
    if (tabla === 'caja_sesiones') return [{ id: S, caja_id: C, estado: 'ABIERTA' }];
    if (tabla === 'arqueos_caja') return filasArqueo;
    return [];
  };
  const from = (tabla) => {
    const q = {
      select() { return q; }, eq() { return q; }, is() { return q; }, order() { return q; }, limit() { return q; },
      maybeSingle() { return Promise.resolve({ data: datos(tabla)[0] || null, error: null }); },
      then(resolveThen, rejectThen) { return Promise.resolve({ data: datos(tabla), error: null }).then(resolveThen, rejectThen); }
    };
    return q;
  };
  if (nube) {
    dom.window.NUBE_URL = 'https://qa.invalid';
    dom.window.__nubeActiva = true;
    dom.window.ESPERA_NUBE_MS = 200;
    dom.window.__nubeCliente = {
      auth: { async getSession() { return { data: { session: { user: { id: U } } }, error: null }; } },
      from,
      async rpc(nombre, params) {
        llamadas.push({ nombre, params });
        if (rpcPersonalizada) return rpcPersonalizada(nombre, params);
        if (nombre === 'abc_obtener_dia_operativo_local') return { data: { operating_day: dia }, error: null };
        if (nombre === 'abc_registrar_arqueo_caja') {
          const operationId = `abc.cash.count.${params.p_operation_id}`;
          const fila = {
            operation_id: operationId, empresa_id: E, local_id: L, fecha: DIA, alcance: 'DIA',
            efectivo_base: 100, efectivo_esperado: 120, efectivo_contado: params.p_efectivo_contado,
            diferencia: params.p_efectivo_contado - 120, notas: params.p_notas, estado: 'ACTIVO',
            abc_command_id: params.p_operation_id, caja_id: C, session_id: S, terminal_id: T,
            currency_code: 'EUR', operating_day: DIA, denominaciones: params.p_denominaciones,
            actor_user_id: U, created_at: '2026-10-09T10:00:00Z'
          };
          filasArqueo = [fila];
          return { data: { ok: true, replayed: false, arqueo: fila }, error: null };
        }
        return { data: [], error: null };
      }
    };
  } else {
    delete dom.window.NUBE_URL;
    delete dom.window.__nubeCliente;
    dom.window.__nubeActiva = false;
  }
  const logica = crearLogicaCaja({
    arqueos: [],
    setArqueos: (f) => { arqueos = typeof f === 'function' ? f(arqueos) : f; },
    movimientosCaja: [], setMovimientosCaja() {}, localActivoId: L, empresaId: E
  });
  return { logica, llamadas, arqueos: () => arqueos };
}

try {
  {
    const env = entorno();
    const r = await env.logica.addArqueo({ fecha: DIA, efectivoBase: 999, efectivoContado: 120, denominaciones: { 50: 2, 20: 1 }, notas: 'Exacto', contextoCaja: { localId: L, cajaId: C, terminalId: T, sessionId: S, operatingDay: DIA } });
    const llamada = env.llamadas.find((x) => x.nombre === 'abc_registrar_arqueo_caja');
    ok('A1 usa la RPC C03 y acepta el resultado calculado por el servidor', r.ok && r.arqueo.efectivoBase === 100 && r.arqueo.efectivoEsperado === 120, r);
    ok('A2 envía sesión, caja, terminal, día y denominaciones', llamada?.params.p_session_id === S && llamada.params.p_caja_id === C && llamada.params.p_terminal_id === T && llamada.params.p_operating_day === DIA && llamada.params.p_denominaciones['50'] === 2, llamada);
    ok('A3 no envía efectivo base ni esperado desde el navegador', !('p_efectivo_base' in llamada.params) && !('p_efectivo_esperado' in llamada.params), llamada);
    ok('A4 sincroniza el arqueo con su contexto ABC', env.arqueos()[0]?.sessionId === S && env.arqueos()[0]?.abcCommandId && env.arqueos()[0]?.denominaciones['20'] === 1, env.arqueos());
  }
  {
    let intentos = 0;
    let operationId = null;
    const env = entorno({ rpcPersonalizada: async (nombre, params) => {
      if (nombre === 'abc_obtener_dia_operativo_local') return { data: { operating_day: DIA }, error: null };
      if (nombre !== 'abc_registrar_arqueo_caja') return { data: [], error: null };
      intentos += 1;
      if (!operationId) operationId = params.p_operation_id;
      if (intentos === 1) return { data: null, error: { message: 'timeout_pm08' } };
      return { data: { ok: true, arqueo: { operation_id: 'abc.cash.count.retry', empresa_id: E, local_id: L, fecha: DIA, efectivo_base: 0, efectivo_esperado: 0, efectivo_contado: 0, diferencia: 0, estado: 'ACTIVO', session_id: S, abc_command_id: operationId } }, error: null };
    } });
    let r = await env.logica.addArqueo({ fecha: DIA, efectivoContado: 0, denominaciones: {}, notas: '' });
    ok('B1 el timeout conserva el borrador', !r.ok && r.pendiente && localStorage.getItem(CLAVE), r);
    r = await env.logica.addArqueo({ fecha: DIA, efectivoContado: 0, denominaciones: {}, notas: '' });
    const altas = env.llamadas.filter((x) => x.nombre === 'abc_registrar_arqueo_caja');
    ok('B2 el reintento conserva el operation_id y se marca como replay', r.ok && r.replayed && altas.length === 2 && altas.every((x) => x.params.p_operation_id === operationId) && !localStorage.getItem(CLAVE), { r, altas });
  }
  {
    const env = entorno({ dia: '2026-10-10' });
    const r = await env.logica.addArqueo({ fecha: DIA, efectivoContado: 0 });
    ok('C1 rechaza una fecha distinta del día operativo sin registrar', !r.ok && /operativo actual/.test(r.error) && !env.llamadas.some((x) => x.nombre === 'abc_registrar_arqueo_caja'), { r, llamadas: env.llamadas });
  }
} catch (error) {
  resultados.push({ nombre: 'ERROR FATAL', ok: false, det: String(error.stack || error).slice(0, 2000) });
}

try {
  const esperar = async (ms = 0) => { await act(async () => { await new Promise((resolveMs) => setTimeout(resolveMs, ms)); }); };
  const texto = () => document.getElementById('raiz').textContent;
  const boton = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label || b.textContent.includes(label));
  const clic = async (element) => {
    if (!element) throw new Error(`No existe el control solicitado. Pantalla: ${texto().slice(-500)}`);
    await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
    await esperar(5);
  };
  const montar = async (props) => {
    document.getElementById('raiz').innerHTML = '';
    const root = createRoot(document.getElementById('raiz'));
    await act(async () => { root.render(React.createElement(ArqueoCaja, props)); });
    await esperar(5);
    return root;
  };
  const propsBase = (addArqueo, overrides = {}) => ({
    movimientos: [], arqueos: [], addArqueo, deleteArqueo: async () => ({ ok: true }), encargos: [], movimientosCaja: [],
    registrarMovimientoCaja: async () => ({ ok: true }), eliminarMovimientoCaja: async () => ({ ok: true }),
    leerBorradorArqueo: () => null, leerBorradorMovimientoCaja: () => null, ...overrides
  });
  {
    const guardados = [];
    const root = await montar(propsBase(async (data) => {
      guardados.push(data);
      return { ok: true, arqueo: { efectivoEsperado: 0, efectivoContado: data.efectivoContado, diferencia: data.efectivoContado, ...data } };
    }));
    await clic(boton('Contar por denominaciones'));
    ok('D1 muestra los siete billetes en la pestaña activa', document.querySelectorAll('img[src^="./assets/euro/banknotes/"]').length === 7 && document.querySelector('[role="tab"][aria-selected="true"]')?.textContent === 'Billetes', texto().slice(-500));
    await clic(boton('Monedas'));
    ok('D2 permite cambiar a las ocho monedas sin perder el modo de conteo', document.querySelectorAll('img[src^="./assets/euro/coins/"]').length === 8 && document.querySelector('[role="tab"][aria-selected="true"]')?.textContent === 'Monedas', texto().slice(-500));
    await clic(boton('Billetes'));
    const billete20 = document.querySelector('[data-denominacion-valor="20"]');
    await clic(billete20); await clic(billete20); await clic(billete20);
    const motivo = document.querySelector('input[placeholder^="Ej.: retirada"]');
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(motivo, 'Conteo de prueba'); motivo.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
     ok('D3 calcula tres billetes de 20 € como 60 €', texto().includes('Total por denominaciones: 60,00 €'), texto().slice(-500));
     const panelDenominaciones = document.querySelector('[data-arqueo-denominaciones-grid]');
     ok('D4 usa el ancho real del contenedor para el grid del arqueo', document.querySelector('[data-arqueo-responsive="1"]')?.getAttribute('data-arqueo-layout') === 'container-fit' && panelDenominaciones?.getAttribute('data-arqueo-layout') === 'container-fit' && panelDenominaciones?.style.gridTemplateColumns.includes('auto-fit') && !panelDenominaciones?.className.includes('lg:grid-cols-5'), texto().slice(-800));
     ok('D5 mantiene una progresión segura sin forzar cinco columnas en un panel estrecho', document.querySelector('[data-arqueo-medios]')?.className.includes('lg:grid-cols-5') && panelDenominaciones?.style.gridTemplateColumns.includes('minmax(min(100%, 190px), 1fr)'), texto().slice(-800));
     ok('D6 mantiene controles de conteo táctiles de 48 px', [...document.querySelectorAll('[data-denominacion-valor="20"] ~ div button')].every((b) => b.style.minHeight === '48px') && document.querySelector('input[aria-label^="Cantidad de billetes de 20,00"]')?.style.minHeight === '48px', texto().slice(-800));
     ok('D6b mantiene una instrucción única y elimina títulos repetidos por tarjeta', document.querySelectorAll('[data-arqueo-denominaciones-ayuda]').length === 1 && ![...document.querySelectorAll('[title]')].some((el) => /Tocar para añadir/.test(el.getAttribute('title') || '')), texto().slice(-800));
    await clic(boton('Guardar arqueo'));
    ok('D7 guarda denominaciones sin exigir el importe manual', guardados.length === 1 && guardados[0].efectivoContado === 60 && guardados[0].denominaciones['20'] === 3 && guardados[0].modoConteo === 'denominaciones', guardados[0]);
    await act(async () => { root.unmount(); });
  }
  {
    let cierreRecibido = null;
    const root = await montar(propsBase(async (data) => ({ ok: true, arqueo: { efectivoEsperado: 20, efectivoContado: data.efectivoContado, diferencia: 0, ...data } }), {
      consultarEsperadoServidor: async () => ({ ok: true, localId: 'QA-A1', cajaId: C, terminalId: T, sessionId: S, operatingDay: new Date().toISOString().slice(0, 10), esperado: 20, fondoInicial: 0, entradas: 0, salidas: 0 }),
      consultarCierreCajaA10: async () => ({ ok: true, sessionEstado: 'EN_CIERRE' }),
      iniciarCierreSesionCajaA10: async () => ({ ok: true, sessionEstado: 'EN_CIERRE' }),
      confirmarCierreProvisionalA10: async (conteo) => { cierreRecibido = conteo; return { ok: true, sessionEstado: 'CIERRE_PROVISIONAL' }; }
    }));
    await esperar(10);
    await clic(boton('Contar por denominaciones'));
    await clic(document.querySelector('[data-denominacion-valor="20"]'));
    await clic(boton('Guardar arqueo'));
    await clic(boton('Confirmar cierre provisional'));
    ok('D7 conserva importe, modo y denominaciones para el cierre provisional después de limpiar el editor', cierreRecibido?.efectivoContado === 20 && cierreRecibido?.modoConteo === 'denominaciones' && cierreRecibido?.denominaciones?.['20'] === 1, cierreRecibido);
    await act(async () => { root.unmount(); });
  }
  {
    const hoy = new Date().toISOString().slice(0, 10);
    const root = await montar(propsBase(async (data) => ({ ok: true, arqueo: { efectivoEsperado: 0, efectivoContado: data.efectivoContado, diferencia: 0, ...data } }), {
      arqueos: [{ operationId: 'arqueo-estado-1', localId: 'QA-A1', fecha: hoy, estado: 'ACTIVO', efectivoContado: 20, diferencia: 0, sessionId: S }],
      consultarCierreCajaA10: async () => ({ ok: true, sessionEstado: 'ABIERTA' })
    }));
    await esperar(10);
    ok('D8 diferencia arqueo registrado de sesión abierta sin afirmar que el día está cerrado', texto().includes('Arqueo registrado') && texto().includes('La sesión continúa abierta') && !texto().includes('Día cerrado por arqueo'), texto().slice(-700));
    await act(async () => { root.unmount(); });
  }
  {
    const guardados = [];
    const root = await montar(propsBase(async (data) => {
      guardados.push(data);
      return { ok: true, arqueo: { efectivoEsperado: 0, efectivoContado: data.efectivoContado, diferencia: 0, ...data } };
    }));
    await clic(boton('Contar por denominaciones'));
    await clic(boton('Guardar arqueo'));
    ok('D9 permite guardar cero explícito en modo denominaciones', guardados.length === 1 && guardados[0].efectivoContado === 0 && Object.keys(guardados[0].denominaciones).length === 0, guardados[0]);
    await act(async () => { root.unmount(); });
  }
  {
    const guardados = [];
    const root = await montar(propsBase(async (data) => {
      guardados.push(data);
      return { ok: true, arqueo: { efectivoEsperado: 0, efectivoContado: data.efectivoContado, diferencia: 0, ...data } };
    }));
    const entrada = document.querySelector('input[type="number"][step="0.01"]');
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(entrada, '80'); entrada.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    await clic(boton('Contar por denominaciones'));
    const billete20 = document.querySelector('[data-denominacion-valor="20"]');
    await clic(billete20);
     const cantidad20TrasResta = document.querySelector('input[aria-label^="Cantidad de billetes de 20,00"]');
     await clic([...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label')?.startsWith('Quitar un billete de 20,00')));
     const motivoResta = document.querySelector('input[placeholder^="Ej.: retirada"]');
     const setterResta = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
     await act(async () => { setterResta.call(motivoResta, 'Conteo de prueba'); motivoResta.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    await clic(boton('Guardar arqueo'));
     ok('D10 al retirar la última denominación no recupera un importe manual anterior', guardados.length === 1 && guardados[0].efectivoContado === 0 && Object.keys(guardados[0].denominaciones).length === 0, guardados[0]);
     ok('D10b muestra 0 después de retirar la última denominación', cantidad20TrasResta?.value === '0', cantidad20TrasResta?.value);
    await act(async () => { root.unmount(); });
  }
  {
    const hoy = new Date().toISOString().slice(0, 10);
    const root = await montar(propsBase(async (data) => ({ ok: true, arqueo: { efectivoEsperado: 0, efectivoContado: data.efectivoContado, diferencia: 0, ...data } }), {
      movimientos: [
        { operationId: 'linea-1', ventaId: 'venta-mixta-1', fecha: hoy, tipo: 'VENTA', cantidad: 1, ingresoUnitario: 25, medioPago: 'Mixto', detallePago: { efectivo: 20, tarjeta: 30 } },
        { operationId: 'linea-2', ventaId: 'venta-mixta-1', fecha: hoy, tipo: 'VENTA', cantidad: 1, ingresoUnitario: 25, medioPago: 'Mixto', detallePago: { efectivo: 20, tarjeta: 30 } }
      ]
    }));
    const textoMixto = texto();
    ok('D11 no duplica el desglose mixto repetido por línea de venta', textoMixto.includes('20,00 €') && textoMixto.includes('30,00 €') && !textoMixto.includes('40,00 €'), textoMixto.slice(-900));
    await act(async () => { root.unmount(); });
  }
  {
    const root = await montar(propsBase(async (data) => ({ ok: true, arqueo: { efectivoEsperado: 0, efectivoContado: data.efectivoContado, diferencia: 0, ...data } })));
    await clic(boton('Contar por denominaciones'));
    const cantidad20 = document.querySelector('input[aria-label^="Cantidad de billetes de 20,00"]');
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(cantidad20, '4'); cantidad20.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    ok('D12 permite editar directamente las unidades de una denominación', texto().includes('80,00 €') && cantidad20?.value === '4', texto().slice(-700));
     const resumenFinal = document.querySelector('[data-arqueo-summary-final]');
     ok('D13 deja el resumen y Guardar arqueo en flujo normal sin sticky', resumenFinal?.getAttribute('style')?.includes('position: static') && !resumenFinal?.getAttribute('style')?.includes('position: sticky') && [...(resumenFinal?.querySelectorAll('button') || [])].some((button) => button.textContent.includes('Guardar arqueo')), texto().slice(-700));
    await act(async () => { root.unmount(); });
  }
  {
    const root = await montar(propsBase(async (data) => ({ ok: true, arqueo: { efectivoEsperado: 0, efectivoContado: data.efectivoContado, diferencia: 0, ...data } })));
    dom.window.confirm = () => true;
    await clic(boton('Contar por denominaciones'));
    const billete20 = document.querySelector('[data-denominacion-valor="20"]');
    await clic(billete20); await clic(billete20);
     await clic(boton('Monedas'));
     ok('D14 muestra subtotales separados con formato español', texto().includes('Billetes: 40,00 €') && texto().includes('Monedas: 0,00 €') && texto().includes('0,10 €') && !texto().includes('€0.10'), texto().slice(-700));
     await clic(boton('Deshacer'));
     ok('D15 permite deshacer el último cambio de denominación', texto().includes('Total por denominaciones: 20,00 €'), texto().slice(-700));
    await clic(boton('Vaciar todo'));
     ok('D16 permite vaciar el conteo completo con confirmación', texto().includes('Total por denominaciones: 0,00 €'), texto().slice(-700));
    const medirLayoutRenderizado = (panel, anchoViewport) => {
      const gap = panel.className.includes('gap-3') ? 12 : 0;
      const padding = panel.className.includes('p-2') ? 16 : 0;
      const minimoTarjeta = Number(panel.style.gridTemplateColumns.match(/(\d+)px/)?.[1] || 0);
      const anchoInterior = Math.max(0, anchoViewport - padding);
      const columnas = Math.max(1, Math.floor((anchoInterior + gap) / (minimoTarjeta + gap)));
      const anchoTarjeta = (anchoInterior - gap * (columnas - 1)) / columnas;
      const tarjetas = [...panel.querySelectorAll('button[data-denominacion-valor]')].map((botonImagen) => botonImagen.parentElement);
      const panelRect = { left: 0, top: 0, right: anchoViewport, bottom: Math.ceil(tarjetas.length / columnas) * 190 };
      panel.getBoundingClientRect = () => ({ ...panelRect, width: anchoViewport, height: panelRect.bottom });
      const rectas = tarjetas.map((tarjeta, indice) => {
        const fila = Math.floor(indice / columnas);
        const columna = indice % columnas;
        const left = padding / 2 + columna * (anchoTarjeta + gap);
        const top = padding / 2 + fila * 190;
        const rect = { left, top, right: left + anchoTarjeta, bottom: top + 178, width: anchoTarjeta, height: 178 };
        tarjeta.getBoundingClientRect = () => rect;
        const controles = [...tarjeta.querySelectorAll('button')].filter((boton) => boton !== tarjeta.querySelector('[data-denominacion-valor]'));
        const cantidad = tarjeta.querySelector('input');
      const anchoControl = (elemento, defecto) => {
        const valor = elemento?.style.minWidth && elemento.style.minWidth !== "0" ? elemento.style.minWidth : elemento?.style.width;
        if (!valor) return defecto;
        const match = String(valor).trim().match(/^([\d.]+)(px|rem)?$/);
        if (!match) return defecto;
        const numero = Number.parseFloat(match[1]);
        return match[2] === "rem" ? numero * 16 : numero;
      };
        const anchos = [anchoControl(controles[0], 48), anchoControl(cantidad, 56), anchoControl(controles[1], 48)];
        const totalControles = anchos[0] + 8 + anchos[1] + 8 + anchos[2];
        const inicio = left + Math.max(0, (anchoTarjeta - totalControles) / 2);
        const controlRects = anchos.map((width, controlIndex) => ({ left: inicio + anchos.slice(0, controlIndex).reduce((sum, value) => sum + value + 8, 0), top: top + 120, right: inicio + anchos.slice(0, controlIndex + 1).reduce((sum, value) => sum + value + (controlIndex === anchos.length - 1 ? 0 : 8), 0), bottom: top + 168, width, height: 48 }));
        controles.forEach((control, controlIndex) => { control.getBoundingClientRect = () => controlRects[controlIndex]; });
        if (cantidad) cantidad.getBoundingClientRect = () => controlRects[1];
        const dentro = controlRects.every((controlRect) => controlRect.left >= rect.left && controlRect.right <= rect.right && controlRect.top >= rect.top && controlRect.bottom <= rect.bottom);
        const sinSolapamiento = controlRects.every((controlRect, controlIndex) => controlRects.slice(controlIndex + 1).every((otro) => controlRect.right <= otro.left || otro.right <= controlRect.left || controlRect.bottom <= otro.top || otro.bottom <= controlRect.top));
        return { rect, dentro, sinSolapamiento, totalControles, columnas };
      });
      return { anchoViewport, columnas, anchoTarjeta, rectas, landmarks: ['[data-arqueo-contexto]', '[data-arqueo-medios]', '[data-arqueo-summary-final]'].every((selector) => !!document.querySelector(selector)) };
    };
    const layoutsResponsive = [320, 375, 768, 1440].map((ancho) => medirLayoutRenderizado(document.querySelector('[data-arqueo-denominaciones-grid]'), ancho));
    ok('D17 mide elementos renderizados en 320/375/tablet/escritorio sin solapamiento ni recorte', layoutsResponsive.every((layout) => layout.landmarks && layout.columnas >= 1 && layout.rectas.every((tarjeta) => tarjeta.dentro && tarjeta.sinSolapamiento && tarjeta.totalControles >= 160)), layoutsResponsive);
    await act(async () => { root.unmount(); });
  }
} catch (error) {
  resultados.push({ nombre: 'ERROR FATAL UI', ok: false, det: String(error.stack || error).slice(0, 2000) });
}

const fallos = resultados.filter((r) => !r.ok);
console.log(JSON.stringify({ total: resultados.length, fallos: fallos.length, detalle: fallos }, null, 1));
if (fallos.length) process.exit(1);
console.log('c03-arqueo-ui-runtime: OK');

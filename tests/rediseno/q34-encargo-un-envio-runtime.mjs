// Q34: al crear un encargo con señal, el programa enviaba registrar_encargo dos veces a la vez
// (addEncargo en segundo plano y, enseguida, registrarAnticipoEncargo antes de cobrar la señal).
// Las dos llamadas no encontraban el encargo, las dos lo insertaban y la segunda acababa en 409.
// Ahora, para un mismo encargo, solo va un envío a la vez: si ya va uno con los mismos datos se
// espera ese; si los datos cambian, el nuevo sale cuando termina el anterior.
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync('fuente.js', 'utf8');
const commonIni = src.indexOf('function errorValidacionPM10');
const commonFin = src.indexOf('function crearLogicaProductos', commonIni);
const encIni = src.indexOf('function validarEncargoPM10(');
const encFin = src.indexOf('function crearLogicaVenta({', encIni);

let fallos = 0;
function caso(n, ok, detalle = '') {
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && detalle ? ` — ${detalle}` : ''}`);
  if (!ok) fallos++;
}

function nuevoContexto() {
  const ctx = {
    todayISO: () => '2027-01-01',
    uid: (() => { let n = 0; return () => `uid-${++n}`; })(),
    sincronizarCobroSeñal: (existentes = [], señal = 0, medio = 'Efectivo', fecha = '2027-01-01') => {
      const resto = (existentes || []).filter((x) => x && x.concepto !== 'Señal');
      const n = Number(señal);
      return n > 0 ? [{ id: 'cobro-senal', concepto: 'Señal', importe: n, medioPago: medio, fecha }, ...resto] : resto;
    },
    leerTerminalNavegadorQA: () => null,
    console, setTimeout, clearTimeout, Promise, Map, JSON
  };
  vm.createContext(ctx);
  vm.runInContext(src.slice(commonIni, commonFin), ctx);
  vm.runInContext(src.slice(encIni, encFin), ctx);
  return ctx;
}

const productos = [{ id: 'p1', nombre: 'Tarta', localId: 'L1', empresaId: 'E1', precioVenta: 10 }];
const clientes = [{ id: 'c1', nombre: 'Cliente A', empresaId: 'E1' }];
const locales = [{ id: 'L1', empresaId: 'E1', activo: true }];
const alta = {
  clienteId: 'c1', fechaEntrega: '2027-01-05', señal: 5, señalMedioPago: 'Tarjeta',
  lineas: [{ productoId: 'p1', descripcion: 'Tarta', cantidad: 2, precioUnitario: 10 }]
};

// Servidor de mentira que se comporta como registrar_encargo: dos llamadas solapadas sobre un
// encargo que aún no existe chocan (la segunda da 409); llamadas seguidas actualizan sin error.
function servidor(ctx, { falloPrimera = false } = {}) {
  const llamadas = [];
  const existentes = new Set();
  const enCurso = new Map();
  let maxSolape = 0;
  let registros = 0;
  ctx.window = {
    __nubeActiva: true,
    getSupabaseClient: async () => ({
      rpc: async (nombre, args) => {
        llamadas.push({ nombre, args: { ...args }, t: llamadas.length });
        if (nombre !== 'registrar_encargo') {
          return { data: { ok: true, pago: { id: args.p_id }, pagado: args.p_importe, pendiente: 0 }, error: null };
        }
        registros++;
        const id = args.p_id;
        const solape = (enCurso.get(id) || 0) + 1;
        enCurso.set(id, solape);
        maxSolape = Math.max(maxSolape, solape);
        const existiaAlEmpezar = existentes.has(id);
        await new Promise((r) => setTimeout(r, 15));
        enCurso.set(id, enCurso.get(id) - 1);
        if (falloPrimera && registros === 1) return { data: null, error: { code: '500', message: 'fallo de red' } };
        if (!existiaAlEmpezar && existentes.has(id)) {
          return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "encargos_empresa_pkey"' } };
        }
        existentes.add(id);
        return { data: { ok: true }, error: null };
      }
    })
  };
  return { llamadas, registrosDe: (id) => llamadas.filter((l) => l.nombre === 'registrar_encargo' && l.args.p_id === id), maxSolape: () => maxSolape };
}

function logica(ctx, iniciales = []) {
  let estado = structuredClone(iniciales);
  const h = {};
  h.crear = () => ctx.crearLogicaEncargos({
    encargos: estado, setEncargos: (fn) => { estado = fn(estado); }, registrarAuditoria: () => {},
    productos, clientes, setProductos: () => {}, setMovimientos: () => {}, venderLote: () => ({ ok: true }),
    localActivoId: 'L1', empresaId: 'E1', locales
  });
  h.estado = () => estado;
  return h;
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. Alta con señal, como la pantalla: addEncargo y enseguida el cobro de la señal.
{
  const ctx = nuevoContexto();
  const srv = servidor(ctx);
  const h = logica(ctx);
  const nuevo = h.crear().addEncargo(alta);
  const cobro = await h.crear().registrarAnticipoEncargo(nuevo, { concepto: 'SEÑAL', importe: 5, medioPago: 'Tarjeta' });
  await esperar(60);
  const regs = srv.registrosDe(nuevo.id);
  caso('1 al crear un encargo con señal se registra una sola vez', regs.length === 1, `registros=${regs.length}`);
  caso('1b el cobro de la señal sale bien', cobro && cobro.ok === true, JSON.stringify(cobro));
  const iReg = srv.llamadas.findIndex((l) => l.nombre === 'registrar_encargo');
  const iCobro = srv.llamadas.findIndex((l) => l.nombre === 'abc_cobrar_pago_encargo_caja');
  caso('1c el cobro va después de registrar el encargo', iReg >= 0 && iCobro > iReg, `reg=${iReg} cobro=${iCobro}`);
}

// 2. Nunca dos envíos solapados del mismo encargo, aunque cambien los datos.
{
  const ctx = nuevoContexto();
  const srv = servidor(ctx);
  const h = logica(ctx);
  const nuevo = h.crear().addEncargo(alta);
  const r = h.crear().updateEncargo(nuevo.id, { notas: 'Sin nueces', fechaEntrega: '2027-01-06', total: 30, lineas: [{ productoId: 'p1', descripcion: 'Tarta', cantidad: 3, precioUnitario: 10 }] });
  await esperar(80);
  const regs = srv.registrosDe(nuevo.id);
  caso('2 la edición se envía (dos registros: alta y cambio)', r === true && regs.length === 2, `r=${JSON.stringify(r)} registros=${regs.length}`);
  caso('2b los dos envíos no se solapan', srv.maxSolape() === 1, `solape=${srv.maxSolape()}`);
  caso('2c el último envío lleva el total nuevo', regs.length === 2 && Number(regs[1].args.p_total) === 30, JSON.stringify(regs.map((x) => x.args.p_total)));
}

// 3. Si el envío falla, el siguiente intento sí vuelve a enviar.
{
  const ctx = nuevoContexto();
  const srv = servidor(ctx, { falloPrimera: true });
  const h = logica(ctx);
  const nuevo = h.crear().addEncargo({ ...alta, señal: 0 });
  await esperar(40);
  const cobro = await h.crear().registrarAnticipoEncargo(nuevo, { concepto: 'SEÑAL', importe: 5, medioPago: 'Tarjeta' });
  const regs = srv.registrosDe(nuevo.id);
  caso('3 tras un fallo, el siguiente intento vuelve a registrar', regs.length === 2, `registros=${regs.length}`);
  caso('3b y el cobro sale bien', cobro && cobro.ok === true, JSON.stringify(cobro));
}

// 4. Encargos distintos no se esperan entre sí.
{
  const ctx = nuevoContexto();
  const srv = servidor(ctx);
  const h = logica(ctx);
  const a = h.crear().addEncargo({ ...alta, señal: 0 });
  const b = h.crear().addEncargo({ ...alta, señal: 0, fechaEntrega: '2027-01-07' });
  await esperar(5);
  const enVuelo = srv.llamadas.filter((l) => l.nombre === 'registrar_encargo').map((l) => l.args.p_id);
  caso('4 dos encargos distintos salen a la vez', enVuelo.includes(a.id) && enVuelo.includes(b.id), JSON.stringify(enVuelo));
  await esperar(40);
}

// 5. Estructura: el envío pasa por la pieza común de Q34.
{
  const tramo = src.slice(src.indexOf('async function sincronizarEncargoNube('), src.indexOf('async function sincronizarEncargoNube(') + 1800);
  caso('5 sincronizarEncargoNube usa enviarEncargoUnaVezQ34', /enviarEncargoUnaVezQ34\(/.test(tramo));
  const espejo = fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8');
  caso('5b el espejo lleva la misma pieza', espejo.includes('function enviarEncargoUnaVezQ34('));
}

console.log(`Q34_ENCARGO_UN_ENVIO=${fallos ? `FAIL (${fallos})` : 'OK'}`);
if (fallos) process.exit(1);

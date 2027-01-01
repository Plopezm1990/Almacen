// INV-30 (fase 4, entrega 3, paso 4c): con la clave de albaranes hacia proveedores, la base no deja borrar
// un proveedor que tiene albaranes o facturas. La subida de proveedores (sincronizarColeccionEmpresa en
// index-storage-bootstrap.js) borra en el servidor los que ya no están en la pantalla: si uno está protegido,
// el resto se tiene que borrar igual y la subida no puede fallar entera (si falla, se reintenta sin fin).
// Ejecuta la función REAL con un servidor falso.
//
//   node tests/inventario/inv30b-subida-proveedores-runtime.mjs
import { readFileSync } from 'node:fs';

const fuente = readFileSync(new URL('../../index-storage-bootstrap.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle ? ' — ' + String(detalle).slice(0, 500) : ''}`);
}
const ini = fuente.indexOf('  async function sincronizarColeccionEmpresa(');
const fin = fuente.indexOf('\n  }\n', ini);
check('0. existe la función de subida', ini > 0 && fin > ini);
if (!(ini > 0 && fin > ini)) { console.log('\nINV30B_SUBIDA=FAIL'); process.exit(1); }
const codigo = fuente.slice(ini, fin + 4);

// Servidor falso: los proveedores con id en «protegidos» tienen albaranes (la clave impide borrarlos).
function servidor({ remotos, protegidos = [], errorBorrado = null, errorUpsert = null }) {
  const s = { filas: remotos.map((r) => ({ ...r })), borrados: [], llamadasBorrado: [], upserts: 0, avisos: [] };
  s.cliente = {
    from(tabla) {
      return {
        select: async () => ({ data: s.filas.map((r) => ({ ...r })), error: null }),
        upsert: async (filas) => { s.upserts += 1; if (errorUpsert) return { error: errorUpsert }; for (const f of filas) { const i = s.filas.findIndex((r) => r.id === f.id); if (i >= 0) s.filas[i] = { ...s.filas[i], ...f }; else s.filas.push(f); } return { error: null }; },
        delete: () => ({
          in: async (col, ids) => {
            s.llamadasBorrado.push(ids.slice());
            if (errorBorrado) return { error: errorBorrado };
            const bloqueado = ids.find((id) => protegidos.includes(id));
            if (bloqueado) return { error: { code: '23503', message: `update or delete on table "proveedores_empresa" violates foreign key constraint "inv30_albaranes_proveedor" on table "albaranes_empresa"` } };
            s.filas = s.filas.filter((r) => !ids.includes(r.id));
            s.borrados.push(...ids);
            return { error: null };
          }
        })
      };
    }
  };
  return s;
}
const crear = (s) => new Function('window', 'console', `${codigo}\nreturn sincronizarColeccionEmpresa;`)({ __nubeCliente: s.cliente }, { warn: (...a) => s.avisos.push(a.join(' ')), log() {}, error() {} });
const R = (id) => ({ id, empresa_id: 'E1', datos: { id, empresaId: 'E1', nombre: id } });
const L = (id) => ({ id, empresaId: 'E1', nombre: id });

// 1. uno protegido entre los quitados
{
  const s = servidor({ remotos: [R('P1'), R('P2'), R('P3')], protegidos: ['P1'] });
  let error = null, res;
  try { res = await crear(s)('proveedores_empresa', [L('P3')]); } catch (e) { error = e; }
  check('1a. la subida no falla entera', !error, error && (error.message || JSON.stringify(error)));
  check('1b. el que se puede borrar se borra', s.borrados.includes('P2') && !s.filas.some((r) => r.id === 'P2'), JSON.stringify(s.borrados));
  check('1c. el protegido se queda en el servidor (volverá a la pantalla al recargar)', s.filas.some((r) => r.id === 'P1'));
  check('1d. dice cuáles quedaron protegidos', JSON.stringify(res?.protegidos) === '["P1"]', JSON.stringify(res));
  check('1e. y lo deja apuntado en la consola', s.avisos.some((a) => /INV-30/.test(a) && a.includes('P1')), JSON.stringify(s.avisos));
  check('1f. lo que sí está en la pantalla se sube', s.upserts === 1);
}
// 2. sin protegidos: un solo borrado, como antes
{
  const s = servidor({ remotos: [R('P1'), R('P2'), R('P3')] });
  const res = await crear(s)('proveedores_empresa', [L('P3')]);
  check('2a. sin protegidos se borra todo de una vez', s.llamadasBorrado.length === 1 && s.borrados.sort().join() === 'P1,P2' && (res?.protegidos || []).length === 0, JSON.stringify(s.llamadasBorrado));
}
// 3. otros errores siguen parando la subida
{
  const s = servidor({ remotos: [R('P1'), R('P2')], errorBorrado: { code: '42501', message: 'permission denied' } });
  let error = null;
  try { await crear(s)('proveedores_empresa', [L('P2')]); } catch (e) { error = e; }
  check('3a. un error que no es de la clave sigue fallando (no se esconde)', error && error.code === '42501', JSON.stringify(error));
}
{
  // la clave salta en el borrado en bloque y, al borrar uno a uno, otro error distinto
  const s = servidor({ remotos: [R('P1'), R('P2'), R('P3')], protegidos: ['P1'] });
  const cliente = s.cliente;
  let vuelta = 0;
  s.cliente = { from: (t) => { const b = cliente.from(t); return { ...b, delete: () => ({ in: async (c, ids) => { vuelta += 1; if (vuelta === 1) return b.delete().in(c, ids); if (ids[0] === 'P2') return { error: { code: '57014', message: 'canceling statement due to statement timeout' } }; return b.delete().in(c, ids); } }) }; } };
  let error = null;
  try { await crear(s)('proveedores_empresa', [L('P3')]); } catch (e) { error = e; }
  check('3b. al borrar uno a uno, un error distinto también para la subida', error && error.code === '57014', JSON.stringify(error));
}
{
  const s = servidor({ remotos: [R('P1')], errorUpsert: { code: '23514', message: 'check' } });
  let error = null;
  try { await crear(s)('proveedores_empresa', [L('P1')]); } catch (e) { error = e; }
  check('3c. un fallo al subir sigue fallando', error && error.code === '23514');
}
// 4. el puente pide la versión nueva
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
check('4. index.html pide una versión del puente de almacenamiento con este cambio (inv30c o posterior)', /index-storage-bootstrap\.js\?v=(inv30c-20261223|inv16e-20261224|aviso-guardado-20261224|inv16f-20261224|lst1-20261226|ap1a-20261226|qaf-20270101)/.test(html));

console.log(`\nINV30B_SUBIDA=${fallos ? 'FAIL (' + fallos + ')' : 'PASS'}`);
process.exit(fallos ? 1 : 0);

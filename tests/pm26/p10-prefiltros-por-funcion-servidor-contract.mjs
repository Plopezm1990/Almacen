import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

// B2 (diciembre 2026): con el servidor actualizado ya no se puede escribir
// directamente en prefiltros_candidatos. El alta y el borrado pasan por
// pm11_crear_prefiltro_candidato y pm11_eliminar_prefiltro_candidato.
// Si el servidor aún no tiene esas funciones, el programa vuelve al camino
// de tabla, para que no importe qué se despliega primero.

for (const fichero of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = fs.readFileSync(fichero, 'utf8');
  const ini = src.indexOf('function crearLogicaPrefiltros(');
  const fin = src.indexOf('function debeMostrarLogoutPropietarioPM17(', ini);
  assert.ok(ini >= 0 && fin > ini, `${fichero}: no se pudo acotar crearLogicaPrefiltros`);

  function montar({ rpc, tabla }) {
    const auditado = [];
    const llamadas = [];
    const cliente = {
      rpc: async (nombre, args) => { llamadas.push(['rpc', nombre, args]); return rpc[nombre]; },
      from: () => ({
        insert: (fila) => { llamadas.push(['insert', fila]); return { ...tabla.insert }; },
        delete: () => ({ eq: () => ({ select: () => { llamadas.push(['delete']); return { ...tabla.delete }; } }) })
      })
    };
    const ctx = { window: { getSupabaseClient: async () => cliente }, crypto: { randomUUID: () => 'ab'.repeat(16) }, console };
    vm.createContext(ctx);
    vm.runInContext(src.slice(ini, fin), ctx);
    const api = ctx.crearLogicaPrefiltros({ registrarAuditoria: (a, b) => auditado.push([a, b]), empresaId: 'emp-1', localId: 'loc-1' });
    return { api, auditado, llamadas };
  }

  // Servidor con B2: se usa la función y el token lo da el servidor.
  {
    const { api, auditado, llamadas } = montar({
      rpc: {
        pm11_crear_prefiltro_candidato: { data: 'f'.repeat(64), error: null },
        pm11_eliminar_prefiltro_candidato: { data: true, error: null }
      },
      tabla: { insert: { error: { code: '42501', message: 'permission denied' } }, delete: { data: [], error: null } }
    });
    const alta = await api.crearPrefiltro('  Ana  ');
    assert.equal(alta.ok, true);
    assert.equal(alta.token, 'f'.repeat(64), 'el token es el del servidor');
    assert.deepEqual(JSON.parse(JSON.stringify(llamadas[0])), ['rpc', 'pm11_crear_prefiltro_candidato', { p_empresa_id: 'emp-1', p_local_id: 'loc-1', p_candidato_nombre: 'Ana' }]);
    const borrado = await api.eliminarPrefiltro('t1', 'Ana');
    assert.equal(borrado.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(llamadas[1])), ['rpc', 'pm11_eliminar_prefiltro_candidato', { p_empresa_id: 'emp-1', p_local_id: 'loc-1', p_token: 't1' }]);
    assert.equal(llamadas.length, 2, 'no se toca la tabla directamente');
    assert.deepEqual(auditado.map((a) => a[0]), ['Crear prefiltro de candidato', 'Eliminar prefiltro de candidato']);
  }

  // La función dice "no existía": no se audita ni se da por bueno.
  {
    const { api, auditado } = montar({ rpc: { pm11_eliminar_prefiltro_candidato: { data: false, error: null } }, tabla: {} });
    const r = await api.eliminarPrefiltro('t1', 'Ana');
    assert.equal(r.ok, false);
    assert.match(r.error, /No se ha borrado nada/);
    assert.equal(auditado.length, 0);
  }

  // Errores propios de las funciones: se explican y no se cae al camino de tabla.
  {
    const err = (m) => ({ data: null, error: { code: 'P0001', message: m } });
    const { api, llamadas, auditado } = montar({
      rpc: {
        pm11_crear_prefiltro_candidato: err('personal_contexto_no_autorizado'),
        pm11_eliminar_prefiltro_candidato: err('prefiltro_candidato_contexto_no_coincide')
      },
      tabla: { insert: { error: null }, delete: { data: [{ token: 't1' }], error: null } }
    });
    const alta = await api.crearPrefiltro('Ana');
    assert.equal(alta.ok, false);
    assert.match(alta.error, /No es tu conexi/);
    const borrado = await api.eliminarPrefiltro('t1', 'Ana');
    assert.equal(borrado.ok, false);
    assert.match(borrado.error, /de otro local/);
    assert.ok(llamadas.every((l) => l[0] === 'rpc'), 'un "no" del servidor no se salta por la tabla');
    assert.equal(auditado.length, 0);
  }

  // Servidor sin B2 (aún no tiene las funciones): camino de tabla de siempre.
  {
    const falta = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.pm11_crear_prefiltro_candidato' } };
    const { api, llamadas, auditado } = montar({
      rpc: { pm11_crear_prefiltro_candidato: falta, pm11_eliminar_prefiltro_candidato: { ...falta, error: { code: '42883', message: 'function does not exist' } } },
      tabla: { insert: { error: null }, delete: { data: [{ token: 't1' }], error: null } }
    });
    const alta = await api.crearPrefiltro('Ana');
    assert.equal(alta.ok, true);
    assert.ok(alta.token.length >= 32);
    assert.equal(llamadas[1][0], 'insert');
    assert.equal(llamadas[1][1].empresa_id, 'emp-1');
    const borrado = await api.eliminarPrefiltro('t1', 'Ana');
    assert.equal(borrado.ok, true);
    assert.equal(llamadas[3][0], 'delete');
    assert.equal(auditado.length, 2);
  }
  console.log(`P10_${fichero === 'fuente.js' ? 'FUENTE' : 'RECUPERADO'}=PASS`);
}
console.log('PM26 P10 — prefiltros por función del servidor, con vuelta atrás: contrato OK');

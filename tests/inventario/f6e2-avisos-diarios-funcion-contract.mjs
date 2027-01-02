/**
 * Contrato de la función de servidor supabase/functions/avisos-diarios (fase 6, entrega 2).
 *
 *   node tests/inventario/f6e2-avisos-diarios-funcion-contract.mjs
 *
 * El núcleo (nucleo.mjs) se prueba con una base y un envío falsos:
 *   N1. Sin clave, o con clave que la base rechaza → 401 y no envía nada.
 *   N2. Con avisos: envía a los Propietarios y Encargados activos del local (no a Cajero/a, no a otro local,
 *       no a perfiles inactivos, sí a quien tiene todos los locales).
 *   N3. El mensaje lleva el título y el cuerpo del resumen, y url "/".
 *   N4. Borra los dispositivos caducados (404/410) y guarda el resultado de cada local.
 *   N5. Un fallo al enviar a un local no para los demás.
 *   N6. La función no lee la tabla de locales: service_role no tiene permiso de lectura sobre ella (QA y producción,
 *       02/01/2027). La base ya solo devuelve locales activos de su empresa al reclamar (migración 20270102120000).
 * Y, sin ejecutar Deno, comprueba index.ts y el manifiesto de seguridad:
 *   S1. index.ts solo acepta POST, lee la clave de la cabecera x-avisos-token y usa el núcleo.
 *   S2. Sin URL de proyecto ni credenciales escritas; las claves salen de variables de entorno.
 *   S3. El manifiesto declara avisos-diarios sin JWT, con clave interna de Vault.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const leer = (rel) => { try { return readFileSync(path.join(raiz, rel), 'utf8'); } catch { return ''; } };
let fallos = 0;
const check = (n, ok, d = '') => { if (!ok) fallos++; console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${n}${!ok && d ? ' — ' + (typeof d === 'string' ? d : JSON.stringify(d)) : ''}`); };

let nucleo = null;
try { nucleo = await import(pathToFileURL(path.join(raiz, 'supabase/functions/avisos-diarios/nucleo.mjs')).href); } catch (e) { /* en rojo */ }
check('0 existe el núcleo con procesarAvisosDiarios', typeof nucleo?.procesarAvisosDiarios === 'function');

const TOKEN = 'a'.repeat(64);
function base({ avisos } = {}) {
  const llamadas = { rpc: [], borrados: [] };
  const datos = {
    suscripciones: [
      { endpoint: 'e-prop', p256dh: 'p', auth: 'a', user_id: 'U-PROP' },
      { endpoint: 'e-enc', p256dh: 'p', auth: 'a', user_id: 'U-ENC' },
      { endpoint: 'e-caj', p256dh: 'p', auth: 'a', user_id: 'U-CAJ' },
      { endpoint: 'e-otro-local', p256dh: 'p', auth: 'a', user_id: 'U-ENC2' },
      { endpoint: 'e-todos', p256dh: 'p', auth: 'a', user_id: 'U-TODOS' },
      { endpoint: 'e-inactivo', p256dh: 'p', auth: 'a', user_id: 'U-INACT' },
      { endpoint: 'e-caducado', p256dh: 'p', auth: 'a', user_id: 'U-PROP' },
      { endpoint: 'e-anonimo', p256dh: 'p', auth: 'a', user_id: null },
    ],
    perfiles: [
      { user_id: 'U-PROP', activo: true }, { user_id: 'U-ENC', activo: true }, { user_id: 'U-CAJ', activo: true },
      { user_id: 'U-ENC2', activo: true }, { user_id: 'U-TODOS', activo: true }, { user_id: 'U-INACT', activo: false },
    ],
    membresias: [
      { user_id: 'U-PROP', empresa_id: 'E1', local_id: 'L1', todos_locales: false, rol: 'Propietario', activo: true },
      { user_id: 'U-ENC', empresa_id: 'E1', local_id: 'L1', todos_locales: false, rol: 'Encargado', activo: true },
      { user_id: 'U-CAJ', empresa_id: 'E1', local_id: 'L1', todos_locales: false, rol: 'Cajero/a', activo: true },
      { user_id: 'U-ENC2', empresa_id: 'E1', local_id: 'L2', todos_locales: false, rol: 'Encargado', activo: true },
      { user_id: 'U-TODOS', empresa_id: 'E1', local_id: null, todos_locales: true, rol: 'Propietario', activo: true },
      { user_id: 'U-INACT', empresa_id: 'E1', local_id: 'L1', todos_locales: false, rol: 'Propietario', activo: true },
    ],
  };
  const db = {
    async rpc(nombre, args) {
      llamadas.rpc.push({ nombre, args });
      if (nombre === 'inv_avisos_diarios_reclamar') {
        if (args.p_token !== TOKEN) return { data: { ok: false, motivo: 'TOKEN_NO_VALIDO' }, error: null };
        return { data: { ok: true, fecha: '2027-01-04', avisos: avisos || [] }, error: null };
      }
      if (nombre === 'inv_avisos_diarios_resultado') return { data: { ok: args.p_token === TOKEN }, error: null };
      return { data: null, error: { message: 'rpc desconocida' } };
    },
    async suscripciones() { return datos.suscripciones; },
    async perfiles(ids) { return datos.perfiles.filter((p) => ids.includes(p.user_id)); },
    async membresias(ids, empresaId) { return datos.membresias.filter((m) => ids.includes(m.user_id) && m.empresa_id === empresaId); },
    async borrarSuscripciones(endpoints) { llamadas.borrados.push(...endpoints); },
  };
  return { db, llamadas };
}
function envio({ fallaLocal = null } = {}) {
  const enviados = [];
  return {
    enviados,
    async enviar(sub, payload) {
      const p = JSON.parse(payload);
      if (sub.endpoint === 'e-caducado') { const e = new Error('gone'); e.statusCode = 410; throw e; }
      if (fallaLocal && p.cuerpo.includes(fallaLocal)) { const e = new Error('caído'); e.statusCode = 500; throw e; }
      enviados.push({ endpoint: sub.endpoint, ...p });
    },
  };
}
const AVISO_L1 = { empresa_id: 'E1', local_id: 'L1', fecha: '2027-01-04', titulo: 'Resumen del día', cuerpo: '2 productos bajo mínimo: Harina, Sal.' };
const AVISO_L2 = { empresa_id: 'E1', local_id: 'L2', fecha: '2027-01-04', titulo: 'Resumen del día', cuerpo: '1 merma por aprobar.' };

if (nucleo) {
  const { procesarAvisosDiarios } = nucleo;
  // N1
  {
    const { db, llamadas } = base({ avisos: [AVISO_L1] }); const tx = envio();
    const sin = await procesarAvisosDiarios({ token: '', db, enviar: tx.enviar });
    check('N1 sin clave → 401 sin llamar a la base', sin.status === 401 && llamadas.rpc.length === 0, sin);
    const mala = await procesarAvisosDiarios({ token: 'b'.repeat(64), db, enviar: tx.enviar });
    check('N1 clave rechazada por la base → 401 y nada enviado', mala.status === 401 && tx.enviados.length === 0, mala);
  }
  // N2, N3, N4
  {
    const { db, llamadas } = base({ avisos: [AVISO_L1] }); const tx = envio();
    const r = await procesarAvisosDiarios({ token: TOKEN, db, enviar: tx.enviar });
    const a = tx.enviados.map((x) => x.endpoint).sort();
    check('N2 envía a Propietario, Encargado y a quien tiene todos los locales; no a Cajero/a, otro local, inactivo ni anónimo',
      JSON.stringify(a) === JSON.stringify(['e-enc', 'e-prop', 'e-todos']), a);
    check('N3 el mensaje lleva título, cuerpo del resumen y url "/"',
      tx.enviados.every((x) => x.titulo === 'Resumen del día' && x.cuerpo === AVISO_L1.cuerpo && x.url === '/'), tx.enviados[0]);
    check('N4 borra los dispositivos caducados', JSON.stringify(llamadas.borrados) === '["e-caducado"]', llamadas.borrados);
    const res = llamadas.rpc.find((x) => x.nombre === 'inv_avisos_diarios_resultado');
    check('N4 guarda el resultado del local con la clave y la fecha',
      res && res.args.p_token === TOKEN && res.args.p_empresa_id === 'E1' && res.args.p_local_id === 'L1' && res.args.p_fecha === '2027-01-04'
      && res.args.p_resultado.enviados === 3 && res.args.p_resultado.caducados === 1 && res.args.p_resultado.destinatarios === 4, res);
    check('N4 responde 200 con el recuento', r.status === 200 && r.body.ok === true && r.body.locales === 1 && r.body.enviados === 3, r);
  }
  // N5
  {
    const { db, llamadas } = base({ avisos: [AVISO_L1, AVISO_L2] }); const tx = envio({ fallaLocal: 'Harina' });
    const r = await procesarAvisosDiarios({ token: TOKEN, db, enviar: tx.enviar });
    const resL2 = llamadas.rpc.find((x) => x.nombre === 'inv_avisos_diarios_resultado' && x.args.p_local_id === 'L2');
    const resL1 = llamadas.rpc.find((x) => x.nombre === 'inv_avisos_diarios_resultado' && x.args.p_local_id === 'L1');
    check('N5 un fallo al enviar a L1 no para L2', r.status === 200 && tx.enviados.some((x) => x.endpoint === 'e-otro-local') && resL2?.args.p_resultado.enviados === 2, r);
    check('N5 el fallo de L1 queda guardado', resL1?.args.p_resultado.fallidos === 3, resL1);
  }
  // N6: la base falsa no tiene localActivo; si el núcleo lo pidiera, el envío fallaría (N2).
  {
    const { db, llamadas } = base({ avisos: [AVISO_L1] }); const tx = envio();
    await procesarAvisosDiarios({ token: TOKEN, db, enviar: tx.enviar });
    const res = llamadas.rpc.find((x) => x.nombre === 'inv_avisos_diarios_resultado');
    check('N6 envía sin preguntar a la tabla de locales (lo hace la base al reclamar)', tx.enviados.length === 3 && res?.args.p_resultado.motivo === undefined, res);
  }
}

// Estático
const idx = leer('supabase/functions/avisos-diarios/index.ts');
const nucleoFuente = leer('supabase/functions/avisos-diarios/nucleo.mjs');
check('S1 index.ts solo acepta POST', /req\.method !== "POST"/.test(idx));
check('S1 index.ts lee la clave de la cabecera x-avisos-token', /req\.headers\.get\("x-avisos-token"\)/.test(idx));
check('S1 index.ts usa el núcleo', /from "\.\/nucleo\.mjs"/.test(idx) && /procesarAvisosDiarios\(/.test(idx));
check('S2 sin URL de proyecto ni credenciales escritas', idx !== '' && !/https:\/\/[a-z]{20}\.supabase\.co/i.test(idx)
  && !/sb_secret_|eyJ[a-zA-Z0-9_-]{20,}/.test(idx) && !/qjqorixtkilwsndqayyx|flqercbgpgmmfaakrwkc/.test(idx + nucleoFuente));
check('S2 las claves salen de variables de entorno', /Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/.test(idx) && /Deno\.env\.get\("VAPID_PRIVATE_KEY"\)/.test(idx));
const nuc = leer('supabase/functions/avisos-diarios/nucleo.mjs');
check('N6 ni el núcleo ni index.ts leen la tabla de locales', idx !== '' && !/from\("locales"\)/.test(idx) && !/localActivo|LOCAL_INACTIVO/.test(nuc + idx), 'quita la lectura de locales');
check('S2 el núcleo usa el filtro común de destinatarios', /filterRecipientSubscriptions/.test(nuc) && /\.\.\/_shared\/tenant-scope\.js/.test(nuc));
let manifest = {};
try { manifest = JSON.parse(leer('supabase/functions/edge-security-manifest.json')); } catch {}
const m = (manifest.functions || []).find((f) => f.slug === 'avisos-diarios');
check('S3 el manifiesto declara avisos-diarios sin JWT y con clave interna', m?.verify_jwt === false && m?.exposure === 'internal-vault-token' && m?.service_role === true, m);

console.log(fallos ? `\n${fallos} comprobación(es) fallan` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);

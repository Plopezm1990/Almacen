/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261219190000_abc_verifactu_f6b_declaracion_responsable_qa.sql
 *
 *   node tests/rediseno/verifactu-f6b-declaracion-pglite-contract.mjs
 *
 * D6, paso 6b: declaración responsable (Orden HAC/1177/2024, art. 15). Qué se fija:
 *   1. El sistema declarado lo pone el servidor y coincide con el que va en cada registro.
 *   2. Firmar: PRUEBAS con ABC_EMISOR_CAMBIAR; PRODUCCION solo el administrador de la plataforma.
 *   3. Validación en el servidor con las mismas reglas que el módulo; datos limpios y sin claves extra.
 *   4. Revisiones: la nueva deja la anterior SUSTITUIDA; una sola VIGENTE por entorno y versión.
 *   5. Inmutable: no se cambia ni se borra; idempotente por operación.
 *   6. Leer: quien cobra, opera la caja o gestiona el emisor; nadie más.
 *   7. El texto que genera el módulo sale de lo guardado tal cual.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261219190000_abc_verifactu_f6b_declaracion_responsable_qa.sql'), 'utf8');
const dr = await import(new URL('fiscal/verifactu/declaracion-responsable.mjs', 'file://' + raiz + '/'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function intenta(db, sql, params) {
  try { return { ok: true, filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}

const E = 'EMP-DR', L = 'LOC-DR', L2 = 'LOC-OTRO';
const EMISOR = '11111111-1111-4111-8111-111111111111';
const CAJERO = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';
const NADIE = '44444444-4444-4444-8444-444444444444';

const db = new PGlite();
check('andamio', (await exec(db, `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema private to authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function private.abc_tiene_capacidad(p_empresa_id text, p_local_id text, p_capacidad text) returns boolean
    language sql stable as $$ select p_empresa_id = '${E}' and p_local_id = '${L}' and (
      (auth.uid() = '${EMISOR}'::uuid and p_capacidad in ('ABC_EMISOR_CAMBIAR', 'ABC_COBRO_INICIAR'))
      or (auth.uid() = '${CAJERO}'::uuid and p_capacidad = 'ABC_COBRO_INICIAR')) $$;
  create function private.es_admin_plataforma() returns boolean
    language sql stable as $$ select auth.uid() = '${ADMIN}'::uuid $$;`)).ok);

const m = await exec(db, MIG);
check('la migración se aplica', m.ok, m.error);

const como = async (usuario, sql, params, rol = 'authenticated') => {
  if (usuario) await exec(db, `set request.jwt.claim.sub = '${usuario}'`);
  await exec(db, `set role ${rol}`);
  const r = await intenta(db, sql, params);
  await exec(db, 'reset role');
  await exec(db, `set request.jwt.claim.sub = ''`);
  return r.ok ? r.filas[0].r : { error: r.error };
};
const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
// Datos ficticios: NIF de ejemplo con letra de control válida, no corresponde a nadie.
const datos = (cambios = {}) => ({
  entorno: 'PRUEBAS',
  sistema: { nombre: 'Otro nombre', id: 'ZZ', version: '9.9.9', componentes: dr.COMPONENTES_LA_SUITE, soloVerifactu: false, multiOt: false, tiposFirma: 'x' },
  productor: { nombre: '  Productora   de Pruebas, S.L. ', nif: 'b12345674', direccion: 'Calle Ficticia 1, 28001 Madrid (España)', extra: 'no' },
  firma: { fecha: hoy, localidad: 'Madrid', pais: 'España' },
  anexo: { web: 'https://ejemplo.invalid' },
  sobrante: { a: 1 },
  ...cambios,
});
const firmar = (usuario, entorno, d, op, local = L) =>
  como(usuario, `select public.abc_verifactu_declaracion_firmar($1, $2, $3, $4::jsonb, $5) r`, [E, local, entorno, JSON.stringify(d), op]);
const leer = (usuario, local = L, rol = 'authenticated') =>
  como(usuario, `select public.abc_verifactu_declaracion_leer($1, $2) r`, [E, local], rol);

// 1. Sistema
const sis = (await db.query(`select private.abc_verifactu_sistema_actual() s`)).rows[0].s;
check('el sistema del servidor es el del módulo y de cada registro', sis.nombre === dr.SISTEMA_DECLARADO.nombre && sis.id === dr.SISTEMA_DECLARADO.id
  && sis.version === dr.SISTEMA_DECLARADO.version && sis.soloVerifactu === dr.SISTEMA_DECLARADO.soloVerifactu && sis.multiOt === dr.SISTEMA_DECLARADO.multiOt, JSON.stringify(sis));

// 6. Leer sin declaración
const l0 = await leer(CAJERO);
check('leer sin declaración: vigentes nulas e historial vacío', l0.ok === true && l0.vigentes.PRUEBAS === null && l0.vigentes.PRODUCCION === null && l0.historial.length === 0, JSON.stringify(l0));
check('el cajero no puede firmar; puede leer', l0.puede_firmar.PRUEBAS === false && l0.puede_firmar.PRODUCCION === false);
check('el emisor puede firmar en pruebas, no en producción', (await leer(EMISOR)).puede_firmar.PRUEBAS === true && (await leer(EMISOR)).puede_firmar.PRODUCCION === false);
check('sin permiso en el local: SIN_PERMISO', (await leer(NADIE)).motivo === 'SIN_PERMISO' && (await leer(EMISOR, L2)).motivo === 'SIN_PERMISO');
check('sin sesión: SIN_PERMISO', (await leer(null)).motivo === 'SIN_PERMISO');
check('anon no puede leer', /permission denied/.test((await leer(CAJERO, L, 'anon')).error || ''));

// 2. Permisos de firma
check('el cajero no firma', (await firmar(CAJERO, 'PRUEBAS', datos(), 'op-cajero-1')).motivo === 'SIN_PERMISO');
check('el emisor no firma producción', (await firmar(EMISOR, 'PRODUCCION', datos({ entorno: 'PRODUCCION' }), 'op-emisor-prod')).motivo === 'SIN_PERMISO');
check('el emisor no firma en otro local', (await firmar(EMISOR, 'PRUEBAS', datos(), 'op-emisor-otro', L2)).motivo === 'SIN_PERMISO');
check('entorno inventado: SIN_PERMISO', (await firmar(EMISOR, 'OTRO', datos(), 'op-emisor-otro2')).motivo === 'SIN_PERMISO');

// 3. Validación
const invalidos = [
  ['h', datos({ productor: { nif: 'B12345674', direccion: 'Calle Ficticia 1, 28001 Madrid' } })],
  ['i', datos({ productor: { nombre: 'Productora', nif: '123', direccion: 'Calle Ficticia 1, 28001 Madrid' } })],
  ['i', datos({ productor: { nombre: 'Productora', nif: '', direccion: 'Calle Ficticia 1, 28001 Madrid' } })],
  ['i', datos({ productor: { nombre: 'Productora', nif: '', otroId: { tipo: '03', numero: 'X1', pais: 'ES' }, direccion: 'Calle Ficticia 1, 28001 Madrid' } })],
  ['j', datos({ productor: { nombre: 'Productora', nif: 'B12345674', direccion: 'corta' } })],
  ['l_fecha', datos({ firma: { fecha: '2026-02-30', localidad: 'Madrid', pais: 'España' } })],
  ['l_fecha', datos({ firma: { fecha: '2099-01-01', localidad: 'Madrid', pais: 'España' } })],
  ['l_fecha', datos({ firma: { fecha: '2020-01-01', localidad: 'Madrid', pais: 'España' } })],
  ['l_lugar', datos({ firma: { fecha: hoy, localidad: ' ', pais: 'España' } })],
  ['d', datos({ sistema: { componentes: 'poco' } })],
  ['anexo', datos({ anexo: { web: 'x'.repeat(501) } })],
];
let iv = 0;
for (const [campo, d] of invalidos) {
  const r = await firmar(EMISOR, 'PRUEBAS', d, `op-invalido-${iv++}`);
  check(`datos inválidos (${campo})`, r.ok === false && r.motivo === 'DATOS_INVALIDOS' && r.campo === campo, JSON.stringify(r));
}
check('operación demasiado corta', (await firmar(EMISOR, 'PRUEBAS', datos(), 'x')).motivo === 'PARAMETROS_INVALIDOS');

// 4. Firmar y revisiones
const f1 = await firmar(EMISOR, 'PRUEBAS', datos(), 'op-firma-0001');
check('el emisor firma la revisión 1 de la versión en uso', f1.ok === true && f1.revision === 1 && f1.version === sis.version && f1.replayed === false, JSON.stringify(f1));
const l1 = await leer(CAJERO);
const g = l1.vigentes.PRUEBAS?.datos;
check('el servidor pone el sistema declarado (no el que manda el cliente)', g?.sistema.nombre === sis.nombre && g.sistema.id === 'LA' && g.sistema.version === sis.version
  && g.sistema.soloVerifactu === true && g.sistema.multiOt === true && g.sistema.tiposFirma === '', JSON.stringify(g?.sistema));
check('datos limpios: espacios, NIF en mayúsculas y sin claves extra', g?.productor.nombre === 'Productora de Pruebas, S.L.' && g.productor.nif === 'B12345674'
  && !('extra' in g.productor) && !('sobrante' in g) && g.entorno === 'PRUEBAS' && g.anexo.web === 'https://ejemplo.invalid' && g.anexo.otros === '', JSON.stringify(g));
check('el cajero ve la declaración vigente', l1.ok && l1.vigentes.PRUEBAS.revision === 1 && l1.historial.length === 1);
check('el historial no dice quién firmó', !JSON.stringify(l1).includes(EMISOR));
let textoOk = true;
try { const t = dr.textoDeclaracion(g); textoOk = t.includes(dr.TITULO_DECLARACION) && t.includes('Productora de Pruebas, S.L.') && t.includes(`versión ${sis.version}`); } catch (e) { textoOk = false; }
check('el módulo genera el texto con lo guardado tal cual', textoOk);
const otroId = await firmar(EMISOR, 'PRUEBAS', datos({ productor: { nombre: 'Productora extranjera', nif: '', otroId: { tipo: '03', numero: 'P123', pais: 'pt' }, direccion: 'Rua Ficticia 2, Lisboa (Portugal)' } }), 'op-firma-0002');
check('productor sin NIF español: revisión 2 con otro número', otroId.ok === true && otroId.revision === 2, JSON.stringify(otroId));
const l2 = await leer(EMISOR);
const hist = l2.historial;
check('la nueva revisión deja la anterior SUSTITUIDA', l2.vigentes.PRUEBAS.revision === 2 && hist.length === 2
  && hist.find((h) => h.revision === 1).estado === 'SUSTITUIDA' && hist.find((h) => h.revision === 1).sustituida_at
  && hist.find((h) => h.revision === 2).estado === 'VIGENTE', JSON.stringify(hist.map((h) => [h.revision, h.estado])));
check('otroId guardado con país en mayúsculas', l2.vigentes.PRUEBAS.datos.productor.otroId?.pais === 'PT' && l2.vigentes.PRUEBAS.datos.productor.nif === '');

// 5. Idempotencia e inmutabilidad
const rep = await firmar(EMISOR, 'PRUEBAS', datos(), 'op-firma-0002');
check('repetir la operación no crea otra revisión', rep.ok === true && rep.replayed === true && rep.revision === 2, JSON.stringify(rep));
check('la misma operación por otra persona: OPERACION_DUPLICADA', (await firmar(ADMIN, 'PRODUCCION', datos({ entorno: 'PRODUCCION' }), 'op-firma-0002')).motivo === 'OPERACION_DUPLICADA');
const cambio = await intenta(db, `update private.abc_verifactu_declaraciones set datos = '{}'::jsonb where revision = 2`);
check('no se pueden cambiar los datos firmados', !cambio.ok && /inmutable/.test(cambio.error), cambio.error);
const revivir = await intenta(db, `update private.abc_verifactu_declaraciones set estado = 'VIGENTE', sustituida_at = null where revision = 1`);
check('una SUSTITUIDA no vuelve a VIGENTE', !revivir.ok, revivir.error);
const borrar = await intenta(db, `delete from private.abc_verifactu_declaraciones`);
check('no se pueden borrar', !borrar.ok && /inmutable/.test(borrar.error), borrar.error);
const dos = await intenta(db, `insert into private.abc_verifactu_declaraciones (entorno, version_sistema, revision, datos, operation_id, firmada_por)
  values ('PRUEBAS', '${sis.version}', 9, '{}'::jsonb, 'op-directa-01', '${EMISOR}')`);
check('una sola VIGENTE por entorno y versión', !dos.ok && /vigente_uq/.test(dos.error), dos.error);

// 2b. Producción: solo el administrador de la plataforma; independiente de pruebas
check('sin declaración de producción: vigente(PRODUCCION) falso', (await db.query(`select private.abc_verifactu_declaracion_vigente('PRODUCCION') v`)).rows[0].v === false);
check('con declaración de pruebas: vigente(PRUEBAS) verdadero', (await db.query(`select private.abc_verifactu_declaracion_vigente('PRUEBAS') v`)).rows[0].v === true);
const fp = await firmar(ADMIN, 'PRODUCCION', datos({ entorno: 'PRODUCCION' }), 'op-produccion-01');
check('el administrador de la plataforma firma producción', fp.ok === true && fp.entorno === 'PRODUCCION' && fp.revision === 1, JSON.stringify(fp));
check('vigente(PRODUCCION) ya es verdadero', (await db.query(`select private.abc_verifactu_declaracion_vigente('PRODUCCION') v`)).rows[0].v === true);
check('pruebas sigue en su revisión 2', (await leer(CAJERO)).vigentes.PRUEBAS.revision === 2);

// Seguridad de los objetos
const perm = (await db.query(`select
  has_function_privilege('authenticated', 'public.abc_verifactu_declaracion_leer(text,text)', 'execute') l,
  has_function_privilege('anon', 'public.abc_verifactu_declaracion_firmar(text,text,text,jsonb,text)', 'execute') fa,
  has_function_privilege('authenticated', 'public.abc_verifactu_declaracion_firmar(text,text,text,jsonb,text)', 'execute') f,
  has_function_privilege('authenticated', 'private.abc_verifactu_declaracion_vigente(text)', 'execute') va,
  has_function_privilege('service_role', 'private.abc_verifactu_declaracion_vigente(text)', 'execute') vs,
  has_table_privilege('authenticated', 'private.abc_verifactu_declaraciones', 'select') t`)).rows[0];
check('permisos: solo authenticated usa las funciones públicas; la tabla y vigente() no', perm.l && perm.f && !perm.fa && !perm.va && perm.vs && !perm.t, JSON.stringify(perm));
check('RLS activado', (await db.query(`select relrowsecurity r from pg_class where relname = 'abc_verifactu_declaraciones'`)).rows[0].r === true);
const directa = await como(EMISOR, `select count(*) r from private.abc_verifactu_declaraciones`, []);
check('nadie lee la tabla directamente', /permission denied/.test(directa.error || ''), JSON.stringify(directa));
check('la migración no trae datos de ningún productor', !/'[A-Z0-9]{8}[A-Z]'/.test(MIG) && !/values\s*\(\s*'(PRUEBAS|PRODUCCION)'/i.test(MIG));

const total = (await db.query(`select count(*)::int n from private.abc_verifactu_declaraciones`)).rows[0].n;
check('la migración aplicada dos veces no falla ni cambia nada', (await exec(db, MIG)).ok && (await db.query(`select count(*)::int n from private.abc_verifactu_declaraciones`)).rows[0].n === total);

await db.close();
console.log(fallos === 0 ? '\nVERIFACTU_F6B_DECLARACION=PASS' : `\nVERIFACTU_F6B_DECLARACION=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);

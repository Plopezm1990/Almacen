import fs from 'node:fs';
import assert from 'node:assert/strict';

const createAccount = fs.readFileSync('supabase/functions/crear-cuenta-empleado/index.ts', 'utf8');
const notify = fs.readFileSync('supabase/functions/enviar-notificacion/index.ts', 'utf8');
const prefiltro = fs.readFileSync('supabase/functions/prefiltro-candidato/index.ts', 'utf8');
const workerQa = fs.readFileSync('supabase/functions/c07d-worker-qa/index.ts', 'utf8');
const verifactuQa = fs.readFileSync('supabase/functions/verifactu-worker-qa/index.ts', 'utf8');
const verifactuProd = fs.readFileSync('supabase/functions/verifactu-worker/index.ts', 'utf8');
const avisosDiarios = fs.readFileSync('supabase/functions/avisos-diarios/index.ts', 'utf8') + fs.readFileSync('supabase/functions/avisos-diarios/nucleo.mjs', 'utf8');
const entrevista = fs.readFileSync('supabase/functions/entrevista-personal/index.ts', 'utf8');
const importarAlbaran = fs.readFileSync('supabase/functions/importar-albaran/index.ts', 'utf8');
const importarNomina = fs.readFileSync('supabase/functions/importar-nomina/index.ts', 'utf8');
const shared = fs.readFileSync('supabase/functions/_shared/tenant-scope.js', 'utf8');
const manifest = JSON.parse(fs.readFileSync('supabase/functions/edge-security-manifest.json', 'utf8'));
const rateMigration = fs.readFileSync('supabase/migrations/20260922080500_p2_sec_prefiltro_rate_limit_rpc.sql', 'utf8');
const f01Migration = fs.readFileSync('supabase/migrations/20260922095000_p2_sec_revoke_pm05_scope_anon.sql', 'utf8');
const finalizeAccountMigration = fs.readFileSync('supabase/migrations/20260922180000_p2_sec_pm11_finalize_account_dependency.sql', 'utf8');
const prepareAccountMigration = finalizeAccountMigration;

assert.equal(manifest.base_release, 'e8de01fbdad63bd7fbe57982e3ae978e06d1ca52');
assert.deepEqual(
  manifest.functions.map((x) => [x.slug, x.verify_jwt]),
  [
    ['crear-cuenta-empleado', true],
    ['enviar-notificacion', false],
    ['prefiltro-candidato', false],
    ['c07d-worker-qa', true],
    ['verifactu-worker-qa', true],
    ['verifactu-worker', true],
    ['avisos-diarios', false],
    ['entrevista-personal', true],
    ['importar-albaran', false],
    ['importar-nomina', false],
  ],
);

for (const [name, source] of Object.entries({ createAccount, notify, prefiltro, workerQa, verifactuQa, verifactuProd, avisosDiarios, entrevista, importarAlbaran, importarNomina })) {
  assert.doesNotMatch(source, /https:\/\/[a-z]{20}\.supabase\.co/i, name + ' must not hardcode a Supabase project URL');
  assert.doesNotMatch(source, /sb_secret_|eyJ[a-zA-Z0-9_-]{20,}/, name + ' must not contain credential literals');
}

// F3-4: funciones de IA copiadas de producción (02/01/2027). Comprueban la sesión con el servidor y el cargo
// activo en perfiles antes de llamar a la IA; no leen ni guardan datos del negocio.
assert.match(entrevista, /supabaseAdmin\.auth\.getUser\(match\[1\]\)/);
assert.match(entrevista, /perfil\.rol !== "Propietario" && perfil\.rol !== "Encargado"/);
assert.ok(entrevista.indexOf('await autenticar(req)') > 0 && entrevista.indexOf('await autenticar(req)') < entrevista.indexOf('anthropic.messages.create('),
  'entrevista-personal must check the session before calling the AI');
for (const [name, source] of [['importar-albaran', importarAlbaran], ['importar-nomina', importarNomina]]) {
  assert.match(source, /fetch\(`\$\{supabaseUrl\}\/auth\/v1\/user`/, name + ' must check the session with Auth');
  assert.match(source, /perfil\?\.activo !== true/, name + ' must require an active profile');
  assert.ok(source.indexOf('await autorizar(req)') > 0 && source.indexOf('await autorizar(req)') < source.indexOf('https://api.anthropic.com/v1/messages'),
    name + ' must check the session before calling the AI');
  assert.doesNotMatch(source, /\/rest\/v1\/(?!perfiles\?)/, name + ' must not read other tables');
}
assert.match(importarAlbaran, /\["Propietario", "Encargado"\]\.includes\(perfil\?\.rol\)/);
assert.match(importarNomina, /perfil\?\.rol !== "Propietario"\)/);
assert.doesNotMatch(importarNomina, /"Encargado"/, 'importar-nomina is for Propietario only');

// avisos-diarios: sin JWT, pero la clave de Vault la comprueba la base antes de leer nada, y solo llega
// a Propietarios y Encargados del local con el filtro común.
assert.match(avisosDiarios, /req\.headers\.get\("x-avisos-token"\)/);
assert.match(avisosDiarios, /db\.rpc\("inv_avisos_diarios_reclamar"/);
assert.ok(avisosDiarios.indexOf('db.rpc("inv_avisos_diarios_reclamar"') < avisosDiarios.indexOf('db.suscripciones()'));
assert.match(avisosDiarios, /filterRecipientSubscriptions/);
assert.match(avisosDiarios, /ROLES_RESUMEN = \["Propietario", "Encargado"\]/);

assert.match(workerQa, /caller\.auth\.getUser\(\)/);
assert.match(workerQa, /modo !== "QA_SIMULADOR"/);
assert.match(workerQa, /aeat_real: false/);
assert.match(workerQa, /abc_c07d_reclamar_cola_fiscal/);
assert.match(workerQa, /abc_c07d_resolver_cola_fiscal/);
assert.doesNotMatch(workerQa, /SUPABASE_SERVICE_ROLE_KEY/);

// D6 fase 3: el trabajador VERI*FACTU usa service_role solo tras comprobar la sesión y el permiso, y solo en QA.
assert.match(verifactuQa, /caller\.auth\.getUser\(\)/);
assert.match(verifactuQa, /caller\.rpc\("abc_verifactu_qa_autorizar_envio"/);
assert.match(verifactuQa, /QA_PROJECT_REF = "qjqorixtkilwsndqayyx"/);
assert.match(verifactuQa, /endpointVerifactu\("PRUEBAS", tipoCertificado\)/);
assert.doesNotMatch(verifactuQa, /PRODUCCION|permitirProduccion/);
assert.match(verifactuProd, /PROD_PROJECT_REF = "flqercbgpgmmfaakrwkc"/);
assert.match(verifactuProd, /caller\.rpc\("abc_verifactu_prod_autorizar_envio"/);
assert.ok(verifactuProd.indexOf('caller.rpc("abc_verifactu_prod_autorizar_envio"') < verifactuProd.indexOf('createClient(supabaseUrl, serviceKey'),
  'verifactu-worker must check the platform admin and the production gates before using service_role');
assert.doesNotMatch(verifactuProd, /qjqorixtkilwsndqayyx|abc_verifactu_qa_reclamar_lote|VERIFACTU_QA_CERT_PEM/);
// D6 paso 6d-3: el aviso automático de producción solo usa service_role para comprobar su token; la cola, después.
assert.ok(verifactuProd.indexOf('verificador.rpc("abc_verifactu_prod_validar_auto"') > verifactuProd.indexOf('caller.rpc("abc_verifactu_prod_autorizar_envio"'));
assert.ok(verifactuProd.indexOf('verificador.rpc("abc_verifactu_prod_validar_auto"') < verifactuProd.indexOf('const admin = createClient(supabaseUrl, serviceKey'),
  'la cola de producción solo se toca después de comprobar el aviso');
assert.ok(verifactuQa.indexOf('caller.rpc("abc_verifactu_qa_autorizar_envio"') < verifactuQa.indexOf('createClient(supabaseUrl, serviceKey'),
  'service_role solo después de autorizar');
// D6 fase 4: el aviso automático de la base de datos solo usa service_role para comprobar su token, y la cola
// solo se toca después (cliente admin creado tras el certificado).
assert.ok(verifactuQa.indexOf('verificador.rpc("abc_verifactu_qa_validar_auto"') > verifactuQa.indexOf('caller.rpc("abc_verifactu_qa_autorizar_envio"'));
assert.ok(verifactuQa.indexOf('verificador.rpc("abc_verifactu_qa_validar_auto"') < verifactuQa.indexOf('const admin = createClient(supabaseUrl, serviceKey'),
  'la cola solo se toca después de comprobar el aviso');

assert.match(createAccount, /SUPABASE_SERVICE_ROLE_KEY/);
assert.match(createAccount, /caller\.auth\.getUser\(\)/);
assert.match(createAccount, /\.rpc\(\s*"pm11_preparar_cuenta_empleado"/);
assert.doesNotMatch(createAccount, /admin\.from\("empleados"\)/);
assert.doesNotMatch(createAccount, /admin\.from\("membresias_usuario"\)/);
assert.match(createAccount, /p_empresa_id:\s*empleado\.empresa_id/);
assert.match(createAccount, /p_local_id:\s*empleado\.local_id/);
assert.match(createAccount, /pm11_finalizar_creacion_cuenta_empleado/);
assert.doesNotMatch(createAccount, /const\s*\{[^}]*empresaId[^}]*\}\s*=\s*await req\.json/s);

assert.match(notify, /x-notification-secret/);
assert.match(notify, /admin\.auth\.getUser\(match\[1\]\)/);
assert.match(notify, /\.from\("locales"\)[\s\S]{0,200}\.select\("id,empresa_id,activo"\)/);
assert.match(notify, /\.from\("membresias_usuario"\)/);
assert.match(notify, /filterRecipientSubscriptions/);
assert.match(notify, /const identified = \(subscriptions \|\| \[\]\)\.filter\(\(s\) => !!s\.user_id\)/);
assert.match(notify, /No se puede determinar una empresa única/);
assert.match(notify, /El local no pertenece a la empresa indicada/);
assert.doesNotMatch(notify, /rolDestino\s*=\s*"Propietario"/);

assert.match(prefiltro, /\.select\("estado,candidato_nombre,expira_en,empresa_id,local_id"\)/);
assert.match(prefiltro, /\.rpc\("registrar_intento_prefiltro",\s*\{\s*p_clave:\s*clave\s*\}\)/);
assert.match(prefiltro, /\$\{supabaseUrl\}\/functions\/v1\/enviar-notificacion/);
assert.match(prefiltro, /empresaId:\s*fila\.empresa_id/);
assert.match(prefiltro, /localId:\s*fila\.local_id/);
assert.match(prefiltro, /\.eq\("estado",\s*"pendiente"\)[\s\S]{0,120}\.select\("token"\)/);
assert.doesNotMatch(prefiltro, /flqercbgpgmmfaakrwkc/);

assert.match(shared, /membership\.empresa_id !== empresaId/);
assert.match(shared, /membership\.todos_locales === true/);
assert.match(shared, /if \(!s \|\| !s\.user_id \|\| !activeProfiles\.has\(s\.user_id\)\) return false/);

assert.match(rateMigration, /begin;[\s\S]*set local lock_timeout='5s';[\s\S]*set local statement_timeout='30s';/i);
assert.match(rateMigration, /P2_SEC_PREFILTRO_RATE_LIMIT_PREFLIGHT_FALLO/);
assert.match(rateMigration, /create or replace function public\.registrar_intento_prefiltro\(p_clave text\)/i);
assert.match(rateMigration, /security invoker/i);
assert.match(rateMigration, /set search_path=''/i);
assert.equal(rateMigration.includes("p_clave !~ '^[0-9a-f]{64}$'"), true);
assert.match(rateMigration, /insert into public\.prefiltro_limites[\s\S]*on conflict \(clave\) do update/i);
assert.match(rateMigration, /least\(public\.prefiltro_limites\.intentos \+ 1, 2147483647\)/);
assert.match(rateMigration, /revoke all on function public\.registrar_intento_prefiltro\(text\) from public,anon,authenticated,service_role;/i);
assert.match(rateMigration, /grant execute on function public\.registrar_intento_prefiltro\(text\) to service_role;/i);
assert.doesNotMatch(rateMigration, /grant execute[\s\S]{0,160}(?:anon|authenticated)/i);

assert.match(f01Migration, /begin;[\s\S]*set local lock_timeout='5s';[\s\S]*set local statement_timeout='30s';/i);
assert.match(f01Migration, /P2_SEC_F01_PREFLIGHT_FALLO/);
assert.match(f01Migration, /to_regprocedure\('public\.pm05_scope_almacen_kv\(\)'\)/i);
assert.match(f01Migration, /t\.tgname='pm05_scope_almacen_kv_trg'/i);
assert.match(f01Migration, /revoke execute on function public\.pm05_scope_almacen_kv\(\) from public, anon;/i);
assert.match(f01Migration, /has_function_privilege\('public',v_oid,'EXECUTE'\)/i);
assert.match(f01Migration, /has_function_privilege\('anon',v_oid,'EXECUTE'\)/i);
assert.match(f01Migration, /has_function_privilege\('authenticated',v_oid,'EXECUTE'\)/i);
assert.match(f01Migration, /has_function_privilege\('service_role',v_oid,'EXECUTE'\)/i);
assert.doesNotMatch(f01Migration, /grant execute/i);
assert.doesNotMatch(f01Migration, /(?:insert\s+into|update\s+public\.|delete\s+from)\s+/i);


assert.match(finalizeAccountMigration, /begin;[\s\S]*set local lock_timeout='5s';[\s\S]*set local statement_timeout='30s';/i);
assert.match(finalizeAccountMigration, /P2_SEC_PM11_FINALIZE_PREFLIGHT_FALLO/);
assert.match(finalizeAccountMigration, /create or replace function public\.pm11_finalizar_creacion_cuenta_empleado\(p_actor_user_id uuid, p_user_id uuid, p_empresa_id text, p_local_id text, p_empleado_id text, p_nombre text, p_rol text\)/i);
assert.match(finalizeAccountMigration, /security definer/i);
assert.match(finalizeAccountMigration, /set search_path to 'public', 'auth', 'private', 'pg_temp'/i);
assert.match(finalizeAccountMigration, /private\.pm11_local_activo\(p_empresa_id, p_local_id\)/);
assert.match(finalizeAccountMigration, /from public\.empleados e[\s\S]{0,120}where e\.id = p_empleado_id[\s\S]{0,80}for update/i);
assert.match(finalizeAccountMigration, /from public\.membresias_usuario m[\s\S]{0,300}m\.rol = 'Propietario'/i);
assert.match(finalizeAccountMigration, /insert into public\.membresias_usuario/i);
assert.match(finalizeAccountMigration, /insert into public\.perfiles/i);
assert.match(finalizeAccountMigration, /insert into public\.auditoria_registro/i);
assert.match(finalizeAccountMigration, /revoke all on function public\.pm11_finalizar_creacion_cuenta_empleado\(uuid,uuid,text,text,text,text,text\)[\s\S]{0,100}from public, anon, authenticated, service_role;/i);
assert.match(finalizeAccountMigration, /grant execute on function public\.pm11_finalizar_creacion_cuenta_empleado\(uuid,uuid,text,text,text,text,text\)[\s\S]{0,80}to service_role;/i);
assert.match(finalizeAccountMigration, /354cd3754c4e09f56d0645a7599baf88/);
assert.doesNotMatch(finalizeAccountMigration, /grant execute[\s\S]{0,180}(?:anon|authenticated)/i);

assert.match(prepareAccountMigration, /create or replace function public\.pm11_preparar_cuenta_empleado\(\s*p_actor_user_id uuid,\s*p_empleado_id text\s*\)/i);
assert.match(prepareAccountMigration, /security definer/i);
assert.match(prepareAccountMigration, /private\.pm11_local_activo\(v_empleado\.empresa_id,v_empleado\.local_id\)/);
assert.match(prepareAccountMigration, /from public\.membresias_usuario m/);
assert.match(prepareAccountMigration, /from auth\.users u/);
assert.match(prepareAccountMigration, /grant execute on function public\.pm11_preparar_cuenta_empleado\(uuid,text\) to service_role/i);
assert.doesNotMatch(prepareAccountMigration, /grant execute[\s\S]{0,180}(?:anon|authenticated)/i);

console.log('P2_EDGE_SECURITY_CONTRACT_OK=1');

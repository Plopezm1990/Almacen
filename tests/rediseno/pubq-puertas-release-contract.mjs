// PUBQ: las tres puertas que solo corren en las PR a `release` (f4-b02-b03, p2-p06 y
// P2-SEC) se quedaron atrás con el trabajo de la rama y pararon la PR main → release.
//
//   A. scripts/f4/b02-b03-materialize.mjs
//      - buscaba el título «Cobro» a 12,5 px; AP-5B (AP-88) lo dejó en 12 px;
//      - cortaba la cabecera del fuente recuperado por un número de línea fijo (15).
//        AP-5E añadió a esa cabecera la carga diferida de las librerías de documentos,
//        y el corte metía esas líneas otra vez en fuente.js (variable declarada dos
//        veces: el programa no arrancaría). Tiene que cortar por la frontera
//        `var C2 = {`, como source-recovery/recuperar_candidato.py.
//      Se ejecuta sobre una copia en una carpeta temporal: fuente.js no puede cambiar
//      y tiene que seguir siendo JavaScript válido.
//
//   B. .github/scripts/p2-p06/stack.mjs
//      Q18 puso delante la regla de la ficha propia (sin permiso de Personal solo llega
//      la ficha del propio empleado). El contrato sigue fijando lo de antes y, además,
//      la regla nueva.
//
//   C. .github/workflows/p2-edge-security-candidate.yml
//      La PR a release cambia las tres funciones de cuentas y avisos solo para añadir
//      el cargo «Cocina». La puerta tiene que reconocer ese perímetro, y solo ese:
//      quitando «Cocina», los archivos tienen que quedar iguales que en la base.
//      Se prueba en un repositorio git temporal, con el paso real de la puerta.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';

const raiz = process.cwd();
const fallos = [];
function caso(nombre, fn) {
  try { fn(); console.log('ok   ' + nombre); }
  catch (e) { fallos.push(nombre); console.log('FAIL ' + nombre + '\n     ' + String(e.message).split('\n').slice(0, 4).join('\n     ')); }
}
function tmp(prefijo) { return fs.mkdtempSync(path.join(os.tmpdir(), prefijo)); }

// ── A ────────────────────────────────────────────────────────────────────────
caso('A: materializar F4 B02/B03 deja fuente.js igual y válido', () => {
  const dir = tmp('pubq-f4-');
  for (const rel of ['fuente.js', 'source-recovery/fuente-recuperado.js', 'scripts/f4/b02-b03-materialize.mjs']) {
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    fs.copyFileSync(path.join(raiz, rel), path.join(dir, rel));
  }
  const r = spawnSync(process.execPath, ['scripts/f4/b02-b03-materialize.mjs'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, 'el script falla: ' + (r.stderr || '').split('\n').find((l) => /Error/.test(l)));
  const antes = fs.readFileSync(path.join(raiz, 'fuente.js'), 'utf8');
  const despues = fs.readFileSync(path.join(dir, 'fuente.js'), 'utf8');
  const check = spawnSync(process.execPath, ['--check', path.join(dir, 'fuente.js')], { encoding: 'utf8' });
  assert.equal(check.status, 0, 'fuente.js queda roto: ' + (check.stderr || '').split('\n').find((l) => /Error/.test(l)));
  assert.equal(despues, antes, 'el script cambia fuente.js');
  const recAntes = fs.readFileSync(path.join(raiz, 'source-recovery/fuente-recuperado.js'), 'utf8');
  assert.equal(fs.readFileSync(path.join(dir, 'source-recovery/fuente-recuperado.js'), 'utf8'), recAntes, 'el script cambia el fuente recuperado');
  fs.rmSync(dir, { recursive: true, force: true });
});

caso('A: el script corta por la frontera var C2 y busca el «Cobro» de AP-5B', () => {
  const s = fs.readFileSync(path.join(raiz, 'scripts/f4/b02-b03-materialize.mjs'), 'utf8');
  assert.doesNotMatch(s, /lines\.slice\(15\)/, 'sigue cortando por la línea 15');
  assert.match(s, /'className: "text-\[12px\] font-semibold" \}, "Cobro"\)'/, 'no busca el «Cobro» a 12 px');
  assert.match(s, /F4_B02_B03_RECOVERED_BOUNDARY_AMBIGUOUS/, 'no exige una sola frontera en el fuente recuperado');
});

// ── B ────────────────────────────────────────────────────────────────────────
caso('B: el contrato p2-p06 stack pasa con el código de Q18', () => {
  const r = spawnSync(process.execPath, ['.github/scripts/p2-p06/stack.mjs'], { cwd: raiz, encoding: 'utf8' });
  assert.equal(r.status, 0, (r.stderr || '').split('\n').find((l) => /AssertionError/.test(l)));
  assert.match(r.stdout, /P2_P06_STACK_OK=1/);
});

caso('B: el contrato fija la ficha propia de Q18 y la lista con permiso', () => {
  const s = fs.readFileSync(path.join(raiz, '.github/scripts/p2-p06/stack.mjs'), 'utf8');
  assert.match(s, /PM13_PERSONAL_CONSULTAR/, 'no fija el permiso de Personal');
  assert.match(s, /fichaPropiaQ18/, 'no fija la ficha propia de Q18');
  assert.match(s, /contexto\\\.empleadosFichaje/, 'ya no fija la lista con permiso');
});

// ── C ────────────────────────────────────────────────────────────────────────
const WF = '.github/workflows/p2-edge-security-candidate.yml';
const FUNCIONES = [
  'supabase/functions/crear-cuenta-empleado/index.ts',
  'supabase/functions/enviar-notificacion/index.ts',
  'supabase/functions/qa-crear-empleado/index.ts',
];
function pasoFrontera() {
  const wf = fs.readFileSync(path.join(raiz, WF), 'utf8');
  const ini = wf.indexOf('- name: Frontera exacta del candidato');
  assert.ok(ini >= 0, 'no está el paso de la frontera');
  const run = wf.indexOf('run: |', ini);
  const fin = wf.indexOf('\n      - name:', run);
  return wf.slice(run + 'run: |'.length, fin).split('\n').map((l) => l.replace(/^ {10}/, '')).join('\n');
}
function sinCocina(texto) {
  // Independiente de la puerta: quita la línea «"Cocina",» de los conjuntos de cargos
  // y «, "Cocina"» del final de las listas de destinatarios.
  return texto.split('\n').filter((l) => !/^\s*"Cocina",\s*$/.test(l)).join('\n').replace(/, "Cocina"\]/g, ']');
}
function repo(cambiar) {
  const dir = tmp('pubq-sec-');
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'user.email', 'prueba@example.invalid');
  git('config', 'user.name', 'prueba');
  const escribir = (rel, txt) => { fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), txt); };
  for (const f of FUNCIONES) escribir(f, sinCocina(fs.readFileSync(path.join(raiz, f), 'utf8')));
  escribir(WF, 'base\n');
  escribir('supabase/functions/_shared/tenant-scope.js', '// base\n');
  git('add', '-A'); git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  for (const f of FUNCIONES) escribir(f, fs.readFileSync(path.join(raiz, f), 'utf8'));
  escribir(WF, fs.readFileSync(path.join(raiz, WF), 'utf8'));
  cambiar(escribir, dir);
  git('add', '-A'); git('commit', '-qm', 'candidato');
  const head = git('rev-parse', 'HEAD');
  const script = pasoFrontera()
    .replaceAll("'${{ github.event.pull_request.head.sha }}'", `'${head}'`)
    .replaceAll("'${{ github.event.pull_request.base.sha }}'", `'${base}'`);
  assert.doesNotMatch(script, /\$\{\{/, 'quedan expresiones de GitHub sin sustituir');
  const r = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_NAME: 'pull_request' } });
  fs.rmSync(dir, { recursive: true, force: true });
  return r;
}

caso('C: la puerta reconoce el perímetro «Cocina» de las tres funciones', () => {
  const r = repo(() => {});
  assert.equal(r.status, 0, 'la puerta para: ' + (r.stderr || '').trim().split('\n').slice(0, 3).join(' | '));
  assert.match(r.stdout, /P2_EDGE_SECURITY_SCOPE=COCINA_ROLE/);
  assert.match(r.stdout, /P2_EDGE_SECURITY_SCOPE=PASS/);
});

caso('C: con otro cambio en una de las funciones, la puerta para', () => {
  const r = repo((escribir, dir) => {
    const f = path.join(dir, FUNCIONES[0]);
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/\n\]\);/, '\n  "Administrador",\n]);'));
  });
  assert.notEqual(r.status, 0, 'la puerta deja pasar un cargo que no es «Cocina»');
});

caso('C: con otro archivo del perímetro, la puerta para', () => {
  const r = repo((escribir) => escribir('supabase/functions/_shared/tenant-scope.js', '// cambiado\n'));
  assert.notEqual(r.status, 0, 'la puerta deja pasar un cambio en tenant-scope.js');
  assert.match(r.stderr, /Perímetro P2-SEC no reconocido/);
});

// ── D ────────────────────────────────────────────────────────────────────────
// La puerta de release (puerta-ci-release.yml) ejecuta cada prueba en el entorno que dice
// el manifiesto. En la tanda «node» no está instalado PGlite, así que una prueba que lo
// carga y está marcada «node» falla nada más empezar (Q18, Q19, Q22 y Q29 lo hicieron).
caso('D: toda prueba que carga PGlite está marcada como entorno pglite', () => {
  const m = JSON.parse(fs.readFileSync(path.join(raiz, 'tests/ci/manifiesto_clasificacion.json'), 'utf8'));
  const entradas = Array.isArray(m) ? m : (m.entries || m.tests || m.files || Object.values(m).find(Array.isArray));
  assert.ok(Array.isArray(entradas) && entradas.length > 100, 'no se pudo leer el manifiesto');
  const mal = entradas.filter((e) => fs.existsSync(path.join(raiz, e.path))
    && /@electric-sql\/pglite/.test(fs.readFileSync(path.join(raiz, e.path), 'utf8'))
    && e.environment !== 'pglite').map((e) => e.path);
  assert.deepEqual(mal, [], 'marcadas fuera de pglite: ' + mal.join(', '));
});

if (fallos.length) { console.log(`PUBQ_PUERTAS_RELEASE=FAIL (${fallos.length})`); process.exit(1); }
console.log('PUBQ_PUERTAS_RELEASE=PASS');

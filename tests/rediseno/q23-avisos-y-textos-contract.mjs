/**
 * Q23: avisos y textos que salieron en la prueba de las fases 1 a 5 en QA-A2.
 *
 *   node tests/rediseno/q23-avisos-y-textos-contract.mjs
 *
 * 1. Cuenta con cargo pero sin ficha de empleado: el programa salía vacío sin decir por qué.
 * 2. El ensayo de cierre enseña «La sesion tiene conteo…» sin tilde (texto del servidor).
 * 3. El aviso de carga decía «revisa el acceso» sin decir qué falta.
 * 4. La cabecera «instalación inicial» salía en cualquier bloqueo de la primera carga (sin red, por ejemplo).
 *
 * Ejecuta las piezas reales de fuente.js y del espejo, y mira dónde se usan.
 */
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
function extraerFuncion(texto, nombre) {
  const ini = texto.indexOf(`function ${nombre}(`);
  if (ini < 0) return null;
  let i = texto.indexOf(') {', ini) + 2, prof = 0;
  for (; i < texto.length; i++) {
    if (texto[i] === '{') prof++;
    else if (texto[i] === '}') { prof--; if (prof === 0) return texto.slice(ini, i + 1); }
  }
  return null;
}
function cargar(texto, nombre) {
  const f = extraerFuncion(texto, nombre);
  if (!f) return null;
  const ctx = {};
  vm.runInNewContext(`${f}; this.fn = ${nombre};`, ctx);
  return ctx.fn;
}

const AVISO = 'Tu cuenta no est\u00e1 unida a una ficha de empleado. Por eso no ves los datos del local. P\u00eddele al propietario que la una en Personal.';

for (const fichero of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const texto = await readFile(path.join(raiz, fichero), 'utf8');

  // 1. Cuenta sin ficha de empleado.
  const aviso = cargar(texto, 'avisoCuentaSinFichaQ23');
  check(`${fichero}: existe avisoCuentaSinFichaQ23`, !!aviso);
  if (aviso) {
    check(`${fichero}: cargo sin ficha → aviso`, aviso({ rol: 'Cajero/a', empleado_id: null }) === AVISO, String(aviso({ rol: 'Cajero/a', empleado_id: null })));
    check(`${fichero}: cargo con ficha → sin aviso`, aviso({ rol: 'Cajero/a', empleado_id: 'e1' }) === null);
    check(`${fichero}: Propietario → sin aviso`, aviso({ rol: 'Propietario', empleado_id: null }) === null);
    check(`${fichero}: sin perfil o sin cargo → sin aviso`, aviso(null) === null && aviso({ rol: '', empleado_id: null }) === null);
  }
  check(`${fichero}: el aviso se enseña arriba, como estado, con el perfil de la cuenta`,
    /avisoCuentaSinFichaQ23\(miPerfil\)/.test(texto) && /"data-q23-sin-ficha": "1"/.test(texto) && /role: "status"[^}]*"data-q23-sin-ficha"|"data-q23-sin-ficha": "1"[^}]*role: "status"/.test(texto));
  check(`${fichero}: el aviso se puede cerrar`, /setAvisoSinFichaCerradoQ23\(true\)/.test(texto));

  // 2. Tildes en el texto del servidor.
  const tildes = cargar(texto, 'tildesTextoServidorQ23');
  check(`${fichero}: existe tildesTextoServidorQ23`, !!tildes);
  if (tildes) {
    check(`${fichero}: «sesion» → «sesión»`,
      tildes('La sesion tiene conteo, efectivo conciliado y cadena documental sin bloqueos; el ensayo no cierra la sesion.')
        === 'La sesi\u00f3n tiene conteo, efectivo conciliado y cadena documental sin bloqueos; el ensayo no cierra la sesi\u00f3n.');
    check(`${fichero}: no toca lo que ya tiene tilde ni otras palabras («sesiones», «Sesión»)`,
      tildes('Sesi\u00f3n y sesiones.') === 'Sesi\u00f3n y sesiones.' && tildes('Sesion') === 'Sesi\u00f3n');
    check(`${fichero}: texto vacío o nulo → vacío`, tildes('') === '' && tildes(null) === '');
  }
  check(`${fichero}: el ensayo de cierre enseña la explicación con tildes`,
    /tildesTextoServidorQ23\(informe\.explicacion\)/.test(texto));

  // 3. Aviso de carga.
  check(`${fichero}: ya no dice «revisa el acceso»`, !/revisa el acceso/.test(texto));
  check(`${fichero}: dice qué falta cuando el navegador no deja leer lo guardado`,
    /este navegador no ha dejado leer lo guardado en el equipo \(revisa que no est\\xE9 en modo privado y recarga\)/.test(texto));
}

// 4. Cabecera de la primera carga.
const bootstrap = await readFile(path.join(raiz, 'owner-bootstrap-post-reset.js'), 'utf8');
const marco = extraerFuncion(bootstrap, 'crearMarco') || '';
check('bootstrap: crearMarco recibe la etiqueta de arriba', /function crearMarco\(titulo, descripcion, etiqueta\)/.test(bootstrap));
check('bootstrap: por defecto la etiqueta es «L&A Suite», sin «instalación inicial»', /etiqueta \|\| "L&amp;A Suite"/.test(marco) && !/instalaci\u00f3n inicial/.test(marco));
const necesita = extraerFuncion(bootstrap, 'mostrarNecesitaSetup') || '';
check('bootstrap: solo la pantalla de crear la primera empresa dice «instalación inicial»', /"L&amp;A Suite · instalaci\u00f3n inicial"/.test(necesita));
const bloqueo = extraerFuncion(bootstrap, 'mostrarBloqueo') || '';
check('bootstrap: los bloqueos (sin red, estado no válido) no dicen «instalación inicial»', bloqueo.length > 0 && !/instalaci\u00f3n inicial/.test(bloqueo));

console.log(fallos ? `\n${fallos} fallos` : '\nTodo bien');
process.exit(fallos ? 1 : 0);

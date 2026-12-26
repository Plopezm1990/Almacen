import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

// Contrato estático de pantalla de la capa de configuración, PIEZA 6 (sub-piezas 6a, 6b, 6c y 6f):
//  - la pestaña «Configuración» (día y cajas, modalidades, equipos, fiscalidad y permisos) y su cableado en el menú;
//  - los tres roles retirados fuera de la lista de alta de empleados;
//  - el botón «Reabrir cierre provisional» según el permiso real (D14).
// Lee `source-recovery/fuente-recuperado.js` y `fuente.js` (deben llevar exactamente lo mismo; la paridad completa de la
// lógica la exige además `python3 source-recovery/recuperar_candidato.py --check`). CFG6_FUENTE_RECUPERADA y
// CFG6_FUENTE_BUNDLE permiten probar variantes rotas en las comprobaciones de mutantes. La conducta (qué se envía, qué se
// muestra) la prueba tests/cfg/cfg6-ui-runtime.mjs.
const root = new URL("../../", import.meta.url);
const read = (p) => readFile(new URL(p, root), "utf8");
const lf = (t) => t.replace(/\r/g, "");

const recuperado = lf(process.env.CFG6_FUENTE_RECUPERADA ? await readFile(process.env.CFG6_FUENTE_RECUPERADA, "utf8") : await read("source-recovery/fuente-recuperado.js"));
const bundle = lf(process.env.CFG6_FUENTE_BUNDLE ? await readFile(process.env.CFG6_FUENTE_BUNDLE, "utf8") : await read("fuente.js"));
const unescape = (t) => t.replace(/\\x([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

const MARCA_INI = "// ==== CONFIGURACION_LOCAL (pieza 6) ====";
const MARCA_FIN = "// ==== FIN CONFIGURACION_LOCAL ====";
function region(texto, nombre) {
  assert.equal(texto.split(MARCA_INI).length, 2, `${nombre}: una única marca de inicio del componente`);
  assert.equal(texto.split(MARCA_FIN).length, 2, `${nombre}: una única marca de fin del componente`);
  const i = texto.indexOf(MARCA_INI);
  const j = texto.indexOf(MARCA_FIN);
  assert.ok(j > i, `${nombre}: la marca de fin va después de la de inicio`);
  return texto.slice(i, j + MARCA_FIN.length);
}
const compRec = region(recuperado, "fuente recuperado");
const compBun = region(bundle, "bundle");
assert.equal(compRec, compBun, "el componente es idéntico en el bundle y en el fuente recuperado");
const comp = compRec;
const compCfg6 = comp.slice(0, comp.indexOf("function ConfigCargos(")) + comp.slice(comp.indexOf("function ConfiguracionLocal("));
assert.ok(comp.includes("Si el cierre provisional tiene diferencia, indica un motivo. Si supera el umbral configurado, el Propietario debe aprobarla antes de finalizar el cierre."),
  "Día y cajas explica el cierre con diferencia ya implementado");
assert.doesNotMatch(comp, /De momento la pantalla de cierre no pide aún el motivo ni la aprobación/,
  "Día y cajas no conserva el aviso desactualizado");

// 1. Cableado en los dos archivos (menú, grupo, montaje, roles, reabrir).
for (const [nombre, t] of [["fuente recuperado", recuperado], ["bundle", bundle]]) {
  const cuenta = (s) => t.split(s).length - 1;
  assert.equal(cuenta('{ id: "configuracion", label: "Configuraci\\xF3n", icon: Cog },'), 1, nombre + ": entrada de menú «Configuración»");
  assert.equal(cuenta('pick(["auditoria", "respaldos", "notificaciones", "locales", "configuracion", "errores_sistema"])'), 1, nombre + ": en el grupo Sistema");
  // El 18/11/2026 entró una propiedad más, `cargarMapaSala`, para la gestión de sala de
  // org-33. Lo que este contrato defiende no es la lista entera: es que la pestaña se monte
  // con el perfil de Propietario y con el worker fiscal de QA. Eso se sigue exigiendo; que
  // la lista pueda crecer, no.
  assert.equal(cuenta('tab === "configuracion" && /* @__PURE__ */ import_react4.default.createElement(ConfiguracionLocal, { empresa: empresaDelLocalActivo, localId: localActivoId, localNombre: locales.find((l22) => l22.id === localActivoId)?.nombre || "", esPropietario: esPropietarioPM29, empleados, procesarColaFiscalQaC07D'), 1, nombre + ": montaje de la pestaña, con el perfil Propietario y el worker QA");
  assert.equal(cuenta('tab === "configuracion"'), 1, nombre + ": una única pestaña «configuracion»");
  assert.equal(cuenta("function ConfiguracionLocal("), 1, nombre + ": una única pantalla");
  assert.ok(t.indexOf("function ConfiguracionLocal(") < t.indexOf("function PoliticasDescuentos("), nombre + ": el componente va junto a la pantalla modelo");
  for (const ayuda of ["ITEMS_EMPLEADO", "ROLES_EMPLEADO"]) assert.ok(cuenta(`var ${ayuda}`) >= 1);
  // Pestaña fuera del «modo empleado»: ningún rol de empleado la lista.
  const mapaRoles = t.slice(t.indexOf("var ROLES_EMPLEADO = {"), t.indexOf("var NOMBRES_ROLES = "));
  assert.ok(!mapaRoles.includes("configuracion"), nombre + ": ningún rol de empleado ve la pestaña");
  const inicioItems = t.indexOf("var ITEMS_EMPLEADO =");
  assert.ok(inicioItems >= 0 && !t.slice(inicioItems, t.indexOf("\n", inicioItems)).includes("configuracion"), nombre + ": la lista base de empleados tampoco la incluye");
  // Roles retirados.
  assert.equal(cuenta('var ROLES_RETIRADOS = ["B\\xE1sico", "Est\\xE1ndar", "Churrero/a"];'), 1, nombre + ": los tres roles retirados");
  assert.equal(cuenta("var NOMBRES_ROLES_ALTA = NOMBRES_ROLES.filter((r2) => !ROLES_RETIRADOS.includes(r2));"), 1, nombre + ": lista de alta sin los retirados");
  assert.equal(cuenta("NOMBRES_ROLES_ALTA.concat(ROLES_RETIRADOS.includes(form.rol) ? [form.rol] : []).map((r2) =>"), 1, nombre + ": el alta de empleados usa la lista sin retirados (y conserva el rol actual de quien ya lo tiene)");
  assert.equal(cuenta("NOMBRES_ROLES.map("), 0, nombre + ": ninguna lista de selección usa ya todos los roles");
  assert.ok(cuenta("var ROLES_EMPLEADO = {") === 1 && mapaRoles.includes('"Churrero/a"'), nombre + ": el mapa de pestañas de quien ya tiene un rol retirado no se toca");
  // Reabrir cierre (D14).
  assert.equal(cuenta('resolverMermaComandaA10, rolPerfil = "", pedidoDestino'), 1, nombre + ": la pantalla de cierre recibe el perfil");
  assert.equal(cuenta('resolverMermaComandaA10, rolPerfil: miPerfil?.rol || "", pedidoDestino: pedidoDestinoCocina'), 1, nombre + ": y se le pasa el rol del perfil");
  assert.equal(cuenta('const [puedeReabrirCierre, setPuedeReabrirCierre] = (0, import_react4.useState)(null);'), 1);
  assert.equal(cuenta('puedeReabrirCierre === false ? null : h3('), 2, nombre + ": el motivo y el botón de reabrir solo se ocultan cuando se SABE que no hay permiso");
  assert.equal(cuenta('puedeReabrirCierre === false ? h3("div", { className: "text-[11.5px]", style: { color: C2.inkSoft } }, "Solo el Propietario (o quien él autorice en Configuración) puede reabrir un cierre provisional.") : null,'), 1);
  assert.equal(cuenta('includes("abc_caja_no_autorizado")) return { ok: false, error: "Solo el Propietario (o quien él autorice en Configuración) puede reabrir un cierre provisional."'), 1, nombre + ": el rechazo del servidor al reabrir se explica");
  assert.equal(cuenta('find((c3) => c3.capacidad === "ABC_CIERRE_REABRIR")'), 1, nombre + ": mira el permiso real de la capacidad nueva");
  assert.equal(cuenta('const celda = fila ? (fila.roles || []).find((r2) => r2.rol === rolPerfil) : null;\n        if (activo) setPuedeReabrirCierre(celda ? celda.efectivo === true : false);'), 1, nombre + ": un rol que no está en la matriz no puede reabrir");
  assert.ok(cuenta("} catch (e2) {\n        if (activo) setPuedeReabrirCierre(null);") === 1, nombre + ": si no se puede consultar, se muestra y decide el servidor");
}

// 2. El componente solo habla con el servidor por las funciones previstas, con sus nombres y parámetros exactos.
// La pantalla de permisos también consulta y configura la matriz de pantallas de PM13 P05.
const migraciones = (await readdir(new URL("supabase/migrations/", root))).filter((n) => (/^2026100219|^2026100221|^2026100222|^2026100223|^2026100224/.test(n) && n.includes("_abc_config_pieza")) || n === "20261020140000_pm13_p05_roles_fijos_pantallas.sql" || n === "20261027200000_abc_f8_c04_terminal_caja_propietario.sql").sort();
assert.equal(migraciones.length, 7, "las migraciones de las piezas 1 a 5, PM13 P05 y F8 C04");
const textoMig = {};
for (const m of migraciones) textoMig[m] = lf(await read("supabase/migrations/" + m));
const fixFk = lf(await read("supabase/migrations/20261028193000_abc_f8_c04_defer_terminal_fk.sql"));
assert.match(fixFk, /drop constraint if exists abc_operacion_terminal_fk/, "la corrección reemplaza la FK anterior");
assert.match(fixFk, /foreign key \(empresa_id,local_id,terminal_id\)[\s\S]*?references public\.terminales_tpv\(empresa_id,local_id,id\)[\s\S]*?on delete restrict[\s\S]*?deferrable initially deferred/, "la FK mantiene la integridad y permite el alta atómica");
const firmas = new Map();
for (const m of migraciones) {
  for (const x of textoMig[m].matchAll(/create (?:or replace )?function public\.([a-z_0-9]+)\(([\s\S]*?)\)\s*returns/g)) {
    const params = x[2].split(",").map((p) => p.trim()).filter(Boolean).map((p) => ({ nombre: p.split(/\s+/)[0], defecto: /\sdefault\s/i.test(p) }));
    firmas.set(x[1], params);
  }
}
const llamadas = [...compCfg6.matchAll(/configRpc\("([a-z_0-9]+)",\s*\{([^}]*)\}/g)].map((m) => ({ nombre: m[1], claves: [...m[2].matchAll(/\b(p_[a-z_0-9]+):/g)].map((k) => k[1]) }));
assert.ok(llamadas.length >= 11, "se localizan las llamadas al servidor");
const esperadas = ["abc_obtener_ajustes", "abc_configurar_ajuste", "abc_configurar_dia_operativo", "abc_obtener_modalidades_local", "abc_configurar_modalidad_local",
  "abc_listar_equipos_local", "abc_configurar_equipo_local", "abc_obtener_capacidades_rol", "abc_configurar_capacidad_rol", "abc_listar_roles_retirados",
  "abc_obtener_pantallas_rol", "abc_configurar_pantalla_rol", "abc_listar_terminales_cajas_local", "abc_configurar_terminal_tpv", "abc_configurar_caja_fisica"];
assert.deepEqual([...new Set(llamadas.map((l) => l.nombre))].sort(), esperadas.slice().sort(), "la pantalla usa exactamente estas 15 funciones (y nada más)");
for (const l of llamadas) {
  const firma = firmas.get(l.nombre);
  assert.ok(firma, "existe la función " + l.nombre + " en las migraciones");
  const nombres = firma.map((p) => p.nombre);
  for (const k of l.claves) assert.ok(nombres.includes(k), `${l.nombre}: el parámetro ${k} existe en la función`);
  for (const p of firma.filter((q) => !q.defecto)) assert.ok(l.claves.includes(p.nombre), `${l.nombre}: falta el parámetro obligatorio ${p.nombre}`);
  if (l.nombre.startsWith("abc_configurar_")) {
    assert.ok(l.claves.includes("p_motivo") && l.claves.includes("p_operation_id"), `${l.nombre}: todo cambio lleva motivo y operation_id`);
  }
}
assert.equal(llamadas.filter((l) => l.nombre.startsWith("abc_configurar_")).length, 9, "nueve llamadas que cambian algo, incluyendo terminales y cajas físicas");
assert.ok(!/\.supabase|supabase\.rpc\(/.test(comp.replace(/const \{ data, error \} = await supabase\.rpc\(nombre, parametros\);/g, "")), "el componente solo llama al servidor a través de configRpc (o verifactuProdRpc, su copia para la consola)");
const tablas = [...comp.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]);
// 20/11/2026. Esta comprobación estuvo en rojo a propósito durante dos días y
// ya no lo está. Queda escrito por qué, porque la lista de abajo no se puede
// volver a tocar sin repetir el mismo trabajo.
//
// El 18/11 la gestión de sala de org-33 añadió tres lecturas directas más:
// `catalogo_tpv_tarifas_horario`, `catalogo_tpv_productos` y
// `catalogo_tpv_tarifa_precios`. Las dos de tarifas no las creaba ninguna
// migración de este repositorio y sin embargo existían en QA: preguntadas al
// servidor respondían «permission denied for table», no «Could not find the
// table». Estaban hechas a mano. Se dejó esto rojo porque la pantalla leía
// tablas que el despliegue no sabía crear, y era el único sitio donde alguien
// se iba a enterar.
//
// El 20/11 se volcaron sus definiciones desde los catálogos del sistema de QA y
// se escribió 20261120120000_rediseno_org33_tarifas_horario.sql con el texto del
// volcado, probada contra un Postgres de verdad en
// tests/rediseno/org33-tarifas-pglite-contract.mjs. Las tres tablas tienen
// ahora política de solo lectura por local (`private.la_tiene_local`) y permiso
// de `select` para authenticated, igual que el resto de `catalogo_tpv_*`: leer
// el catálogo directamente es el diseño, no un atajo. Escribir sigue siendo
// cosa de las RPC.
//
// Lo que esta comprobación sigue sujetando es que no aparezca una CUARTA
// lectura directa sin que nadie lo decida. Si hay que añadir una, se añade aquí
// con el motivo escrito y con su migración ya en el repositorio.
assert.deepEqual(
  tablas,
  ["terminales_tpv", "catalogo_tpv_tarifas_horario", "catalogo_tpv_productos", "catalogo_tpv_tarifa_precios"],
  "las únicas lecturas directas son los terminales del local y los tres catálogos del TPV, todos con migración en el repositorio y política de solo lectura por local",
);
// El trinquete de verdad está en tests/rediseno/lo-que-el-cliente-llama-existe-en-migraciones-contract.mjs,
// que cruza TODAS las tablas y RPC del cliente con las migraciones. Aquí sólo se
// fija esta pantalla.
assert.ok(!/\.(insert|update|delete|upsert)\(/.test(comp), "el componente no escribe en ninguna tabla");
assert.ok(!/Borrar|Eliminar/.test(compCfg6), "no hay botones de borrar en la configuración de equipos: se desactivan");
assert.match(comp, /\.select\("id,nombre"\)\.eq\("empresa_id", empresaId\)\.eq\("local_id", localId\)\.eq\("activo", true\)/, "solo terminales activos de este local");
assert.match(comp, /function configOperacion\(clave\) \{\s+return "f6\.cfg\." \+ clave \+ "\." \+ configUuid\(\);\s+\}/, "operation_id con prefijo f6.cfg y un UUID nuevo");

// 3. Todos los errores que pueden dar esas funciones tienen su mensaje en español (y no sobran mensajes).
function cuerpoFuncion(nombre) {
  let ultimo = null;
  for (const m of migraciones) {
    const t = textoMig[m];
    const i = t.search(new RegExp(`create (?:or replace )?function public\\.${nombre}\\(`));
    if (i >= 0) ultimo = t.slice(i, t.indexOf("$$;", t.indexOf("as $$", i)));
  }
  assert.ok(ultimo, "cuerpo de " + nombre);
  return ultimo;
}
const erroresDelComp = comp.slice(comp.indexOf("var CONFIG_ERRORES = {"), comp.indexOf("function configUuid()"));
const clavesErrores = [...erroresDelComp.matchAll(/^\s{2}([a-z_0-9]+): "/gm)].map((m) => m[1]);
assert.equal(new Set(clavesErrores).size, clavesErrores.length, "sin mensajes repetidos");
const lanzados = new Set();
for (const f of esperadas) for (const m of cuerpoFuncion(f).matchAll(/raise exception '([a-z_0-9]+)'/g)) lanzados.add(m[1]);
for (const c of ["abc_no_autenticado", "contexto_no_autorizado", "operation_id_conflict", "command_type_requerido"]) lanzados.add(c);
for (const c of lanzados) assert.ok(clavesErrores.includes(c), "falta el mensaje del error " + c);
let todasLasMig = "";
for (const n of await readdir(new URL("supabase/migrations/", root))) if (n.endsWith(".sql")) todasLasMig += lf(await read("supabase/migrations/" + n)) + "\n";
// Este código describe una respuesta remota que el cliente valida antes de
// traducirla; no es una excepción que el servidor lance. El resto del mapa sí
// debe corresponder uno a uno con errores declarados por las RPC/migraciones.
const erroresRespuestaCliente = new Set(["mapa_configuracion_sala_respuesta_invalida"]);
for (const c of clavesErrores) {
  if (erroresRespuestaCliente.has(c)) continue;
  assert.ok(todasLasMig.includes(`'${c}'`), "el mensaje " + c + " corresponde a un error real del servidor");
}
assert.match(erroresDelComp, /abc_config_no_autorizado: "Solo el Propietario puede cambiar esta configuración en este local\."/);
assert.match(comp, /function configMensajeError\(e2\) \{[\s\S]*?Object\.keys\(CONFIG_ERRORES\)\.find\(\(c3\) => texto\.includes\(c3\)\)[\s\S]*?return traducirErrorAP3B\(e2\);/); // 3B (AP-34): lo desconocido pasa por el traductor

// 4. Las listas de la pantalla coinciden con las del servidor.
const catalogo = [...textoMig["20261002240000_abc_config_pieza5_permisos.sql"].matchAll(/\('(ABC_[A-Z_]+)','(?:GENERAL|COMANDA)',(?:true|false),(?:true|false),(?:true|false),(?:true|false),'(?:TODOS|ENCARGADO)'\)/g)].map((m) => m[1]);
assert.equal(catalogo.length, 31);
const enPantalla = [...comp.slice(comp.indexOf("var CONFIG_CAPACIDADES = ["), comp.indexOf("var CONFIG_ERRORES")).matchAll(/\["(ABC_[A-Z_]+)", "([^"]+)"\]/g)];
assert.deepEqual(enPantalla.map((m) => m[1]).sort(), catalogo.slice().sort(), "la pantalla rotula exactamente las 31 capacidades del catálogo");
assert.equal(new Set(enPantalla.map((m) => m[2])).size, 31, "cada permiso tiene una etiqueta distinta");
assert.match(comp, /var CONFIG_ROLES_MATRIZ = \["Encargado", "Cajero\/a", "Camarero\/a"\];/);
assert.match(textoMig["20261002240000_abc_config_pieza5_permisos.sql"], /select coalesce\(p_rol in \('Encargado','Cajero\/a','Camarero\/a'\),false\)/, "son los roles configurables del servidor");
assert.match(textoMig["20261002240000_abc_config_pieza5_permisos.sql"], /select coalesce\(p_rol in \('Churrero\/a','Básico','Estándar'\),false\)/, "y los retirados del servidor");
const modServidor = textoMig["20261002220000_abc_config_pieza3_modalidades.sql"].match(/constraint abc_local_modalidad_valor check \(modalidad in \(([^)]*)\)\)/)[1].match(/'([A-Z]+)'/g).map((x) => x.replace(/'/g, ""));
const modPantalla = [...comp.slice(comp.indexOf("var CONFIG_MODALIDADES"), comp.indexOf("var CONFIG_TIPOS_EQUIPO")).matchAll(/id: "([A-Z]+)"/g)].map((m) => m[1]);
assert.deepEqual(modPantalla, modServidor, "las cinco modalidades, en el orden del servidor");
const tiposServidor = textoMig["20261002230000_abc_config_pieza4_equipos.sql"].match(/constraint abc_local_equipo_tipo check \(tipo in \(([^)]*)\)\)/)[1].match(/'([A-Z_]+)'/g).map((x) => x.replace(/'/g, ""));
const tiposPantalla = [...comp.slice(comp.indexOf("var CONFIG_TIPOS_EQUIPO"), comp.indexOf("var CONFIG_ROLES_MATRIZ")).matchAll(/id: "([A-Z_]+)"/g)].map((m) => m[1]);
assert.deepEqual(tiposPantalla, tiposServidor, "los cinco tipos de equipo, en el orden del servidor");
assert.deepEqual(unescape(recuperado.match(/var ROLES_RETIRADOS = (\[[^\]]*\]);/)[1]).replace(/"/g, "").slice(1, -1).split(", "), ["Básico", "Estándar", "Churrero/a"]);

// 5. Quién ve la pantalla y qué hace antes de hablar con el servidor.
const ficha = comp.slice(comp.indexOf("function ConfiguracionLocal("));
assert.match(ficha, /if \(!esPropietario\) contenido = h\(Card, \{ className: "mb-4" \}, "Solo un usuario con rol Propietario puede ver y cambiar la configuración\."\);\s+else if \(!empresaId \|\| !localId\) contenido = h\(Card, \{ className: "mb-4" \}, "Selecciona un local concreto para configurarlo\."\);\s+else contenido = h\(/,
  "sin perfil Propietario o sin local concreto no se monta ninguna sección (y por tanto no se llama al servidor)");
assert.ok(ficha.indexOf("ConfigDia, {") > ficha.indexOf("else contenido = h("), "las secciones solo se montan en la rama con permiso");
// La octava sección se añadió el 15/11/2026 con la política opcional de
// verificación en dos pasos, y la novena —«Sala y mesas», en segundo lugar— el
// 18/11/2026 con la gestión de sala y las tarifas por horario de org-33. Esta
// lista estuvo desfasada desde ese día: la pantalla tenía nueve secciones y el
// contrato seguía pinchando ocho. Lo que hay dentro de cada una lo fijan sus
// propios contratos (tests/m03/m03-mfa-enforcement-contract.mjs para la de
// verificación; tests/rediseno/org33-tarifas-pglite-contract.mjs para lo que
// la de sala guarda en el servidor); aquí sólo se fija que están, en este
// orden, y dentro de la rama con permiso como las demás.
assert.match(ficha, /const secciones = \[\["dia", "Día y cajas"\], \["sala", "Sala y mesas"\], \["modalidades", "Modalidades"\], \["equipos", "Equipos"\], \["terminales", "Terminales y cajas"\], \["fiscalidad", "Fiscalidad y AEAT"\], \["cargos", "Cargos y permisos"\], \["mfa", "Verificación en dos pasos"\]\];/);
assert.doesNotMatch(ficha, /\["permisos", "Permisos"\]/, "los permisos se editan dentro de cada cargo");
assert.ok(ficha.indexOf('ConfigMfa, {') > ficha.indexOf('else contenido = h('), 'la sección de verificación en dos pasos también se monta solo con permiso');
assert.ok(ficha.indexOf('ConfigSala, {') > ficha.indexOf('else contenido = h('), 'la sección de sala y mesas también se monta solo con permiso');
assert.equal((comp.match(/Escribe el motivo del cambio\./g) || []).length >= 4, true, "cada sección exige el motivo");
assert.match(comp, /B\u00E1sico, Est\u00E1ndar y Churrero\/a ya no se pueden asignar a nadie nuevo y no tienen ning\u00FAn permiso\./, "la pantalla explica la retirada de roles");
assert.doesNotMatch(comp, /Barra[^.\n]*bloquead/i, "Barra ya no está bloqueada: el TPV elige otra modalidad habilitada (pieza 6e)");
assert.doesNotMatch(comp, /siempre en Barra/);
assert.match(comp, /disabled: ocupado, onChange: \(e2\) => setElegidas\(\{ \.\.\.elegidas, \[m2\.modalidad\]: e2\.target\.checked \}\) \}\),/, "todas las casillas, también Barra, se pueden cambiar");
assert.match(comp, /El TPV abre la cuenta en Barra si est\u00E1 habilitada y, si no, en la primera habilitada; si hay varias, el cajero elige\./, "la pantalla explica qué hace el TPV");
assert.match(comp, /\.sort\(\(a3, b3\) => Number\(elegidas\[b3\.modalidad\]\) - Number\(elegidas\[a3\.modalidad\]\)\)/, "con varios cambios se habilita antes de deshabilitar");
assert.match(comp, /const bloqueado = !marcado && info\.puede_dar !== true;/, "lo que supera el techo no se puede dar");
assert.match(comp, /if \(nuevo && info\?\.puede_dar !== true\) return;/);
assert.match(comp, /<option|h\("option", \{ value: "EMPRESA", disabled: !puedeEmpresa \}/, "«Toda la empresa» solo si el servidor lo permite");
assert.match(comp, /const puedeEmpresa = datos\?\.puede_configurar_empresa === true;/);
assert.match(comp, /p_vigente_desde: null,/, "el corte del día se aplica desde mañana (lo decide el servidor)");
assert.match(comp, /p_cutoff_time: corte \+ ":00",/);
assert.match(comp, /p_permitido: c3\.permitido,/, "heredar se envía como nulo");
assert.match(comp, /await cargar\(true\);\s+\}\s+\};\s+const verRetirados/, "tras un fallo se recarga sin borrar el mensaje de error");

// 5b. El panel fiscal es multiempresa, usa solo RPC y continúa siendo un borrador no activable.
//
// 20/11/2026. Esta rodaja iba de `FISCAL_CONFIG_INICIAL` hasta
// `function ConfiguracionLocal(`, y eso dejó de ser el panel fiscal. Entre los
// dos se fueron metiendo piezas nuevas —el 15/11 las de verificación en dos
// pasos, el 18/11 `ConfigSala` con las mesas, las zonas y las tarifas de
// org-33—, así que la lista de RPC «del panel fiscal» acabó recogiendo
// `abc_crear_mesa`, `abc_guardar_tarifa_horario` y compañía. La tentación es
// añadirlas a la lista autorizada; sería tapar exactamente lo que esta
// comprobación vigila, que es que el panel fiscal no llame a nada más.
//
// Es el mismo error que cortar `ConfiguracionLocal` por el primer
// `\nfunction `: una rodaja que crece sola convierte una comprobación en un
// adorno. Ahora termina donde de verdad termina el panel, en la primera pieza
// de la sección de verificación en dos pasos, y si mañana alguien mete algo
// entre medias la rodaja se queda corta y esto se pone rojo en vez de
// ensancharse en silencio.
const fiscalIni = comp.indexOf("var FISCAL_CONFIG_INICIAL =");
const fiscalFin = comp.indexOf("function clienteNubeMfa(", fiscalIni);
assert.ok(fiscalIni >= 0, "existe el panel Fiscalidad y AEAT");
assert.ok(fiscalFin > fiscalIni, "la pieza de verificación en dos pasos sigue viniendo detrás del panel fiscal: si se movió, hay que rehacer esta rodaja, no ampliarla");
const fiscal = comp.slice(fiscalIni, fiscalFin);
assert.ok(fiscal.length > 1000, "existe el panel Fiscalidad y AEAT");
// Se buscan las declaraciones, no los nombres: justo antes de `clienteNubeMfa`
// hay un comentario que explica la sección de verificación en dos pasos y que
// nombra sus piezas, y ese comentario sí pertenece a la frontera.
assert.ok(!/function (?:ConfigSala|ConfigMfa|MfaPoliticaCargos|MfaMiCuenta)\(/.test(fiscal), "la rodaja del panel fiscal no se ha tragado otras secciones");
assert.deepEqual([...new Set([...fiscal.matchAll(/configRpc\("([a-z_0-9]+)"/g)].map((m) => m[1]))].sort(),
  ["abc_c07d_leer_piloto_sandbox", "abc_fiscal_guardar_borrador", "abc_fiscal_guardar_representacion", "abc_fiscal_invitar_asesoria", "abc_fiscal_leer_borrador", "abc_fiscal_leer_representacion", "abc_fiscal_listar_delegaciones", "abc_fiscal_listar_emisores", "abc_fiscal_revocar_delegacion"], "el panel usa solo las RPC fiscales autorizadas");
assert.doesNotMatch(fiscal, /\.from\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/, "el panel fiscal no accede a tablas directamente");
assert.match(fiscal, /p_operation_id: configUuid\(\)/, "cada guardado fiscal usa un UUID nuevo");
assert.match(fiscal, /p_version_esperada: Number\(detalle\.version \|\| 0\)/, "el guardado aplica control optimista de versión");
assert.match(fiscal, /useRef\)\(0\)/, "las respuestas tardías se invalidan al cambiar de alcance");
assert.match(fiscal, /\[empresaId, localId\]/, "la lista se reinicia al cambiar empresa o local");
assert.match(fiscal, /\[empresaId, localId, emisorId\]/, "el detalle depende del emisor y del alcance");
assert.match(fiscal, /No convierte el TPV en sistema fiscal, no envía a la AEAT y no admite certificados, claves privadas ni contraseñas\./);
assert.match(fiscal, /Conexión: no configurada · Emisión: deshabilitada/);
assert.doesNotMatch(fiscal, /p_(?:certificado|clave_privada|password|endpoint):/, "no existe ningún parámetro cliente para secretos o destinos");
assert.match(fiscal, /data-fiscal-delegacion/, "el panel muestra el acceso delegado");
assert.match(fiscal, /data-fiscal-representacion/, "el panel muestra los metadatos de representación");
assert.match(fiscal, /envío de correo queda pendiente/, "la invitación no finge haber enviado un correo");
assert.match(fiscal, /Emisión: deshabilitada/, "C07-C mantiene la emisión deshabilitada");
const migPanel = lf(await read("supabase/migrations/20261026182012_abc_fiscal_multiempresa_panel.sql"));
assert.match(migPanel, /create (?:or replace )?function public\.abc_fiscal_listar_emisores\(p_empresa_id text, p_local_id text\)/);
assert.match(migPanel, /grant execute on function public\.abc_fiscal_listar_emisores\(text,text\) to authenticated;/);
assert.match(migPanel, /revoke all on function public\.abc_fiscal_listar_emisores\(text,text\) from public,anon,authenticated,service_role;/);
assert.match(migPanel, /'emision_habilitada',false/);
assert.doesNotMatch(migPanel.slice(migPanel.indexOf("create function public.abc_fiscal_listar_emisores"), migPanel.indexOf("-- Las revisiones")), /b\.configuracion/, "el listado no devuelve la configuración ni secretos");
const migDelegacion = lf(await read("supabase/migrations/20261027110000_abc_fiscal_multiempresa_delegacion.sql"));
const migAceptacion = lf(await read("supabase/migrations/20261027111500_abc_fiscal_multiempresa_delegacion_accept.sql"));
const migRepresentacionRead = lf(await read("supabase/migrations/20261027113000_abc_fiscal_multiempresa_representacion_read.sql"));
const migLifecycle = lf(await read("supabase/migrations/20261027114500_abc_fiscal_multiempresa_delegacion_lifecycle_checks.sql"));
assert.match(migDelegacion, /create table private\.abc_fiscal_delegaciones/);
assert.match(migDelegacion, /create table private\.abc_fiscal_representaciones/);
assert.match(migDelegacion, /alter table private\.abc_fiscal_delegaciones enable row level security/);
assert.match(migDelegacion, /secret|clave privada|certificado/i, "la migración deja explícita la prohibición de secretos");
assert.match(migAceptacion, /create function public\.abc_fiscal_aceptar_delegacion/);
assert.match(migAceptacion, /FISCAL_DELEGACION_IDENTIDAD_NO_COINCIDE/);
assert.match(migAceptacion, /abc_fiscal_config_puede_guardar/);
assert.match(migRepresentacionRead, /create function public\.abc_fiscal_leer_representacion/);
assert.match(migLifecycle, /abc_fiscal_delegaciones_accepted_data_check/);
assert.match(migLifecycle, /abc_fiscal_delegaciones_revoked_data_check/);

// 6. El contrato de ejecución existe y cubre los casos exigidos.
const runtime = await read("tests/cfg/cfg6-ui-runtime.mjs");
for (const marca of ["S1.1 sin perfil Propietario", "S2.1 sin local concreto", "S3.5 con motivo envía una sola operación", "S3.9 una hora de corte posterior", "S3.14 un rechazo del servidor se traduce",
  "S4.2 Barra se puede deshabilitar", "S4.6 con varios cambios se habilita antes de deshabilitar", "S5.5 el alta envía todos los parámetros", "S5.8 editar conserva el id", "S5.9 desactivar reenvía el equipo con activo=false",
  "S6.4 lo delicado no se puede dar", "S6.9 guarda cada cambio con ámbito LOCAL", "S6.12 se envía permitido nulo", "S6.13 con «Toda la empresa»", "S6.14 si falla el segundo", "S6.16 lista a las personas con roles retirados",
  "S8.1 Fiscalidad lista y lee solo el emisor del alcance", "S8.2 el borrador fiscal envía UUID, versión y configuración cerrada", "S8.3 confirma sin afirmar conexión ni emisión", "S8.4 un conflicto de versión recarga y se explica", "S8.5 cambiar de empresa limpia los datos anteriores",
  "R1 los tres roles retirados no están en la lista de alta", "C1 el Propietario ve el motivo", "C4 el Cajero/a no ve el botón", "C6 si el Propietario autoriza al Encargado", "C7 si no se puede consultar el permiso", "C9 un rol que no está en la matriz"])
  assert.ok(runtime.includes(marca), "falta el caso de ejecución: " + marca);

console.log("cfg6-ui-contract: OK");

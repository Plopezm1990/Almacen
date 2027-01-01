#!/usr/bin/env node
// Entrega 2D de la auditoría de apariencia, parte «Caja» (AP-07, AP-29 y AP-55).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 18_ENTREGA_2D.md.
//
// AP-07: el cierre de caja estaba en «Cocina y comandas», en la gestión avanzada. La pantalla Caja tenía
// escrito un cierre, pero nunca recibía las acciones (crearLogicaVenta las cuelga de listarEstacionesA10 y
// no las devuelve), así que solo enseñaba un enlace a Cocina. Ahora Caja monta la misma pieza de cierre de
// Cocina (CocinaA10) en «modo caja» (soloCierre): abre la caja y la cierra en tres pasos (contar, explicar
// la diferencia y cerrar). Se reutiliza la lógica ya probada (diferencias, aprobación, recarga, errores).
// Cocina ya no cierra la caja: dice dónde se hace y lleva a Caja.
// AP-55: «Abrir caja», con una ayuda de una línea. AP-29: la barra de abajo del cajero lleva Caja.
// La medida de verdad es Chromium y las pruebas de pantalla (cfg6d-ui-runtime, h38b-h24-ui-runtime).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (r) => fs.readFileSync(path.join(raiz, r), 'utf8');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const css = leer('la-apariencia.css');

let fallos = 0;
const check = (nombre, ok, detalle = '') => {
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${ok || !detalle ? '' : ' :: ' + detalle}`);
  if (!ok) fallos += 1;
};
const ambos = (nombre, prueba) => {
  check(`${nombre} (fuente.js)`, prueba(fuente));
  check(`${nombre} (espejo)`, prueba(espejo));
};
const entre = (texto, desde, hasta) => {
  const i = texto.indexOf(desde);
  if (i < 0) return '';
  const j = texto.indexOf(hasta, i + desde.length);
  return j < 0 ? '' : texto.slice(i, j);
};
const cocina = (t) => entre(t, '\nfunction CocinaA10(', '\nfunction Traspasos(');
const arqueo = (t) => entre(t, '\nfunction ArqueoCaja(', '\nfunction ');
const llamadaArqueo = (t) => entre(t, 'createElement(ArqueoCaja, {', 'tab === "tesoreria"');
const vistaCocina = (t) => entre(cocina(t), '\n  return h3("div", { className: "la-operacion la-operacion-cocina" },', '\n    gestionCocinaVisible && h3(Card, { className: "mb-4" },\n      h3("div", { className: "text-[12px] font-semibold mb-2" }, "Estaciones y rutas")');

// ------------------------------------------------------------------ A. Regla pura del paso
let paso = null;
try {
  const texto = entre(fuente, '\nfunction pasoCierreAP07(', '\nfunction ');
  if (texto) paso = new Function(`${texto}\nreturn pasoCierreAP07;`)();
} catch (error) {
  check('A0. la regla del paso se puede ejecutar', false, String(error?.message || error));
}
check('A0. hay una regla pura pasoCierreAP07(estado, bloqueosDiferencia)', typeof paso === 'function');
if (paso) {
  const r = [paso('ABIERTA', []), paso('EN_CIERRE', []), paso('CIERRE_PROVISIONAL', ['DIFERENCIA_SIN_MOTIVO']), paso('CIERRE_PROVISIONAL', []), paso('CERRADA_FINAL', []), paso('', null)];
  check('A1. abierta o en cierre → 1 «Contar»; provisional con diferencia por resolver → 2; provisional sin nada → 3; cerrada o sin dato → 0',
    r.join(',') === '1,1,2,3,0,0', r.join(','));
}
ambos('A2. la regla está en las dos copias, antes de la Cocina', (t) => t.indexOf('\nfunction pasoCierreAP07(') > 0 && t.indexOf('\nfunction pasoCierreAP07(') < t.indexOf('\nfunction CocinaA10('));

// ------------------------------------------------------------------ B. Caja recibe abrir y cerrar
ambos('B1. App pasa a Caja la pieza de abrir y cerrar (CocinaA10 en modo caja) con aviso de cambio, solo con la cuenta sincronizada (sin servidor no hay caja que abrir)', (t) => {
  const c = llamadaArqueo(t);
  return /renderAbrirCerrarCaja: modoSincronizadoPM08\(\) \? \(alCambiar\) => \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(CocinaA10, \{/.test(c)
    && c.includes('soloCierre: true') && c.includes('onCambioSesion: alCambiar') && c.includes('listarEstacionesA10');
});
ambos('B2. Caja ya no lleva a Cocina para cerrar (sin «Ir al cierre de la sesión de caja» ni la marca de sesión)', (t) =>
  !llamadaArqueo(t).includes('irACierreCaja') && !t.includes('"Ir al cierre de la sesi\\u00f3n de caja"')
  && !t.includes('window.sessionStorage.setItem("la_suite_abrir_gestion_cocina_v1", "1")'));
ambos('B3. Caja pinta la pieza arriba y, si la tiene, no pinta su apertura vieja ni el cierre sin acciones', (t) => {
  const a = arqueo(t);
  return a.includes('renderAbrirCerrarCaja') && /typeof renderAbrirCerrarCaja === "function" \? h3\("div", \{ "data-ap07-caja": "1" \}, renderAbrirCerrarCaja\(\(\) => \{ setRefrescoEsperado\(\(n2\) => n2 \+ 1\); seleccionCaja\.refrescar\(\); \}\)\)/.test(a)
    && /typeof renderAbrirCerrarCaja !== "function" && typeof abrirSesionCajaA10 === "function" \? h3\(Card/.test(a)
    && /typeof renderAbrirCerrarCaja !== "function" && typeof iniciarCierreSesionCajaA10 === "function" \? h3\(Card/.test(a);
});

// ------------------------------------------------------------------ C. CocinaA10 en modo caja
ambos('C1. CocinaA10 acepta soloCierre, onCambioSesion y onIrACaja', (t) =>
  /^function CocinaA10\(\{[^)]*soloCierre = false, onCambioSesion, onIrACaja \}\)/m.test(cocina(t).trim()));
ambos('C2. en modo caja no se leen comandas (ni al montar ni cada 30 s)', (t) => {
  const c = cocina(t);
  return /setComandas\(\[\]\);\n    if \(soloCierre\) return \(\) => \{ ultimaConsultaComandas\.current\+\+; \};/.test(c)
    && /if \(soloCierre \|\| !local\?\.id \|\| !configEmpresa\?\.id \|\| typeof listarComandasA10 !== "function"\) return void 0;/.test(c);
});
ambos('C3. en modo caja, abrir, finalizar y reabrir avisan a Caja', (t) => {
  const c = cocina(t);
  const n = (c.match(/if \(typeof onCambioSesion === "function"\) onCambioSesion\(\);/g) || []).length;
  return n >= 3;
});
ambos('C4. en modo caja: título «Cerrar caja» y tres pasos con el actual marcado', (t) => {
  const c = cocina(t);
  return c.includes('const pasoCierre = pasoCierreAP07(estadoCierre, bloqueosDiferencia);')
    && c.includes('"Contar"') && c.includes('"Explicar la diferencia"') && c.includes('"Cerrar"')
    && c.includes('"aria-current": pasoCierre === numero ? "step" : undefined')
    && c.includes('"data-ap07-pasos": String(pasoCierre)');
});
ambos('C4b. en el paso 2 la ayuda dice si falta el motivo, la aprobación del Propietario o si la rechazó', (t) => {
  const c = cocina(t);
  return c.includes('bloqueosDiferencia.includes("DIFERENCIA_PENDIENTE_APROBACION") ? "El motivo est\\xE1 guardado. Falta que el Propietario apruebe la diferencia."')
    && c.includes('bloqueosDiferencia.includes("DIFERENCIA_RECHAZADA") ? "El Propietario rechaz\\xF3 la diferencia. Reabre el cierre y vuelve a contar."');
});
ambos('C5. en modo caja se ve el cierre sin abrir la gestión avanzada', (t) =>
  /const gestionCocinaVisible = soloCierre \|\| mostrarGestionCocina \|\| requiereApertura \|\| estadoCierre !== "ABIERTA";/.test(cocina(t)));
ambos('C6. la Cocina ya no cierra la caja: la tarjeta de cierre solo existe en modo caja y no está en la vista de Cocina', (t) =>
  /const tarjetaCierre = soloCierre && gestionCocinaVisible && !requiereApertura && iniciarCierreSesionCajaA10 \? h3\(Card/.test(cocina(t))
  && !vistaCocina(t).includes('tarjetaCierre') && !vistaCocina(t).includes('"Iniciar cierre"') && vistaCocina(t).length > 0);
ambos('C7. en Cocina, un aviso dice dónde se cierra y lleva a Caja', (t) => {
  const v = vistaCocina(t);
  return v.includes('"El cierre de caja se hace en la pantalla Caja."') && /onClick: onIrACaja \}, "Ir a Caja"\)/.test(v)
    && /!soloCierre && gestionCocinaVisible && !requiereApertura && typeof onIrACaja === "function" \? h3\(Card/.test(v);
});
ambos('C8. en modo caja no salen la sesión con responsables, las estaciones, ni las comandas', (t) => {
  const c = cocina(t);
  return /if \(soloCierre\) return h3\("div", \{ className: "la-operacion la-operacion-cocina la-caja-cierre", "data-ap07-modo-caja": "1" \}/.test(c);
});
ambos('C10. en modo caja hay «Actualizar» siempre (también antes de abrir), para recoger un cierre hecho en otro equipo', (t) => {
  const c = cocina(t);
  const modo = entre(c, 'if (soloCierre) return h3("div", { className: "la-operacion la-operacion-cocina la-caja-cierre"', '\n  return h3("div", { className: "la-operacion la-operacion-cocina" },');
  return modo.indexOf('"Actualizar")') > 0 && modo.indexOf('"Actualizar")') < modo.indexOf('tarjetaAbrirCaja,');
});
ambos('C10b. en modo caja la cabecera dice «Abrir caja» o «Cerrar caja» (nunca vacía) y la tarjeta de abrir no repite el título', (t) => {
  const c = cocina(t);
  return c.includes('h3("h2", { className: "text-[16px] font-semibold" }, requiereApertura ? "Abrir caja" : "Cerrar caja")')
    && c.includes('soloCierre ? null : h3("div", { className: "text-[12px] font-semibold mb-1" }, "Abrir caja"),');
});
ambos('C11. en modo caja, sin local concreto, se dice en palabras de caja (no «Cocina y comandas»)', (t) =>
  /if \(soloCierre\) return h3\(Card, \{ className: "mb-4", "data-ap07-sin-local": "1" \}, [^\n]*"Elige un local concreto para abrir o cerrar su caja\."/.test(cocina(t)));
ambos('C13. en modo caja, «no hay sesión de caja» no sale como error rojo: basta la tarjeta «Abrir caja»', (t) =>
  cocina(t).includes('const sinSesionCaja = String(resultado?.error || "").toLowerCase().includes("sesi\\xF3n de caja");')
  && cocina(t).includes('if (!(soloCierre && sinSesionCaja)) setError(resultado?.error || "No se pudieron cargar las estaciones.");'));
ambos('C9. App pasa a la Cocina el camino a Caja, solo si esa persona puede ver Caja', (t) => t.includes('onIrACaja: (!modoEmpleado || itemsPermitidosEmpleado.includes("caja")) && puedeConsultarPantallaPM13("caja") ? () => cambiarTabPM15("caja") : void 0'));

check('C12. el CSS dibuja los tres pasos y marca el actual con aria-current (no solo por color)',
  /#root \.la-caja-pasos\s*\{[^}]*display:\s*flex/.test(css) && /#root \.la-caja-paso\[aria-current="step"\]\s*\{/.test(css)
  && /#root \.la-caja-paso-numero\s*\{[^}]*width:\s*28px/.test(css));

// ------------------------------------------------------------------ D. AP-55 Abrir caja
ambos('D1. la apertura se llama «Abrir caja», con una ayuda de una línea y el botón «Abrir caja»', (t) => {
  const c = cocina(t);
  const a = arqueo(t);
  const ayuda = '"Cuenta el dinero que hay en el caj\\xF3n y escr\\xEDbelo."';
  return c.includes(ayuda) && a.includes(ayuda)
    && c.includes('"Dinero en el caj\\xF3n (€)"') && a.includes('"Dinero en el caj\\xF3n (€)"')
    && /\? "Abriendo…" : "Abrir caja"\)/.test(c) && /\? "Abriendo…" : "Abrir caja"\)/.test(a);
});
ambos('D2. fuera las explicaciones de «sesión» y «arqueo» antes del primer campo', (t) =>
  !t.includes('La sesión es la caja operativa del turno') && !t.includes('Este terminal necesita una sesión abierta para crear estaciones y recibir comandas.'));
ambos('D3. el botón desactivado dice qué falta, con palabras de caja', (t) =>
  t.includes('"Elige una caja para abrirla."') && t.includes('"Escribe el dinero del caj\\xF3n para abrir la caja."'));
ambos('D4. en Cocina se dice por qué hay que abrir la caja', (t) =>
  cocina(t).includes('"La cocina necesita la caja abierta para recibir comandas."'));

// ------------------------------------------------------------------ E. AP-29 barra del cajero
ambos('E1. la barra de abajo del cajero: Inicio, TPV, Caja y Fichar (más «Más»)', (t) =>
  entre(t, 'var TAB_PRIORITIES_MOVIL = {', '};').includes('"Cajero/a": ["dashboard", "venta", "caja", "fichaje"]'));

ambos('E2. para el cajero, la pestaña de venta de la barra se llama «TPV» (el camarero sigue con «Sala»)', (t) =>
  t.includes('const pestanasFijasMovil = pick(TAB_PRIORITIES_MOVIL[rolNavegacionMovil] || ["dashboard"]).map((it2) => rolNavegacionMovil === "Cajero/a" && it2.id === "venta" ? { ...it2, etiquetaBarra: "TPV" } : it2);')
  && (t.match(/it2\.etiquetaBarra \|\| ETIQUETA_PESTANA\[it2\.id\] \|\| it2\.label/g) || []).length === 2);

console.log(fallos ? `\n${fallos} comprobaciones fallan` : '\nTodo en verde');
process.exit(fallos ? 1 : 0);

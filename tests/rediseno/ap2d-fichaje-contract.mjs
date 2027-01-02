#!/usr/bin/env node
// Entrega 2D de la auditoría de apariencia, parte «Fichar» (AP-30).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 18_ENTREGA_2D.md.
//
// AP-30: el Registro horario enseñaba «Entrada» y «Salida» de TODOS los empleados a cualquiera.
// Era fácil fichar por otra persona sin querer. Ahora:
// - Con cuenta propia (perfil que no es Propietario): solo un botón grande, el de su ficha
//   (perfiles.empleado_id, el mismo dato que usa el servidor en pm13_fichaje_actor_es_empleado).
// - En el equipo compartido, en «Modo empleado»: solo el de la persona que entró con su código.
//   Para fichar otra persona, se cambia de usuario arriba, con su código.
// - El Propietario, fuera del modo empleado, sigue viendo la lista de todos.
// El servidor ya impedía fichar por otro sin permiso; esto evita el error en la pantalla.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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
const registro = (t) => entre(t, '\nfunction RegistroHorario(', '\nfunction SelectorAlergenos(');
const llamada = (t) => entre(t, 'tab === "fichaje" && /* @__PURE__ */ import_react4.default.createElement(\n    RegistroHorario,', 'tab === "nominas"');

// A. La regla de qué se ve (función pura, se ejecuta de verdad).
for (const [nombreTexto, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const codigo = entre(texto, '\nfunction vistaFichajeAP30(', '\n}\n');
  check(`A0. existe vistaFichajeAP30 (${nombreTexto})`, codigo.length > 0);
  if (!codigo) continue;
  const caja = {};
  vm.createContext(caja);
  vm.runInContext(codigo + '\n}\nglobalThis.v = vistaFichajeAP30;', caja);
  const v = (o) => JSON.stringify(caja.v(o));
  check(`A1. cuenta propia con ficha: solo la suya (${nombreTexto})`,
    v({ cuentaPropia: true, modoEmpleado: true, empleadoPropioId: 'e1', usuarioActivoId: 'e9' }) === JSON.stringify({ modo: 'propio', empleadoId: 'e1', origen: 'cuenta' }),
    v({ cuentaPropia: true, modoEmpleado: true, empleadoPropioId: 'e1', usuarioActivoId: 'e9' }));
  check(`A2. cuenta propia sin ficha: no ve botones (${nombreTexto})`,
    v({ cuentaPropia: true, modoEmpleado: true, empleadoPropioId: null, usuarioActivoId: 'e9' }) === JSON.stringify({ modo: 'sin_ficha', motivo: 'cuenta' }));
  check(`A3. equipo compartido en modo empleado: solo quien entró (${nombreTexto})`,
    v({ cuentaPropia: false, modoEmpleado: true, empleadoPropioId: null, usuarioActivoId: 'e2' }) === JSON.stringify({ modo: 'propio', empleadoId: 'e2', origen: 'equipo' }));
  check(`A4. modo empleado sin nadie dentro: no ve botones (${nombreTexto})`,
    v({ cuentaPropia: false, modoEmpleado: true, empleadoPropioId: null, usuarioActivoId: null }) === JSON.stringify({ modo: 'sin_ficha', motivo: 'equipo' }));
  check(`A5. propietario fuera del modo empleado: la lista (${nombreTexto})`,
    v({ cuentaPropia: false, modoEmpleado: false, empleadoPropioId: null, usuarioActivoId: null }) === JSON.stringify({ modo: 'lista' }));
  check(`A6. sin datos: la lista, como antes (${nombreTexto})`, v(undefined) === JSON.stringify({ modo: 'lista' }));
}

// B. La app sabe qué ficha es la de la cuenta y se lo pasa al Registro horario.
ambos('B1. el perfil trae empleado_id', (t) => t.includes('supabase.from("perfiles").select("rol, nombre, empleado_id").eq("user_id", userId).maybeSingle()'));
ambos('B2. la app calcula la vista y la pasa', (t) => llamada(t).includes('vistaFichaje: vistaFichajeAP30({ cuentaPropia: !!(miPerfil && miPerfil.rol && miPerfil.rol !== "Propietario"), modoEmpleado, empleadoPropioId: miPerfil?.empleado_id || null, usuarioActivoId }),'));
ambos('B3. correcciones solo para el propietario o un encargado (cuenta propia o con su código)', (t) => llamada(t).includes('puedeCorregirOtros: !modoEmpleado || rolEfectivoEmpleadoNav === "Encargado"'));

// C. La pantalla.
// CUADRA PRO fase 1 añade «cuadraPro = null» al final; los valores por defecto de la vista y del permiso no cambian.
ambos('C1. firma con vistaFichaje y puedeCorregirOtros', (t) => /corteDiaMin = 0, vistaFichaje = \{ modo: "lista" \}, puedeCorregirOtros = true(, cuadraPro = null)? \}\) \{/.test(registro(t)));
ambos('C2. la lista de todos solo en modo lista', (t) => registro(t).includes('vistaFichaje.modo === "lista" ? estadoCargaEmpleados === "cargando"'));
ambos('C3. botón grande propio', (t) => {
  const r = registro(t);
  return r.includes('"data-ap30-fichar-propio": "1"') && r.includes('className: "la-fichar-grande"')
    && r.includes('alFicharPM13(vistaFichaje.empleadoId, propioAbierto ? "salida" : "entrada")')
    && r.includes('propioAbierto ? "Fichar salida" : "Fichar entrada"');
});
ambos('C4. estado propio en palabras', (t) => {
  const r = registro(t);
  return r.includes('`Entraste a las ${propio.ultimaEntrada.hora}`') && r.includes('"Jornada cerrada"') && r.includes('"Sin fichar hoy"');
});
ambos('C5. equipo compartido: cómo fichar otra persona', (t) => registro(t).includes('\\xBFEres otra persona? Toca tu nombre arriba y entra con tu c\\xF3digo.'));
ambos('C6. sin ficha: qué hacer', (t) => {
  const r = registro(t);
  return r.includes('Tu cuenta no est\\xE1 unida a una ficha de empleado. P\\xEDdele al encargado que la una en Personal.')
    && r.includes('Para fichar, entra con tu nombre y tu c\\xF3digo.');
});
ambos('C7. historial solo propio si no gestiona', (t) => registro(t).includes('const filasVisiblesAP30 = vistaFichaje.modo === "lista" || puedeCorregirOtros ? filasHistorial : vistaFichaje.modo === "propio" ? filasHistorial.filter((f22) => f22.empleadoId === vistaFichaje.empleadoId) : [];'));
ambos('C8. «Corrección manual» y «Fichajes sin cerrar» solo si gestiona', (t) => {
  const r = registro(t);
  return r.includes('puedeCorregirOtros && fichajesAbiertos.length > 0') && r.includes('puedeCorregirOtros && /* @__PURE__ */ import_react4.default.createElement(Btn, { small: true, variant: "ghost", onClick: () => setShowManual(true) }');
});
ambos('C9. el resultado se anuncia', (t) => registro(t).includes('{ role: "status", "data-ap30-resultado": "1"'));
ambos('C10. mientras carga, no avisa de nada; si su ficha no está, lo dice', (t) => {
  const r = registro(t);
  return r.includes('const bloquePropioAP30 = !puedeMostrarFichajes ? null : propio ?')
    && r.includes('vistaFichaje.modo === "propio" ? "No encontramos tu ficha de empleado. P\\xEDdele al encargado que la revise en Personal."');
});

// D. Estilo del botón grande.
check('D1. botón de 56 px y ancho completo', /#root \.la-fichar-grande \{[^}]*min-height: 56px;[^}]*width: 100%;/.test(css));
check('D2. el aviso del resultado no pinta una caja vacía', /\[data-ap30-resultado\]:empty \{[^}]*min-height: 0 !important;[^}]*border: 0(?: !important)?;[^}]*background: transparent !important;/.test(css)); // AP-5D: el borde ya no necesita !important

console.log(fallos ? `\n${fallos} comprobaciones en rojo` : '\nTodo en verde');
process.exit(fallos ? 1 : 0);

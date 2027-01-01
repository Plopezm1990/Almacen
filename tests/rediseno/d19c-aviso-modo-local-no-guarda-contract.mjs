// D-19 (3.ª parte, 21/12/2026): en un equipo donde ya entró una cuenta, «Trabajar solo en este equipo» no guarda
// los datos de la empresa. Es a propósito: cerrar sesión no puede saltarse los permisos del rol. Antes no se avisaba,
// así que parecía guardado («Guardado en este equipo»). Ahora:
//   · el parche avisa de cada dato que no guarda (evento «modo-local-no-guarda») y dice si el equipo ya fue de una cuenta;
//   · la pantalla de acceso lo avisa bajo el botón, solo en esos equipos;
//   · dentro, un aviso fijo lo explica y lista lo no guardado (solo datos con nombre, no claves internas);
//   · el indicador de abajo deja de decir «Guardado en este equipo» en esos equipos.
// En un equipo nuevo nada cambia: el modo local guarda y apunta como en D-19.
// Comprobado además en un navegador real (Chromium) con la vista previa local, los dos casos, 0 peticiones a producción.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const edge = leer('edge-auth-patch.js');
const boot = leer('index-storage-bootstrap.js');
const index = leer('index.html');

// Parche: sigue SIN guardar, pero avisa.
assert.match(edge, /if \(modoLocalNoReclamado\(\)\) return key === "empleados"[^\n]*\n[\s\S]{0,400}if \(window\.__modoPruebasLocal === true && window\.__nubeActiva === false\) avisarModoLocalNoGuarda\(key\);\n\s*return \{ key: key, value: value, shared: false, noGuardadoModoLocal: window\.__modoPruebasLocal === true \};/);
assert.doesNotMatch(edge, /avisarModoLocalNoGuarda\(key\);\s*return setOriginal/, 'avisar no debe abrir la escritura');
assert.match(edge, /window\.__modoLocalEquipoReclamado = function \(\) \{\n\s*return !!window\.__instalacionSesionConNube \|\| hayContextoAutenticadoGuardado\(\);/);
assert.match(edge, /new CustomEvent\("modo-local-no-guarda", \{ detail: \{ key: key \} \}\)/);
assert.match(edge, /window\.__clavesNoGuardadasModoLocal = function \(\) \{ return clavesNoGuardadasModoLocal\.slice\(\); \};/);

// Indicador.
assert.match(boot, /el\.textContent = "Sin sesión · los datos de la empresa no se guardan";/);
assert.match(boot, /window\.__modoPruebasLocal === true && typeof window\.__modoLocalEquipoReclamado === "function"/);
assert.match(index, /index-storage-bootstrap\.js\?v=(lst1-20261226|ap1a-20261226|qaf-20270101)/);

// Pantalla (programa y su copia de recuperación).
for (const f of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = leer(f);
  assert.match(src, /function AvisoModoLocalNoGuardaD19\(\)/, f);
  assert.match(src, /window\.addEventListener\("modo-local-no-guarda", leer\)/, f);
  assert.match(src, /lista\.filter\(\(k2\) => Object\.prototype\.hasOwnProperty\.call\(ETIQUETAS_CLAVE_MODO_LOCAL_D19, k2\)\)/, f);
  assert.match(src, /"Sin sesi\\u00f3n no se guardan los datos de la empresa"/, f);
  assert.match(src, /"No se ha guardado: "/, f);
  assert.match(src, /createElement\(AvisoModoLocalNoGuardaD19, null\), \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(AvisoCambiosModoLocalD19, \{/, f);
  assert.match(src, /"data-d19-acceso-equipo-reclamado": "1" \}, "En este equipo ya ha entrado una cuenta: sin sesi\\xF3n no se guardan los datos de la empresa\."\) : null/, f);
  // El aviso solo sale en modo local y en un equipo que ya fue de una cuenta (o si algo no se guardó).
  assert.match(src, /if \(!modoLocal \|\| !reclamado && claves\.length === 0\) return null;/, f);
}
console.log('D19C_AVISO_MODO_LOCAL_NO_GUARDA=PASS');

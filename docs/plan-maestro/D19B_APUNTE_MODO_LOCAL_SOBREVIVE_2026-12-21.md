# D-19, 2.ª parte: lo apuntado en «modo local» sobrevive al primer inicio de sesión (21/12/2026)

## El problema (visto en la prueba visual del 21/12)

D-19 apunta aparte lo que se cambia en «Trabajar solo en este equipo» y, al entrar con sesión, debería preguntar si se sube, se descarta o se decide más tarde. En la práctica el aviso no salía:

1. **Navegador nunca usado.** El primer inicio de sesión no conoce la generación del equipo y borra toda la copia local, apunte incluido. Además, si quedara algo, lo apartaría como copia «sin dueño».
2. **Navegador que ya tuvo sesión.** Al cerrar sesión, las escrituras en los datos controlados (proveedores, por ejemplo) se descartan sin guardarse. Es una barrera de seguridad a propósito: cerrar sesión no puede servir para saltarse los permisos del rol. **No se cambia.**

## El arreglo (solo el caso 1)

- Antes del borrado, el candado previo (`owner-bootstrap-prelock.js`) toma el apunte (`almacen__modo_local_cambios`), y solo si el equipo nunca fue de nadie: sin generación, sin marca de dueño y sin contexto autenticado guardado.
- El borrado y la separación de la copia siguen exactamente igual.
- Cuando la copia ya es de la cuenta que entra, el apunte se devuelve. Solo se devuelve si es una lista de cambios bien formada y si no hay ya otro apunte (`edge-auth-patch.js`, `prepararSesionPostReset`).
- Se usan las funciones nativas del navegador, porque la barrera temprana oculta estas claves hasta validar la sesión.
- Subir el apunte sigue pasando por los permisos normales del rol y por la pregunta de D-19. Nada se sube solo.

Lo que **no** cambia:

- Con una generación anterior (instalación reiniciada), el apunte se borra con todo lo demás.
- Si el equipo ya fue de otra cuenta, el apunte viaja con esa cuenta y la nueva no lo hereda.

La versión de carga del parche pasa a `edge-auth-patch.js?v=d19b-apunte-modo-local-20261221`.

## Pruebas

- Nueva: `tests/plataforma/d19b-apunte-modo-local-runtime.mjs` (jsdom con los archivos reales, con y sin IndexedDB). Resultado 13/13. Con el código anterior, 9/13: falla justo en que el apunte se pierde.
- Siguen pasando: p08 (copia por cuenta), p08c, p06, la barrera post-reset, M03, el contrato de D-19, F1/PM-5 (con la versión nueva), P2-P06, M01, PM13 P22 y el límite de publicación de Netlify.
- **Falta la prueba visual con una sesión real.** La cuenta de pruebas de QA ya está desactivada. Puede hacerla Codex, o Claude con permiso para reactivar la cuenta un rato.

## Pendiente aparte (caso 2)

En un navegador que ya tuvo sesión, «Trabajar solo en este equipo» deja editar, pero los datos controlados no se guardan y no se avisa. Lo correcto sería avisar en pantalla de que en ese equipo el modo local no guarda esos datos. Queda anotado y espera la decisión del propietario.

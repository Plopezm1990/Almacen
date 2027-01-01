# 29 · Entrega 4D · Pantalla de entrada

Fecha: 27/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados. No se tocó QA ni producción. No hay migraciones. No se tocó el servidor de cuentas: el inicio de sesión hace lo mismo que antes.

Hallazgos: AP-42 y AP-81 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

El plan nombraba `edge-auth-patch.js` y `la-apariencia.css`. La pantalla de entrada está en realidad en `fuente.js` (y su espejo). Allí se hizo el cambio.

## Resultado frente a lo pedido

El plan pedía: «Entrar, equivocarse y recuperar la contraseña con teclado».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Empezar a escribir | El cursor no estaba en el correo: había que pulsar en él | El cursor empieza en el correo | Chromium a 1440 y 390 px: al abrir, el foco está en el correo |
| Entrar con teclado | Se podía | Igual: correo, Tab, contraseña, Intro | Chromium: Intro envía el formulario una vez |
| Ver la contraseña | No había botón | Botón «Ver» de 52 × 44 px al lado del campo. Dice si está pulsado | Chromium: Espacio enseña la contraseña y otra vez la oculta |
| Equivocarse | Salía el aviso, pero el foco no volvía a la contraseña | Sale el aviso «Correo o contraseña incorrectos.». Los dos campos lo dicen al lector de pantalla. El foco vuelve a la contraseña, ya seleccionada, para escribirla otra vez | Chromium: respuesta de error simulada; foco en la contraseña con todo el texto seleccionado |
| Recuperar la contraseña con teclado | El enlace se podía usar, pero en la página de recuperar Intro no hacía nada | Intro envía el correo. Si falta el correo, lo dice y deja el foco allí | Chromium: Tab hasta «¿Olvidaste tu contraseña?», Intro, Intro sin correo (aviso), correo e Intro (se pide el enlace una vez) |
| Nada se sale por el lado | — | Ancho de página igual al de la pantalla | Chromium a 390 y 1440 px, en la entrada y en recuperar |

En las pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-42 «Usar solo en este equipo» muy a la vista | Ya no está debajo de «Entrar». Va dentro de «Otras opciones», cerrado al abrir. Dentro, el botón se llama «Trabajar solo en este equipo». Al pulsarlo sale una confirmación: «Lo que hagas no llegará a los demás equipos.», con «Cancelar» y «Sí, trabajar solo aquí». El foco va a «Cancelar», que es lo seguro. Solo «Sí, trabajar solo aquí» entra sin la nube. |
| AP-42 El nombre del botón | El backlog proponía «Trabajar solo en este equipo, sin sincronizar». La entrega 3B quitó «sin sincronizar» de toda la pantalla porque es una palabra técnica. Por eso el botón se queda en «Trabajar solo en este equipo» y la confirmación explica lo que pasa. |
| AP-81 Ver la contraseña | Botón «Ver» / «Ocultar», de 44 px de alto, al lado del campo. El lector de pantalla oye «Ver la contraseña» u «Ocultar la contraseña» y si está pulsado. |
| AP-81 Marca en el móvil | En pantallas de 767 px o menos, arriba del formulario sale el icono de L&A Suite (36 px) y su nombre. En el ordenador sigue el panel grande de la izquierda. |
| AP-81 Texto del PIN | Ya decía «¿Entras con PIN? Pide que abran el programa en este equipo.» desde la 3B. No cambia. |
| El cursor no empezaba en el correo | Mientras el programa comprueba la instalación, la pantalla está oculta y el foco automático se perdía. Ahora espera a que la pantalla se vea y pone el cursor en el correo, si nadie lo ha movido. |
| Al equivocarse | El aviso tiene nombre (`la-acceso-error`). Los campos lo señalan (`aria-invalid` y `aria-describedby`). El foco vuelve a la contraseña con el texto seleccionado. |
| Página de recuperar | Los dos pasos son formularios de verdad: Intro envía. Los mensajes se anuncian. En el paso de la contraseña nueva hay un botón «Ver las contraseñas» de 44 px. Al terminar, el foco va al mensaje final. |

## Cambios que se ven

- **Entrada (1440 y 390 px):** capturas `capturas/ap4d-entrada_claro_1440_propietario.png` y `capturas/ap4d-entrada_claro_390_propietario.png`. En el móvil se ve la marca arriba.
- **Tras equivocarse (1440 y 390 px):** capturas `capturas/ap4d-entrada-error_claro_1440_propietario.png` y `capturas/ap4d-entrada-error_claro_390_propietario.png`.
- **Otras opciones con la confirmación (1440 y 390 px):** capturas `capturas/ap4d-otras-opciones_claro_1440_propietario.png` y `capturas/ap4d-otras-opciones_claro_390_propietario.png`.
- **Recuperar la contraseña (1440 y 390 px):** capturas `capturas/ap4d-recuperar_claro_1440_propietario.png` y `capturas/ap4d-recuperar_claro_390_propietario.png`.

La entrada siempre se ve con el diseño de L&A Suite, porque aún no se sabe de qué empresa es quien entra. Por eso todas las capturas salen oscuras aunque el nombre diga `claro`.

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js` (pantalla de entrada):
  - botón «Ver» y campo de contraseña con `id="la-acceso-clave"`;
  - «Otras opciones» (`details`) con «Trabajar solo en este equipo» y su confirmación;
  - marca pequeña para el móvil (`la-acceso-marca-movil`);
  - foco en el correo al abrir y en la contraseña tras un error;
  - el aviso de error con nombre y los campos que lo señalan.
- `restablecer-contrasena.html`: los dos pasos pasan a ser formularios; botón «Ver las contraseñas»; mensajes con `role="status"`; pide `restablecer-contrasena.js?v=ap4d-20261227`.
- `restablecer-contrasena.js`: escucha el envío del formulario (vale con Intro), el botón «Ver las contraseñas» y lleva el foco al mensaje final.
- `index.html`: pide `fuente.js?v=ap4d-20261227`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 615 archivos en el inventario;
  - 594 pruebas activas;
  - 494 pruebas activas de Node.

## Pruebas

- Prueba nueva: `tests/rediseno/ap4d-pantalla-entrada-runtime.mjs`. Se escribió primero y falló (34 fallos). Después se añadió L13 para el cursor en el correo, también en rojo antes del arreglo.
  - L (en `fuente.js` y en el espejo): botón «Ver» de 44 px que dice su estado; ya no hay «Usar solo en este equipo» a la vista; «Otras opciones» con la confirmación y el foco en «Cancelar»; marca solo en el móvil; texto del PIN; el error con nombre; el foco vuelve a la contraseña; el cursor empieza en el correo.
  - R (la página de recuperar real, en jsdom): Intro sin correo, Intro con correo, «Ver las contraseñas», clave corta, claves distintas, todo bien y foco en el mensaje final.
  - V: versiones en `index.html` y en la página de recuperar.
- Chromium (copia compilada), a 1440 y 390 px, todo con el teclado:
  - abrir: foco en el correo;
  - escribir el correo, Tab, la contraseña, Tab a «Ver», Espacio dos veces;
  - Intro con una respuesta de error simulada: aviso, foco en la contraseña seleccionada;
  - Tab: «Ver», «Entrar», «¿Olvidaste tu contraseña?», «Otras opciones»;
  - Intro en «Otras opciones», Tab a «Trabajar solo en este equipo», Intro: sale la confirmación con el foco en «Cancelar»; Intro en «Cancelar»: sigue en la entrada;
  - Intro en «¿Olvidaste tu contraseña?»: Intro sin correo da el aviso; con correo se pide el enlace una vez;
  - aparte, «Sí, trabajar solo aquí» entra en el programa.
- Se actualizaron las pruebas que vigilan la versión de `fuente.js`. La prueba de textos de la 3B ahora busca «Trabajar solo en este equipo».
- El ayudante de Chromium de las entregas ya entra por «Otras opciones» y confirma.
- Batería: las 560 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- No se probó con una cuenta de verdad: el error se simuló en el navegador. En QA-A2 hay que equivocarse a propósito una vez con la cuenta de pruebas.
- El correo de recuperación no se envió: la respuesta se simuló. En QA-A2 hay que pedirlo y abrirlo.
- El bloqueo tras cinco intentos no cambia. No se probó en esta entrega.
- La ventana del segundo factor (MFA) no cambia.
- La entrada no usa los colores de la empresa (no se sabe cuál es hasta entrar).

## Horas

Previstas: 5. Hechas: unas 5, con las pruebas. Queda la prueba en QA-A2 (media hora).

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos nuevos.

## Siguiente paso

Entrega 4E · Papel y app instalada.

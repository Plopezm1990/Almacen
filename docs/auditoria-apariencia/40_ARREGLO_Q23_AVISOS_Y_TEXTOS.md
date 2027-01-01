# 40 · Arreglo Q23 · Avisos y textos de la prueba en QA

Fecha: 01/01/2027. Estado: hecho y probado en la rama `claude/determined-noether-ezmebw`. Solo programa: no hay
migración. Falta publicarlo, y eso necesita permiso.

No se tocó QA ni producción.

Salieron al probar las fases 1 a 5 en QA-A2 ([36 Prueba en QA](36_PRUEBA_QA_FASES_1_A_5.md)).

## 1 · Cuenta con cargo pero sin ficha de empleado

**Qué pasaba.** El servidor da los permisos de un empleado a través de su ficha de empleado. Si una cuenta tiene
cargo (Cajero/a, Encargado, Cocina…) pero no está unida a una ficha, el programa sale vacío y no dice por qué.

**Arreglo.** Aviso arriba, en ámbar, que se puede cerrar:

> Tu cuenta no está unida a una ficha de empleado. Por eso no ves los datos del local. Pídele al propietario que
> la una en Personal.

- Solo sale con una cuenta en la nube que tiene cargo, no es Propietario y no tiene ficha unida.
- Se anuncia como estado para los lectores de pantalla. El botón de cerrar mide 44 × 44 px.

## 2 · «La sesion tiene conteo…» sin tilde

**Qué pasaba.** El ensayo de cierre de caja enseña la explicación que manda el servidor, y el servidor la escribe
sin tilde («sesion»).

**Arreglo.** El programa pone la tilde al enseñarla (`tildesTextoServidorQ23`). Así no hace falta cambiar el
servidor ni hacer una migración. Solo cambia la palabra «sesion» suelta: «sesiones» y lo que ya lleva tilde no se
tocan.

## 3 · «revisa el acceso»

**Qué pasaba.** Cuando el navegador no deja leer lo guardado en el equipo, el aviso decía «revisa el acceso» y no
explicaba qué hacer.

**Arreglo.** Ahora dice: «este navegador no ha dejado leer lo guardado en el equipo (revisa que no esté en modo
privado y recarga)». Los otros dos motivos (archivo dañado y sin espacio) siguen igual.

## 4 · «INSTALACIÓN INICIAL» en la primera carga

**Qué pasaba.** Todas las pantallas de bloqueo del arranque llevaban arriba la etiqueta «L&A Suite · instalación
inicial», también la de «Sin conexión con el servidor». Parecía que había que instalar algo.

**Arreglo.** En `owner-bootstrap-post-reset.js` la etiqueta es solo «L&A Suite». «Instalación inicial» sale solo en
la pantalla de crear la primera empresa y el primer local, que es donde toca.

## Pruebas

`tests/rediseno/q23-avisos-y-textos-contract.mjs`: ejecuta las piezas reales de `fuente.js` y del espejo, y mira
dónde se usan y el arranque. Con el código de antes fallan 17.

Versión del programa: `q23-20270101`.

No se ha visto en un navegador con una cuenta real sin ficha: eso necesita reactivar la cuenta de pruebas de QA.

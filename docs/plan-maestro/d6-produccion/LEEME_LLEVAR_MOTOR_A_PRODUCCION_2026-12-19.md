# D6 · Llevar el motor VERI*FACTU a producción con todo apagado (19/12/2026)

> **Estado:** preparado y ensayado en una copia local fiel de producción. **No se ha tocado producción** (solo lecturas). Cada paso en producción necesita la autorización expresa del propietario.

## 1. Qué es y qué no es

Es llevar a producción las piezas de VERI*FACTU que ya funcionan en QA, **todo apagado**:

- interruptor general apagado;
- ningún negocio activado;
- producción marcada como «solo producción»: nada puede ir a la AEAT de pruebas, y un negocio sin activar no genera registros VERI*FACTU ni QR.

No envía nada a la AEAT, no activa ningún negocio y no guarda certificados. Facturar de verdad sigue necesitando el paso 6 del documento del paso 6d (declaración firmada, certificado del negocio, activar y encender), que depende de la decisión 3.

## 2. Lo que se encontró en producción (solo lectura, 19/12)

| Dato | Valor |
|---|---|
| Funciones de public y private | 529 (huella `e1825c66…`) |
| Registros fiscales C07-D / documentos C05 | 0 / 0 |
| Entidades fiscales | 1, simulada |
| Extensiones | sin pg_net ni pg_cron (disponibles para instalar); Vault instalado |
| VERI*FACTU | nada |

Con 0 emisiones fiscales y ninguna entidad real, llevar el motor no cambia nada de lo que pasa hoy en producción.

## 3. El paquete

`APLICAR_VERIFACTU_PRODUCCION.sql` lo genera `armar_paquete.py` a partir de las 15 migraciones del repositorio (fase 2 a paso 6d-5). Va en **una sola transacción**: si algo falla, no se aplica nada.

Cambios respecto a QA:

- sin la dirección del trabajador de pruebas, sin token de pruebas y sin barrido de pruebas;
- al final, `solo_produccion = verdadero`.

Candados al principio:

- si ya está aplicado, se para;
- si las funciones de producción han cambiado desde el ensayo (huella distinta de `e1825c66…`), se para y hay que repetir el ensayo.

Comprobaciones al final, que si fallan lo deshacen todo:

- solo producción, interruptor apagado, 0 negocios, 0 registros;
- envío automático sin configurar;
- las funciones quedan exactamente como en el ensayo (huella `515ca49f…`).

Qué añade: 61 funciones nuevas, 11 tablas nuevas y 1 secuencia, todas con nombre `abc_verifactu_*`. **No cambia ninguna función ni tabla que ya exista.** Lo único que toca de lo existente es un disparador nuevo en `abc_c07d_registros_fiscales`, que con «solo producción» no hace nada mientras no haya un negocio activado.

Queda programado un barrido cada minuto (`verifactu-prod-barrido`). No hace nada mientras no haya negocios activados.

`DESHACER_VERIFACTU_PRODUCCION.sql` lo quita todo. Solo funciona mientras no haya registros, negocios activados ni el interruptor encendido, porque un registro fiscal no se borra. Deja las funciones como antes (lo comprueba con la huella).

## 4. Ensayo en la copia local (19/12)

La copia se montó con la estructura actual de producción, sacada con lecturas. Es idéntica en las 529 funciones (mismo texto), las tablas, las restricciones, los índices, las políticas y los permisos. Vault, pg_net y pg_cron se simulan.

| Prueba | Resultado |
|---|---|
| Las 15 migraciones, una a una | Se aplican sin error |
| Paquete completo | Se aplica; queda solo producción, apagado, sin negocios, sin registros, con el barrido programado y solo el token de producción en Vault |
| Segunda pasada | La para el candado: «ya aplicado» |
| Producción cambiada (una función de más) | La para el candado de la huella; no se aplica nada |
| Deshacer | La copia queda idéntica a producción (funciones, tablas, permisos, políticas) |
| Volver a aplicar tras deshacer | Se aplica |
| Deshacer con el interruptor encendido | Se niega |

## 5. Pasos en producción (cada uno con autorización)

| Orden | Paso | Cómo | Se puede deshacer |
|---|---|---|---|
| ~~1~~ | ~~Comprobar que la huella de producción sigue siendo `e1825c66…`~~ | **Hecho el 19/12** (529 funciones, sin tablas VERI*FACTU) | — |
| ~~2~~ | ~~Aplicar el paquete~~ | **Hecho el 19/12 con autorización del propietario** (ver «Cómo se aplicó» abajo). Instaló pg_net y pg_cron. | Sí, con `DESHACER_…` |
| ~~3~~ | ~~Desplegar el trabajador `verifactu-worker`~~ | **Hecho el 19/12 con autorización del propietario** (versión 1, con verificación de sesión; ver abajo) | Sí, borrándolo |
| ~~4~~ | ~~Guardar en Vault la dirección del trabajador y la clave pública del proyecto~~ **Hecho el 19/12 con autorización del propietario** (ver abajo) | Dos secretos `verifactu_prod_url_trabajador` y `verifactu_prod_clave_publica`. La clave pública no es secreta, pero no se escribe en el repositorio. | Sí, borrándolos |
| ~~5~~ | ~~Publicar la versión del programa con la pantalla de producción~~ (hecho el 20/12) | Fusionar la rama y publicar | Sí, volviendo a la versión anterior |
| 6 | Comprobar | Lecturas: todo apagado, 0 registros, barrido sin errores, el TPV sigue cobrando igual | — |

El orden importa: el programa nuevo pide al servidor el QR y el estado de producción, así que las funciones (paso 2) tienen que estar antes de publicarlo (paso 5).

En el historial de migraciones de producción el paquete queda con dos nombres, no con los 15 del repositorio (ver abajo). No se usa `db push` ni `migration repair`.

### Cómo se aplicó el paso 2 (19/12)

El paquete (unos 250 KB) no cabía en una sola llamada, así que se aplicó por partes sin perder la atomicidad:

1. Migración `verifactu_motor_produccion_preparar`: crea la tabla temporal `private.tmp_verifactu_paquete` (sin permisos para nadie).
2. Se guardó el paquete, sin las líneas `begin;` y `commit;`, en 6 trozos. Cada trozo se comprobó con su md5 al guardarlo.
3. Migración `verifactu_motor_produccion`: junta los 6 trozos, comprueba que son 6 y que el md5 del total es `a392bea3f430a1b16c83988944a96218` (el del repositorio), ejecuta el paquete y borra la tabla temporal. Todo en una sola transacción: si algo falla, no queda nada.

Se ensayó igual en una copia local de producción antes de hacerlo.

Comprobado después (solo lectura): huella de funciones `515ca49f…` (590 funciones, la del ensayo), `solo_produccion` verdadero, interruptor apagado, 0 negocios activados, 0 registros, tabla temporal borrada, pg_net y pg_cron instalados, tarea `verifactu-prod-barrido` cada minuto y su primera ejecución sin errores, y en Vault solo el secreto `verifactu_prod_auto_token` (ni secretos de QA ni dirección del trabajador ni clave pública).

### Paso 3 (19/12)

`verifactu-worker` desplegado en producción, versión 1, con verificación de sesión (`verify_jwt`), con `index.ts` y los cinco módulos de `_shared/verifactu/` que usa (trabajador, registro-xml, huella, respuesta, transporte). Antes se pasaron las 13 pruebas VERI*FACTU del repositorio.

Comprobado después:
- El código leído de vuelta desde Supabase es idéntico al del repositorio (los 6 ficheros, comparados por md5).
- Desde fuera, sin sesión: una llamada sin sesión responde 401; con una sesión falsa, 401; una petición desde un origen ajeno, 403.
- La base sigue apagada: interruptor apagado, 0 registros, envío automático sin configurar (faltan los secretos del paso 4), barrido de cada minuto sin errores y ninguna llamada HTTP hecha por la base de datos.
- No hay certificados de producción guardados: aunque se encendiera, el trabajador respondería «SIN_CERTIFICADO» sin tocar la cola.

### Paso 4 (19/12)

Guardados en Vault de producción `verifactu_prod_url_trabajador` (la dirección de `verifactu-worker` del proyecto de producción) y `verifactu_prod_clave_publica` (la clave pública anon del proyecto, la que admite la verificación de sesión del trabajador). La clave no se escribe en el repositorio.

Comprobado después:
- El envío automático queda configurado (`abc_verifactu_prod_auto_configurado` verdadero) y en Vault hay exactamente los tres secretos de producción; ninguno de QA.
- Una llamada con la clave pública y un token falso llega al trabajador y la base de datos la rechaza: «TOKEN_NO_VALIDO» (403). La puerta funciona y el token sigue siendo necesario.
- Sigue todo apagado: interruptor apagado, 0 negocios activados, 0 registros. El barrido de cada minuto solo avisa a negocios activados, así que la base de datos no ha hecho ninguna llamada HTTP (cola y respuestas de pg_net vacías). Barrido: 18 ejecuciones sin errores.

Falta el paso 6, la comprobación con el administrador real. El paso 5 se hizo el 20/12; el detalle está más abajo.

### Comprobación antes del paso 5 (20/12, solo lectura)

Se comparó lo que llama el programa de la rama (los ficheros que carga `index.html`) con lo que hay en producción:

- **Funciones de la base de datos:** las 311 funciones públicas que existen en los dos proyectos tienen la misma firma en QA y en producción (huella de firmas idéntica). Producción no tiene 29 funciones que solo existen en QA. El programa llama a 5 de ellas, y siempre detrás de la comprobación de modo QA (`c07dActivoEnEntornoQa` o el dominio de la vista previa con QA-A2): simulador de tarjeta y Bizum, QR fiscal de QA y reembolso simulado. En producción esas pantallas no se muestran.
- **Tablas:** todas las tablas que lee el programa existen en producción. Los nombres sueltos que aparecen (`users`, `profiles`, `avatars`…) son ejemplos de la documentación de la biblioteca de Supabase dentro de comentarios, igual que en `main`.
- **Funciones de servidor (Edge):** `crear-cuenta-empleado`, `importar-factura` y `verifactu-worker` existen en producción. `qa-crear-empleado`, `c07d-worker-qa` y `verifactu-worker-qa` solo se llaman en modo QA (`hello` y `hello-world` son comentarios de la biblioteca).
- **Revisión en el navegador (19/12):** la rama, servida como vista previa contra QA con la cuenta de pruebas, carga inicio, TPV y Fiscalidad sin llamadas fallidas; la sección de producción no aparece para quien no es administrador.

Conclusión: publicar el programa no deja ninguna pantalla de producción sin su función de servidor.

### Paso 5 (20/12, hecho)

- Plopezm1990/Almacen#261 fusionada en `main` (commit `b7aa6998`) con la autorización del paso 5.
- La web de producción (Netlify) se publica desde la rama `release`, no desde `main`. Para publicar se abrió Plopezm1990/Almacen#262 (`main` → `release`).
- La puerta obligatoria `gate-final` de `release` falló en tres comprobaciones que solo corren hacia `release`. Ninguna es un fallo de la aplicación:
  - faltaba `xmllint` en el runner;
  - el build de comprobación no encontraba los módulos `./fiscal/*`, que se cargan en tiempo de ejecución;
  - el registro D6 de trabajadores no encajaba en el perímetro P2.
- El arreglo de CI se fusionó en `main` en dos partes, con autorización:
  - Plopezm1990/Almacen#263: `xmllint`, módulos fiscales externos y perímetro P2.
  - Plopezm1990/Almacen#264: el número de contratos PGlite (29) sale del manifiesto.
- Con eso `gate-final` pasó en verde y Plopezm1990/Almacen#262 se fusionó en `release` (commit `220a4246`). Netlify publicó el despliegue `6b27666149c32a651838d3a4`.
- Comprobado después de publicar:
  - la web de producción sirve `fuente.js` idéntico a `release` (md5 `821bc058…`);
  - sirve los módulos `fiscal/qr/aeat-qr.mjs`, `fiscal/qr/qr-matrix.mjs` y `fiscal/verifactu/declaracion-responsable.mjs`, idénticos al repositorio;
  - la pantalla de entrada carga sin peticiones fallidas.
- Base de datos de producción, solo lectura:
  - interruptor apagado (`activo` falso, `solo_produccion` verdadero);
  - 0 obligados, 0 registros y 0 envíos;
  - cola de pg_net vacía;
  - el barrido `verifactu-prod-barrido`, 30 ejecuciones correctas en 30 minutos.
- La consola muestra un aviso de la política de seguridad (CSP) por un script en línea. Viene del panel que Netlify inyecta por su cuenta (`/.netlify/scripts/hud`), no de la aplicación: si se bloquea ese script, el aviso desaparece. No afecta al funcionamiento.
- Vuelta atrás: volver a publicar en Netlify el despliegue anterior `6b22eb90cc626b29082aa75b` (commit `75fd97b6`).


## 6. Después (no forma parte de este paso)

Lo hace el propietario cuando decida el primer negocio (decisión 3):

1. guardar el certificado del negocio como secreto (`VERIFACTU_PROD_CERT_PEM_<REF>` y `VERIFACTU_PROD_KEY_PEM_<REF>`);
2. firmar la declaración responsable de producción;
3. activar el negocio escribiendo su NIF;
4. encender el interruptor.

Desde ese momento, ese negocio genera registros, imprime el QR de la AEAT real y envía de forma automática. Los demás negocios siguen sin VERI*FACTU.

## 7. Cómo repetir el ensayo

1. Sacar la estructura de producción con lecturas (consulta `catalogo.sql` del ensayo de diciembre y las definiciones de las funciones).
2. Montar la copia con `gen.py`.
3. Aplicar los simulados de Vault, pg_net y pg_cron.
4. Ejecutar `python3 armar_paquete.py <huella_antes> <huella_despues>`.
5. Aplicar el paquete en la copia.

Las huellas se calculan con la consulta que llevan los candados del paquete.

### Paso 6 (20/12, primera parte)

- El propietario entró en producción con una cuenta de **Propietario de negocio** que no es la administradora de la plataforma. Fue a Configuración → Fiscalidad y AEAT de un local cuya entidad fiscal es simulada.
- La pantalla nueva pidió el estado de producción (`abc_verifactu_prod_estado_local`, respuesta 200). El servidor contestó `SIN_PERMISO`: esa cuenta no está en `private.plataforma_admins`. Por eso la tarjeta «VERI*FACTU · producción (AEAT real)» **no se mostró**, que es lo correcto: un propietario de negocio no ve ni toca producción.
- La pantalla fiscal de siempre (borrador, emisor, ámbito, asesoría) se ve igual que antes.
- Base de datos antes (13:54 UTC) y después (14:05 UTC), solo lectura:
  - interruptor apagado;
  - 0 eventos, 0 obligados, 0 registros, 0 envíos y 0 declaraciones;
  - cola y respuestas de pg_net vacías.
- Falta la segunda parte: entrar con la cuenta de **administrador de la plataforma** (hay una sola) y ver la tarjeta con «Envío real apagado». Después, el TPV.

### Paso 6 (20/12, segunda parte): hallazgo

- Con la cuenta de administrador de la plataforma, producción abre la **consola de la plataforma**: lista de empresas, «Dar de alta una empresa», «Desactivar» y «Añadir dueño». No aparece «Abrir mi aplicación».
- Motivo, comprobado solo leyendo: esa cuenta tiene perfil de Propietario activo, pero **ninguna membresía de empresa** (0). `plataforma-panel.js` solo ofrece «Abrir mi aplicación» si el administrador tiene empresas propias.
- Consecuencia: la tarjeta «VERI*FACTU · producción (AEAT real)» vive en Configuración → Fiscalidad y AEAT **de un local**. El único que puede verla (el administrador) no tiene ningún local al que entrar. Hoy no hay forma de manejar el interruptor de producción desde la pantalla. No hay riesgo, porque todo está apagado, pero sí falta una pieza antes del primer negocio real.
- En QA no se vio porque allí la cuenta de pruebas era a la vez administradora y dueña de una empresa.
- Arreglo recomendado, pendiente de decisión: llevar la sección VERI*FACTU de producción a la consola de la plataforma, dentro de cada empresa. No tocaría datos de negocios reales ni daría al administrador acceso a la operativa de ningún negocio. La alternativa, hacer al administrador miembro de un negocio, mezcla los papeles y no se recomienda.
- Producción sigue igual que en la foto inicial: interruptor apagado, sin negocios activados, sin registros y sin envíos.

### Paso 6 (20/12, tercera parte): sección en la consola

- El propietario eligió la consola («Sí, en la consola»). Hecho en la rama y aplicado en QA. Detalle en el apartado 8b de [D6_VERIFACTU_PROPIO_FASE6D_2026-12-19.md](../D6_VERIFACTU_PROPIO_FASE6D_2026-12-19.md).
- Para producción hacen falta, cada uno con autorización expresa:
  1. Aplicar la migración `20261220100000_abc_verifactu_f6d6_consola_plataforma.sql`. Solo crea `plataforma_listar_locales` y amplía la lectura de la declaración al administrador. No toca datos.
  2. PR de la rama a `main`.
  3. PR de `main` a `release`, que es lo que publica Netlify.
- Después, el propietario entra con el administrador, pulsa «VERI*FACTU · producción» en una empresa y comprueba que todo sale apagado.
- 20/12, con autorización («Autorizo migración y PR»), se aplicó la migración en producción como `abc_verifactu_f6d6_consola_plataforma`.
  - Antes, solo leyendo: existían `private.es_admin_plataforma()` y `public.locales`, y `plataforma_listar_locales` no existía. La lectura de la declaración tenía la misma huella que QA antes del cambio (`8683ebe4…`).
  - Después: las huellas son idénticas a QA (`plataforma_listar_locales` `415d7db7…`, `abc_verifactu_declaracion_leer` `361ff13c…`). Las dos son `security definer` con `search_path` vacío. `anon` no puede ejecutarlas. Sin sesión responden SIN_PERMISO. La cola de pg_net está vacía.
  - Abierta la PR de la rama a `main`, sin fusionar.
- 20/12, con autorización, se fusionaron la PR 265 (rama → `main`) y la PR 266 (`main` → `release`, commit `8669c971`). Todas sus comprobaciones pasaron, también `gate-final`.
  - Producción sirve `fuente.js`, `plataforma-panel.js` y `owner-bootstrap-prelock.js` idénticos a `release`.
  - La página de entrada carga sin errores de red. Solo sale el aviso de CSP del script que inyecta Netlify, ya conocido e inofensivo.
  - Base de datos de producción, solo leyendo:
    - interruptor apagado, con `solo_produccion` activo;
    - 0 negocios activados, 0 registros, 0 envíos, 0 declaraciones y 0 eventos;
    - cola de pg_net vacía.
  - Vuelta atrás: volver a publicar desde Netlify el despliegue del commit `220a4246`.
  - Falta: que el propietario entre con el administrador, pulse «VERI*FACTU · producción» en una empresa y compruebe que todo sale apagado.

### Paso 6 (20/12, cierre): comprobado con el administrador real

- El propietario entró en producción con la cuenta de administrador y abrió «VERI*FACTU · producción» en una empresa activa con un solo local. La sección cargó dentro de la consola y mostró:
  - envío real apagado;
  - declaración responsable de producción sin firmar;
  - entidad fiscal marcada como «Simulada (de pruebas)»;
  - negocio sin activar;
  - «¿Puede enviar ya?»: el envío real está apagado;
  - envío automático configurado;
  - 0 registros;
  - «Encender el envío real…» deshabilitado.
- La entidad de esa empresa es simulada, así que no se podría activar para producción. Es lo esperado: todavía no hay ningún negocio real (decisión 3).
- Base de datos de producción, solo leyendo, después de abrirla: interruptor apagado, 0 negocios activados, 0 registros, 0 envíos, 0 declaraciones, 0 eventos y cola de pg_net vacía. Abrir la sección no escribió nada.
- **Paso 6 terminado.** Lo siguiente, antes del primer negocio real, depende de la decisión 3:
  - firmar la declaración de producción;
  - el certificado del negocio;
  - activar el negocio y encender el interruptor.

### Datos fiscales reales (20/12, parte 7)

- Con autorización («Autorizo migración y PR»), se aplicó en producción la migración `abc_verifactu_f6d7_entidad_real`.
  - Antes, solo leyendo: la función no existía, el registro de cambios solo admitía cuatro tipos, había 0 eventos y 0 entidades reales.
  - Después:
    - los cuerpos de `abc_verifactu_nif_valido` (`0e6aebc5…`) y `abc_verifactu_prod_entidad_fiscal` (`0103b2af…`) son idénticos a QA y al repositorio;
    - `anon` no puede ejecutarlas y sin sesión responden SIN_PERMISO;
    - siguen 0 eventos y 0 entidades reales, con el interruptor apagado.
- Abierta la PR de la rama a `main`, sin fusionar.
- 20/12, con autorización, se fusionaron la PR 267 (rama → `main`) y la PR 268 (`main` → `release`, commit `c861ee0e`). Todas sus comprobaciones pasaron, también `gate-final`.
  - Producción sirve `fuente.js`, `plataforma-panel.js` y `owner-bootstrap-prelock.js` idénticos a `release`, y `fuente.js` ya incluye la función nueva.
  - La página de entrada carga sin errores de red. Solo sale el aviso de CSP de Netlify, ya conocido.
  - Base de datos de producción, solo leyendo: interruptor apagado; 0 entidades reales, 0 negocios activados, 0 registros, 0 envíos, 0 declaraciones y 0 eventos; cola de pg_net vacía.
  - Vuelta atrás: volver a publicar desde Netlify el despliegue del commit `8669c971`.

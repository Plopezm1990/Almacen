# Cierre de la Fase 1 · pruebas reales en QA-A2 · 12/12/2026

**Autorización:** el usuario autorizó la Fase 1 el 12/12/2026 («Autorizo la fase 1»). Pidió además que las pruebas se hicieran sin su intervención («inicia sesión y conéctate tú directamente»).

**Dónde.** Proyecto de QA `qjqorixtkilwsndqayyx`, empresa `QA-EMP-A`, local **QA-A2** («Local recuperado»). Se usó la vista previa `deploy-preview-245` (head de #245), que apunta a QA, con un navegador Chromium sin interfaz (Playwright). **QA-A1 no se tocó**: al terminar no tiene cuentas, sesiones ni efectos creados el 12/12. **Producción** solo recibió consultas `SELECT` para comparar. No se usó `db push`, `migration repair` ni ninguna reaplicación.

## 1. Resultado en una frase

**Las correcciones que faltaba probar funcionan en la pantalla con cargos reales: 9 pruebas superadas, 2 superadas con un límite que queda (H-32 y H-33) y 2 pendientes de un Propietario (H-39 y H-44).** Además aparecen seis hallazgos nuevos. El más serio es **F1-06**: cada pedido enviado, también en la venta rápida, deja un efecto de cocina que nadie procesa, y **la sesión de caja no se puede cerrar del todo**.

## 2. Cuentas y preparación (ya deshecha)

Se usaron tres cuentas de prueba de QA **sin ningún vínculo con QA-A1**. Las cuentas `qa-aud-*` no se podían mover a QA-A2 sin tocar empleados de QA-A1 (`membresia_incompatible_con_empleado_vinculado`), y ese intento se deshizo dentro de su transacción.

| Cuenta | Cargo en la prueba | Preparación | Estado final |
|---|---|---|---|
| `operator.a1@qa.invalid` | Cajero/a | Membresía 2 movida de QA-A1 (inactiva) a QA-A2 activa; empleado `qaf1cajero20261212` | Membresía 2 de vuelta a QA-A1 e **inactiva** |
| `operator.a2@qa.invalid` | Encargado/a | Membresía 3 (QA-A2) activada; empleado `qaf1encargado20261212` | Membresía 3 **inactiva** |
| `inactive@qa.invalid` | Camarero/a | Membresía 5 («Básico», sin local) pasada a Camarero/a en QA-A2 y activada; perfil activado; empleado `qaf1camarero20261212` | Membresía 5 **inactiva**; perfil inactivo. **Única diferencia:** sigue como Camarero/a en QA-A2, porque «Básico» es un rol retirado y el guard `abc_cfg5_guard_rol_retirado` no deja volver a ponerlo |

- **Empleados de la fase.** Los tres empleados `qaf1*` (con `datos.origen = fase1_tpv_20261212`) quedan **inactivos, con fecha de baja**. Se conservan por trazabilidad, porque cuentas y ventas los nombran.
- **Perfiles.** Los perfiles vuelven a no tener empleado vinculado.
- **Contraseñas.** Para entrar se pusieron contraseñas nuevas, y al terminar se sustituyeron por **contraseñas aleatorias que no se guardaron en ningún sitio**. Las originales no se podían conservar.
- **Rastro.** Ninguna contraseña figura en este documento, en el repositorio ni en la conversación. Los archivos temporales con contraseñas y sesiones del navegador se borraron.
- **Cuenta Propietario no usada.** No se usó ninguna cuenta Propietario. Para H-39 y H-44 hacía falta una, y cambiar la credencial de una cuenta Propietario existente no entraba en lo autorizado (ver §5).

## 3. Resultados

| Id | Qué se probó | Resultado | Evidencia |
|---|---|---|---|
| H-37 | Venta rápida en efectivo cobrada por el Cajero/a | **Superada** | «Venta rápida completada · PAGADA · Total €0,99 · efectivo · cambio €0,00». En la base: cuenta `e0f8b3ae…` CERRADA, pedido CERRADO, línea SERVIDA, venta fiscal `a1f23bbd…` **CERRADA y sellada** (`locked_at`), checkout `d8c1bb4e…`, entrada de caja de 0,99 € en la sesión |
| Dos terminales | Segundo terminal en la misma sesión | **Superada** | «Cocina y comandas → gestión avanzada → Vincular terminal» (`abc_vincular_terminal_caja` 200). El terminal «QA PR244» queda como auxiliar y cobra en la misma sesión (la entrada de caja lleva su `terminal_id`). Sin sesión en el terminal elegido, el TPV avisa: «Este terminal no tiene una sesión de caja abierta» |
| H-34 | «Anular venta» según el cargo | **Superada** | Cajero/a y Camarero/a: el detalle de la venta **no muestra el botón** y avisa «Solo el Propietario y el Encargado pueden anular una venta». Contraprueba: el Encargado/a sí ve «Anular venta» (no se pulsó) |
| H-41 | Mensaje del Camarero/a en «Buscar cuentas abiertas» | **Superada** | «Tu cargo no puede ver la lista de cuentas abiertas de este local. Las mesas con cuenta se abren desde «Sala y mesas»» (servidor: `abc_caja_no_autorizado`) |
| H-36 | Cambio de la contraseña inicial | **Superada** | Con la cuenta marcada (`private.plataforma_marcar_password_pendiente`) aparece «L&A SUITE · PRIMER ACCESO · Elige tu contraseña». Al guardar se entra, la marca desaparece (disparador `plataforma_password_cambiada_trg`) y un acceso limpio con la contraseña nueva funciona |
| H-03 | Escáner, F2 y F9 con una capa abierta (modo caja) | **Superada** | Capas «Terminal» y «Ventas del día»: `role="dialog"` y `aria-modal="true"`. El foco entra en la capa. F2, F9 y un «escaneo» de «Agua 50 cl» **no añaden nada** a la cuenta. El tabulador no sale de la capa. Escape la cierra y devuelve el foco al botón que la abrió. Matiz: «escaneo + Intro» pulsa el botón enfocado («‹ Volver al pedido») y cierra la capa, sin añadir producto |
| H-49 | Cancelar el último pedido con un cobro preparado y sin dinero, desde la pantalla | **Superada** | Corte de red **solo** en `abc_iniciar_cobro` tras `abc_preparar_checkout_cuenta`, que deja el checkout `6b6807a2…` con 0 pagos. El Encargado/a retoma la cuenta y cancela (`abc_cancelar_pedido` 200). Resultado: cuenta `c7f3ab2c…` **CERRADA**, checkout **CANCELADO**, pedido CANCELADO, venta fiscal provisional `b8a92b82…` **CANCELADA**. El Cajero/a no puede cancelar el pedido completo (ver F1-05) |
| H-43 | Aviso de líneas en borrador en el descuento | **Superada** | «Esta cuenta tiene 1 producto en borrador (sin enviar). El servidor no aplica descuentos mientras haya productos en borrador: envía o cancela el pedido antes» (`data-descuento-borrador`) |
| H-32 | Mensaje sin red (corte real: navegador sin conexión) | **Superada** (mensaje) / **parcial** (tiempo) | El mensaje aparece a los **7,2 s**: «Sin conexión con el servidor. No se pudo confirmar la operación: cuando vuelva la red, actualiza la pantalla y comprueba antes de repetirla». Antes eran unos 15 s y un «TypeError». Al volver la red, el reintento cobra **una sola vez**: una venta, una cuenta y una entrada de caja. Acortar más la espera sigue en la Fase 3 |
| H-46 | Cambiar de usuario con pendientes locales | **Superada** | Cajero/a con un pendiente local de «productos» → cerrar sesión → Encargado/a: **no aparece «Instalación bloqueada»** y el panel abre en unos 7,5 s. Pero el pendiente del Cajero/a **sobrevive al cierre de sesión** y se resuelve con el usuario siguiente. Sin cambio de datos (catálogo de 40 productos intacto, última escritura el 21/11). Es la raíz que H-19 deja abierta |
| H-33 | Las llamadas Edge en una vista previa | **Superada por configuración** / **parcial** | En la vista previa, `window.NUBE_URL` es QA. Las tres menciones a producción del código servido son la propia barrera, el valor por defecto (sustituido) y el cambio explícito QA/producción del alta de empleados. Una llamada a producción desde la vista previa queda **bloqueada** (`QA_BLOCKED_PRODUCTION_SUPABASE`). En toda la sesión el navegador solo habló con la vista previa, las fuentes y QA. Las cinco funciones (`enviar-notificacion`, `importar-albaran`, `entrevista-personal`, `importar-nomina` y `prefiltro-candidato`) **existen en QA**. **No se ejecutaron una a una**: envían notificaciones o consumen análisis de documentos |
| H-39 | Avisos de la pantalla de políticas de descuento | **Pendiente** | Necesita un Propietario/a: el Encargado/a no tiene Configuración. La política de QA-A2 (Encargado/a: máximo 0 %, puede solicitar y puede escalar) es la combinación que el aviso debe señalar |
| H-44 | «Reintentar aplicación» tras la aprobación | **Pendiente** | Necesita un Propietario/a que apruebe, y una política del Encargado/a con máximo mayor que 0 % |

**Cierre de la sesión de caja.** El Encargado/a la llevó a **cierre provisional**: esperado 51,98 € (fondo de 50 € más dos cobros de 0,99 €), contado 51,98 € y diferencia 0,00 € (ensayo C12). El cierre definitivo queda **bloqueado por F1-06**, así que la sesión `e47042fe…` se queda en `CIERRE_PROVISIONAL`.

## 4. Hallazgos nuevos

| Id | Gravedad | Qué pasa | Evidencia | En producción |
|---|---|---|---|---|
| **F1-06** | **P1** | Cada pedido enviado crea un efecto `KITCHEN_COMANDA`, y cada cancelación uno `KITCHEN_COMANDA_CANCELACION`, en estado PENDIENTE. **También la venta rápida**, que se presenta como «sin mesas ni cocina». Ni la aplicación ni ninguna función Edge del repositorio los procesan (`abc_reclamar_efectos_cocina` y `abc_confirmar_entrega_comanda` no tienen quien las llame). `private.abc_c04_bloqueos_cierre` cuenta los efectos pendientes de **todo el local**, no de la sesión. Resultado: **ninguna sesión que haya enviado un pedido puede cerrarse del todo**, y una comanda antigua bloquea el cierre de cualquier sesión posterior. El mensaje despista: «Hay efectos pendientes del proveedor (por ejemplo, un reembolso de tarjeta sin resolver)» | 5 efectos PENDIENTE en QA-A2 creados por esta fase (venta rápida de las 14:38, pedidos de las 14:59 y 15:07, y dos cancelaciones). QA-A1 tiene 11 + 6 de noviembre. Ensayo C12: `BLOQUEADO` con el efectivo cuadrado | Hoy no hay ningún efecto en producción y solo hay una sesión, CERRADA_FINAL el 29/10: **todavía no ha mordido**, pero lo hará con el primer pedido |
| F1-01 | P2 | Un usuario limitado a un local recibe el catálogo filtrado (15 productos de QA-A2). Al sincronizar el stock del servidor, el navegador intenta guardar esa lista parcial como si fuera el catálogo completo de la empresa (`abc_productos_guardar_lista` con `p_base` 40 y `p_nuevo` 15). El servidor lo rechaza (`abc_productos_borrado_fisico_no_admitido`), así que **no se pierde nada**. Pero el Cajero/a y el Camarero/a ven un aviso rojo fijo y «Subiendo 1…» sin fin. **En modo caja ese aviso tapa la barra superior** («Salir del modo caja», «Ventas del día», «Terminal») y el menú de perfil, con el cierre de sesión, hasta cerrarlo con ✕ | Cuerpo de la petición capturado. Única diferencia real: el stock de «Agua» (160 → 156), espejo del servidor | Producción tiene una empresa con un solo local: no se manifiesta hasta que haya un segundo local |
| F1-02 | P3 (datos de QA) | El terminal sembrado «QA terminal A2» tiene un identificador escrito a mano (`c0000000-…-a2`) que no es un UUID estándar. El servidor lo acepta, pero el navegador bloquea la cuenta: «El contexto guardado de la cuenta o el pedido no es válido» (`uuidPersistidoA02` exige versión 1–5) | Primer intento de H-37: cuenta, pedido y línea creados (200) y luego bloqueados en el navegador; el cobro se completó después desde el otro terminal, recuperando la misma cuenta | El único terminal de producción y todas sus sesiones tienen UUID estándar |
| F1-03 | Informativo | `abc_preparar_ticket_fiscal_qa` responde 400 `qr_fiscal_qa_only` en QA-A2: el simulador de QR fiscal solo opera en QA-A1. Por eso las ventas de QA-A2 no tienen documento con QR | Respuesta del servidor en cada carga del TPV | La función no existe en producción |
| F1-04 | P3 | Textos internos a la vista del Cajero/a: «A02/A04 han persistido cuenta, pedido y líneas…», «A05 ha confirmado…», «B05: el importe restante…», «Aplica límites A09». También «Responsable: Usuario …037b034e» (un trozo de identificador en vez del nombre), y el aviso «Este dispositivo todavía no tiene un terminal TPV asignado…» sigue visible tras elegir terminal hasta recargar | Pantalla de Sala con el Cajero/a | Mismo código |
| F1-05 | P3 | «Cancelar pedido» aparece visible y habilitado para el Cajero/a, que no tiene permiso. El aviso («Tu perfil no tiene permiso para cancelar el pedido completo») llega al pulsar. Es el mismo patrón que H-34 | Prueba de H-49 | Mismo código |

## 5. Lo que queda y por qué

| Pendiente | Qué necesita |
|---|---|
| H-39 y H-44 | Una sesión de Propietario/a en QA-EMP-A. Las cuentas Propietario de QA son la tuya personal (con segundo factor), `owner.a` (inactiva, con factor) y `pm07.smoke@qa.invalid` (sin factor, quizá usada por pruebas automáticas). No se tocó ninguna credencial de Propietario. Opciones: que entres tú con tu cuenta, o que autorices expresamente usar `pm07.smoke` restaurando después su contraseña original |
| Cierre definitivo de la sesión `e47042fe…` | Resolver F1-06. Mientras tanto se queda en cierre provisional |
| H-33, llamada a llamada | Ejecutar cada función Edge en QA tiene efectos (notificaciones, análisis de documentos). Si se quiere, en una prueba aparte con datos preparados |
| H-32, tiempo de espera | Fase 3 |

## 6. Siguiente paso propuesto

1. **F1-06 antes de usar el TPV en producción.** Hay dos caminos y la decisión es tuya: que la venta rápida no genere comanda de cocina y el cierre solo mire los efectos de su sesión, o poner en marcha el trabajador de cocina que confirme las comandas. Se puede preparar como migración con contrato, como P1 y P2.
2. **F1-01**: el cliente debe guardar el catálogo completo, o no guardar el catálogo cuando solo cambia el stock que ya manda el servidor; y el aviso no debe tapar la barra del modo caja.
3. H-39 y H-44 con un Propietario/a, cuando lo decidas.

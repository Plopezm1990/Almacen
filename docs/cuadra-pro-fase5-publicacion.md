# CUADRA PRO · Fase 5: publicación transaccional

Estado: hecha en el código (02/01/2027). Nada de esto está aplicado en QA ni en producción.
Se prueba en PostgreSQL desechable y en PGlite, con datos inventados.

## Qué pide el traspaso

- «Crear `cp_publicar_cuadrante` con revisión esperada e idempotencia. Debe rechazar cualquier
  regla obligatoria pendiente, cambiar el puntero publicado en una transacción y auditar
  actor/fecha.»
- «Notificar a trabajadores solo después de publicación; definir cómo se gestionan
  modificaciones posteriores.»
- «Solo versión validada y aprobada aparece a empleados.»
- Diseño inicial: «La publicación y la regeneración requieren validación y aprobación del
  encargado.»

## Decisiones

1. **Quién publica.** El Encargado del local o el Propietario (el mismo permiso que guardar un
   borrador: `private.pm11_puede_mutar_personal`). Un camarero o alguien de otra empresa no puede.
2. **Qué se publica.** Solo la versión actual del cuadrante, con la revisión que el encargado
   tiene en pantalla. Si alguien guardó otra versión entre medias, se rechaza
   (`cuadra_revision_desactualizada`).
3. **Se vuelve a comprobar al publicar.** La función llama a `private.cp_validar_version` con los
   datos de ese momento (disponibilidad, ausencias, contratos, reglas confirmadas). Si
   `validoParaPublicar` no es verdadero, **no publica**: devuelve `publicado: false` con la
   comprobación nueva y la guarda en la versión, para que la pantalla diga qué falta.
   La comprobación que se guardó al crear el borrador no basta.
4. **Una sola transacción.** En la misma transacción: la versión pasa a `publicada`, la que
   estaba publicada antes pasa a `archivada`, el cuadrante apunta a la nueva
   (`version_publicada_id`, `publicado_at`, `publicado_por`), se guarda el registro de la
   publicación y se crean los avisos. Si algo falla, no cambia nada.
   Un índice único impide que un cuadrante tenga dos versiones publicadas.
5. **Idempotencia.** Cada intento lleva un `operation_id`. Si llega dos veces (doble clic, red
   que reintenta), la segunda devuelve el mismo resultado sin publicar otra vez
   (`idempotente: true`). El mismo `operation_id` para otro cuadrante se rechaza
   (`cuadra_operacion_reutilizada`).
6. **Auditoría.** Tabla `cp_publicaciones`: quién, cuándo, qué versión, cuál sustituye, la
   comprobación usada y cuántos avisos se crearon. No se puede leer ni escribir directamente.
7. **Cambios después de publicar.** Se puede seguir guardando borradores sobre un cuadrante
   publicado. El equipo sigue viendo la versión publicada hasta que se publique otra.
   Las comprobaciones que miran turnos publicados de otros cuadrantes (solapes, descansos)
   usan siempre `version_publicada_id`, no la versión más reciente.
   No hay «retirar publicación»: un cuadrante publicado se corrige publicando otra versión,
   para que nadie se quede sin turnos sin aviso.
8. **Avisos al equipo, solo después de publicar.** Tabla `cp_avisos_cuadrante`, escrita en la
   transacción de publicar:
   - primera publicación: un aviso «publicado» para cada persona con algún día en el cuadrante;
   - nueva publicación: un aviso «modificado» solo para quien cambia algo (estado, horas, puesto),
     incluida la persona que desaparece del cuadrante.
   La persona ve sus avisos sin leer en «Mi cuadrante» y los marca como leídos. Solo ve los
   suyos. El envío al móvil (notificación push) queda para la fase 9 (móvil/PWA); los avisos
   ya quedan guardados para entonces.

## Funciones

| Función | Quién | Qué hace |
|---|---|---|
| `cp_publicar_cuadrante(empresa, local, cuadrante, revisión, operation_id)` | Encargado del local, Propietario | Publica la versión actual si el servidor la da por válida |
| `cp_leer_cuadrante` (se amplía) | Quien ve Personal | Añade `versionEstado`, `versionPublicada` y `publicadoAt` |
| `cp_guardar_borrador` (se amplía) | Igual que antes | Admite cuadrantes publicados; devuelve el estado real del cuadrante |
| `cp_aceptar_propuesta` (se amplía) | Igual que antes | Admite propuestas sobre un cuadrante publicado |
| `cp_leer_mi_cuadrante_publicado` (se amplía) | La persona | Añade sus avisos sin leer |
| `cp_marcar_avisos_cuadrante_leidos(ids)` | La persona | Marca como leídos solo avisos suyos |

## Entregas

- **5A · Servidor.** Migración `20261230230000_cuadra_pro_publicacion.sql`, prueba
  `tests/cuadra-pro-db/publicacion-fase5.sql` (PostgreSQL) y su PGlite. Primero en rojo.
- **5B · API.** Cambio de plan (02/01/2027): no hay ruta nueva. «Mi cuadrante» ya lee por la API y
  recibe los avisos tal cual; marcarlos como leídos va directo a `cp_marcar_avisos_cuadrante_leidos`
  con la sesión de la persona, igual que las solicitudes de ausencia de la fase 3. Así no hay dos
  caminos con la misma comprobación de permisos. Una prueba pytest fija que los avisos pasan sin
  cambios y que no existe la ruta `/v1/mi-cuadrante/avisos`.
- **5C · Pantalla.** Botón «Publicar» que solo funciona con la comprobación del servidor en verde,
  con confirmación; estado «Publicada» con fecha; aviso de borrador pendiente sobre una versión
  publicada; avisos en «Mi cuadrante». jsdom y Chromium a 1440, 820 y 390 px.
- **5D · Cierre.** F7, manifiesto, documentos, batería completa y push.

## Resultado de 5A (02/01/2027)

Solo código y pruebas. No se ha tocado QA, producción ni Netlify.

- `supabase/migrations/20261230230000_cuadra_pro_publicacion.sql`: tablas `cp_publicaciones` y
  `cp_avisos_cuadrante` (sin acceso directo desde el navegador), índice que impide dos versiones
  publicadas del mismo cuadrante, `cp_publicar_cuadrante`, lectura ampliada y
  `cp_marcar_avisos_cuadrante_leidos`.
- Cambios en su sitio en las migraciones 190000, 200000 y 220000 (paquete sin aplicar): se puede
  guardar y aceptar sobre un cuadrante publicado, y las comprobaciones de otros periodos miran la
  versión publicada de verdad (`version_publicada_id`), no la más reciente.
- `tests/cuadra-pro-db/publicacion-fase5.sql`: 32 casos en PostgreSQL 17 desechable y en PGlite
  (`cuadra-pro-publicacion-pglite-contract.mjs`). Rojo comprobado primero.
- `tests/cuadra-pro-db/publicacion-concurrente.sql`: 7 casos con dos conexiones reales (solo
  PostgreSQL): dos personas publican a la vez y solo queda una publicación; el doble clic con la
  misma operación devuelve el mismo resultado.
- Roturas a propósito detectadas: publicar sin volver a comprobar, sin idempotencia, avisar a
  todos en cada publicación, comprobar con la versión más reciente en lugar de la publicada,
  marcar avisos de otra persona y no archivar la versión anterior.

## Resultado de 5C (02/01/2027)

Solo código y pruebas. No se ha tocado QA, producción ni Netlify.

- **Publicar.** En la semana, el botón «Publicar cuadrante» solo se puede usar cuando la última
  comprobación no tiene problemas rojos ni comprobaciones pendientes. Abre una confirmación
  («Publicar la versión N» o «Volver sin publicar») con el foco en el botón de publicar. La llamada
  lleva una operación única; si se corta la red, el reintento usa la misma y el servidor no publica
  dos veces. Si al volver a comprobar el servidor encuentra problemas, no publica y los enseña.
- **Estado.** La insignia dice «Publicada vN» o «Borrador vN». Con la versión publicada se ve la
  fecha y la hora y que el equipo la ve en «Mi cuadrante». Con un borrador nuevo encima, la pantalla
  dice qué versión sigue viendo el equipo y que al publicar solo se avisará a quien tenga cambios.
  Se puede seguir editando y guardando después de publicar.
- **Mi cuadrante.** Sección «Avisos de tu cuadrante» con cada aviso sin leer, «Ver esa semana»,
  «Marcar como leído» y, con más de uno, «Marcar todos como leídos». Si falla, lo dice y los avisos
  siguen ahí.
- `tests/cuadra-pro/p5-publicacion-pantalla-runtime.mjs`: la pantalla en jsdom con un cliente falso
  y datos inventados (32 comprobaciones en rojo antes del cambio).
- Chromium a 1440, 820 y 390 px con un cliente falso: publicar con el teclado, foco en la
  confirmación, marcar un aviso, sin errores en la consola y sin desbordes. En el móvil, «Marcar
  todos como leídos» baja bajo el título para no partirse.
- axe encuentra dos fallos de contraste que ya había antes de esta fase: la letra de 9 px dentro de
  las celdas de la semana y la nota del pie. Quedan para la fase 9 (móvil).
- `CUADRA_PRO_VERSION_P1` pasa a `p5c-20270102` (fuente y espejo).

## Para aplicarla

La migración `20261230230000_cuadra_pro_publicacion.sql` va después de la de descansos
(`20261230220000`) y usa el validador de las fases 2 a 4. Se aplicará con el resto del paquete y con
permiso del propietario, después de la comprobación previa P1.3.


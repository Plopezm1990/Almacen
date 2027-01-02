# CUADRA PRO · Fase 7: historial y exportaciones

Estado: en curso (02/01/2027). Nada de esto está aplicado en QA ni en producción.

## Qué pide el traspaso

- Historial y auditoría de cambios del cuadrante.
- Exportación en PDF, Excel, CSV, PNG e ICS, en A4 y A3, con vista del equipo y vista individual.
- Protección de la información sensible.

## Lo que ya existe

- Cada vez que se guarda un cuadrante se crea una versión nueva (`cp_versiones`, con número,
  estado, origen, fecha y quién la creó). Las asignaciones y tramos de cada versión se conservan.
- Cada publicación queda en `cp_publicaciones` (versión, anterior, quién, cuándo y avisos).
- No hay ninguna función para leer ese historial ni para comparar dos versiones.
- No hay ninguna exportación en CUADRA PRO. La Suite tiene exportaciones propias en otras
  pantallas, pero CUADRA PRO se carga en un marco que solo lee `/cuadra-pro/app.js` y sus hojas de
  estilo; no puede usar las librerías de La Suite.
- La CSP permite descargar con `blob:` e imágenes `data:`/`blob:`. El marco no tiene `sandbox`, así
  que se puede descargar e imprimir desde dentro.

## Decisiones

1. **El historial sale de lo que ya se guarda.** No se crea otra copia: las versiones y las
   publicaciones ya son el registro. Solo se añaden funciones de lectura.
2. **Quién lo hizo, sin correos.** Se muestra el nombre del perfil de La Suite; si no lo tiene, el
   nombre de su ficha; si tampoco, su cargo en la empresa; y si no, «Otra persona». Nunca el correo
   ni el identificador.
3. **Comparar dos versiones en el servidor.** Por persona y día: nuevo, quitado o cambiado, con
   el antes y el después en la hora del local. Un día sin asignación cuenta como libre.
4. **Las exportaciones se generan en el navegador** con los datos que la persona ya puede ver. No
   se usan librerías de fuera ni servicios externos. Formatos:
   - **CSV** (separado por punto y coma, UTF-8 con BOM, como lo abre Excel en España).
   - **Excel** (`.xlsx` real, una hoja, generado sin librerías).
   - **PDF**: imprimir con el diálogo del navegador («Guardar como PDF»), en A4 o A3 apaisado.
   - **PNG**: imagen de la semana dibujada en un lienzo.
   - **ICS**: calendario con los turnos publicados de la propia persona, desde «Mi cuadrante».
5. **Información sensible.** La vista del equipo se puede colgar en la pared, así que:
   - baja y ausencia salen como «No disponible»; vacaciones, formación y libre sí se nombran;
   - no salen comentarios, contratos, identificadores ni datos de fichaje;
   - las horas por persona solo salen si se marca «Incluir horas por persona».
   La vista individual (una persona o «Mi cuadrante») muestra su propio tipo de ausencia.
6. **Celdas seguras en CSV y Excel.** Un texto que empiece por `=`, `+`, `-`, `@`, tabulador o
   retorno se escribe precedido de un apóstrofo para que la hoja de cálculo no lo ejecute como
   fórmula.
7. **Borradores marcados.** Se puede exportar un borrador, pero el título y el nombre del fichero
   dicen «BORRADOR (sin publicar)».
8. **Registro de exportaciones del equipo.** Antes de descargar la vista del equipo o de una
   persona, el servidor anota quién, cuándo, qué versión y en qué formato
   (`cp_registrar_exportacion`). Si no se puede anotar, no se descarga. Es un registro, no un
   candado: quien ya ve los datos en pantalla podría copiarlos. «Mi cuadrante» no se anota
   porque son los datos de la propia persona.
9. **Permisos.** Leer el historial, comparar y exportar el equipo: quien ve Personal del local
   (`pm11_puede_ver_personal`).

## Funciones

| Función | Quién | Qué hace |
|---|---|---|
| `cp_leer_historial_cuadrante(empresa, local, cuadrante)` | Quien ve Personal | Versiones (número, estado, origen, fecha, autor, recuentos y resultado de la comprobación), publicaciones y últimas exportaciones |
| `cp_comparar_versiones(empresa, local, cuadrante, desde, hasta)` | Quien ve Personal | Cambios por persona y día entre dos versiones del mismo cuadrante |
| `cp_registrar_exportacion(empresa, local, cuadrante, número, formato, vista)` | Quien ve Personal | Anota la exportación antes de descargarla |

## Entregas

- **7A · Historial (servidor).** Migración `20261230250000_cuadra_pro_historial.sql`, prueba
  `tests/cuadra-pro-db/historial-fase7.sql` (PostgreSQL) y su PGlite. Primero en rojo.
- **7B · Exportaciones del equipo (pantalla).** CSV, Excel, PDF (A4/A3), PNG y vista de una
  persona, con las reglas de información sensible. jsdom.
- **7C · Historial (pantalla).** Lista de versiones y publicaciones, comparar dos versiones y
  exportaciones anotadas.
- **7D · Mi cuadrante.** ICS y PDF de los propios turnos publicados.
- **7E · Cierre.** Chromium a 1440, 820 y 390 px, F7, manifiesto, documentos, batería y push.

## Resultado de 7A

- Migración `20261230250000_cuadra_pro_historial.sql`: tabla `cp_exportaciones` (RLS sin
  políticas, sin acceso directo) y las tres funciones de la tabla de arriba. Exige la fase 6.
- Prueba `tests/cuadra-pro-db/historial-fase7.sql`, 53 casos (T, U y V), en PGlite
  (`cuadra-pro-historial-pglite-contract.mjs`) y en PostgreSQL 17 real (397 casos en total).
- Roturas a propósito detectadas: tipo «nuevo», filtro de días iguales, límite de 50
  exportaciones, persona fuera de la versión, autor sin registrar y hora del local.

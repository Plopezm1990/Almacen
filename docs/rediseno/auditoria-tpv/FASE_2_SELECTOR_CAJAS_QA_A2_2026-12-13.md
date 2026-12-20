# Fase 2: selector de caja con varias cajas, en ordenador, tablet y móvil (QA-A2, 13/12/2026)

**Autorización del propietario:** «Autorizo la Fase 2 en QA-A2» y después «quiero que Claude lo haga todo… QA es de pruebas» (13/12/2026).
**Entorno:** vista previa del PR #245 (`deploy-preview-245`), que se conecta sola al proyecto QA `qjqorixtkilwsndqayyx`; se comprobó dentro del navegador que el cliente apuntaba a QA.
Producción no se ha tocado. **QA-A1 no se ha tocado**: su sesión `42a7063b` sigue en CIERRE_PROVISIONAL, como estaba.
**Modelo:** el de esta sesión (`claude-opus-5-5`).

## Cómo se entró, sin contraseñas a la vista

- **Cuenta usada:** `pm07.smoke@qa.invalid`, Propietario de QA-EMP-A con acceso a todos los locales. Ninguna prueba automática ni flujo de CI usa su contraseña.
- **Contraseña temporal:** se generó al azar en el contenedor. A QA solo se envió su huella (bcrypt). La contraseña no se ha escrito en el chat ni en ningún documento.
- **Al terminar:** la cuenta quedó con otra contraseña al azar que nadie conoce, y se borraron los archivos temporales de acceso.
- **Navegador:** Chromium automático (Playwright) con anchos de ventana de 1440, 1024 y 390 px. Las capturas están a doble resolución.

## Pasos y resultados

| Paso | Qué se hizo | Resultado |
|---|---|---|
| 0 | Cambiar el local activo a QA-A2 («Local recuperado») | OK. Se mantiene al recargar. Antes de cada acción se comprobó que el local era A2 |
| 1 | Configuración → Terminales y cajas: crear «QA Fase2 caja temporal», con motivo | OK (`f6.cfg.caja-fisica.63550335…`). Las cajas B y C del día 10 no se pueden reactivar desde la pantalla porque esta solo lista las activas |
| 2 | Arqueo → «Apertura de sesión de caja», con A2 ocupada | **PASS en 1440, 1024 y 390 px**: «QA caja A2 · cierre provisional» no se puede elegir; la temporal sale «disponible»; «Abrir sesión de caja» está desactivado sin elección y se activa al elegir la temporal; sin desplazamiento horizontal (`scrollWidth` = ancho de ventana). No se abrió ninguna sesión |
| 3 | Cerrar la sesión `e47042fe` (A2, del 12/12) | **CERRADA_FINAL** a las 10:44:36 UTC. Ensayo C12 «APTO_CIERRE»: efectivo esperado 51,98 €, contado 51,98 €, diferencia 0,00 € |
| 4 | Selector con las dos cajas libres | **PASS en 1440, 1024 y 390 px**: las dos «disponible», ninguna elegida, «Abrir» desactivado, sin desplazamiento horizontal |
| 5 | Desactivar la caja temporal, con motivo | OK (`f6.cfg.caja-fisica.9d7a63ef…`). Activa solo «QA caja A2» |

**Capturas:** [`evidencias/fase2-selector-cajas-2026-12-13/`](evidencias/fase2-selector-cajas-2026-12-13/).
- Los archivos `1-*` son del paso 2: `inicial` es la lista sin elegir y `elegida` es con la caja temporal elegida.
- Los archivos `2-*` son del paso 4.
- Los archivos `3-*` son del cierre.

El desplegable abierto es un control nativo del navegador y no sale en las capturas. Las opciones y si se pueden elegir se leyeron del propio documento, y figuran en la tabla.

## Lo que hizo falta para cerrar la sesión (y los hallazgos que deja)

1. **Terminal del navegador.** La sesión estaba ligada al terminal «QA PR244 terminal válido 20261210», que no tenía ningún dispositivo vinculado. Desde el TPV («Terminal de este navegador» → «Usar este terminal») se asignó a este navegador. En las vistas previas, esa asignación solo dura mientras la pestaña está abierta.
2. **Hallazgo F2-01 (texto engañoso).** Sin terminal asignado, la pantalla de cierre dice «Cierre de sesión de caja · ABIERTA», aunque la sesión real estaba en CIERRE_PROVISIONAL. Debería decir que no se conoce el estado, como ya hace el arqueo («No se ha podido confirmar el estado de la sesión desde este terminal»).
   - **Corregido el 13/12:** la cabecera solo muestra el estado cuando el servidor lo ha confirmado (o lo ha cambiado una acción de cierre); si no, dice «Cierre de sesión de caja · estado sin confirmar desde este terminal». Prueba de pantalla `tests/cfg/h38b-h24-ui-runtime.mjs`, casos F2-01a a F2-01c.
3. **Primer ensayo C12: BLOQUEADO.** El motivo mostrado fue «efectos pendientes del proveedor (por ejemplo, un reembolso de tarjeta sin resolver)».
   - En realidad eran **5 efectos de cocina** (3 comandas y 2 cancelaciones) que quedaron PENDIENTE desde las pruebas del 12/12.
   - QA no tiene ningún trabajador de cocina que los procese. Sus funciones de servidor son solo `c07d-worker-qa` y `qa-card-worker`.
4. **Hallazgo F2-02 (texto engañoso).** El aviso del bloqueo habla de «proveedor» y de «reembolso de tarjeta» cuando el bloqueo es de cocina. Debería nombrar el tipo real del efecto.
   - **Corregido el 13/12:** desde la migración de cocina (F2-03), este bloqueo solo lo producen efectos `PROVIDER_COBRO` y `PROVIDER_REEMBOLSO`. El texto pasa a ser «Hay un cobro o un reembolso con tarjeta pendiente de respuesta del proveedor de pagos.» Casos C1, C3 y F2-02a de la misma prueba.
5. **Hallazgo F2-03 (riesgo de producto; a decidir).** `abc_c04_bloqueos_cierre` bloquea el cierre si existe **cualquier** efecto pendiente del **local**: de cocina, de otra sesión o de otro día.
   - Si en producción se envían comandas a cocina sin un trabajador que las complete, **ninguna caja de ese local podrá cerrarse**.
   - Hoy producción no tiene ningún efecto (consulta de solo lectura: 0 filas), así que aún no ha ocurrido.
   - Decisión pendiente (D-F2-03): o se pone en marcha el trabajador o la pantalla de cocina que complete los efectos, o el cierre solo bloquea por efectos de cobro o reembolso de esa sesión.
6. **Limpieza de QA-A2.**
   - La ayuda de QA `abc_qa_compensar_efecto_cierre` solo admite QA-A1 (lo tiene fijado en el código) y no se ha ampliado.
   - Los 5 efectos se pasaron a ABANDONADO con la función del propio sistema `private.abc_abandonar_efecto_dedupe`, dentro de un bloque con guardas: solo esos 5 identificadores, de QA-A2, en estado PENDIENTE y de tipo cocina. El motivo quedó escrito en `last_error` (`kind = QA_LIMPIEZA_FASE2`).
   - QA-A1 sigue igual: 59 efectos abandonados y 17 pendientes, los mismos que antes.
   - Tras la limpieza, el ensayo C12 dio APTO_CIERRE y se finalizó el cierre desde la pantalla.

## Estado final de QA-A2

- Cajas: «QA caja A2» activa. «QA Fase2 caja temporal», «QA PR244 caja selector B» y «C» desactivadas.
- Ninguna sesión de A2 pendiente de cerrar: `e47042fe` está CERRADA_FINAL.
- El terminal «QA PR244 terminal válido 20261210» sigue activo y sin dispositivo vinculado, como estaba.

## Conclusión para los PR #244 y #245

La prueba que faltaba, el selector con **varias cajas** en ordenador, tablet y móvil, está **hecha y aprobada**. Con eso, #244 y #245 quedan **corregidos y probados**.

Lo único sin probar es la tarjeta con otros cobros en curso a la vez, de #245, que no bloquea.

Fusionarlos requiere la autorización expresa del propietario.

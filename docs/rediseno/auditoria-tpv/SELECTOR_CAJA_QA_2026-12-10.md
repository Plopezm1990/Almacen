# Selector de caja para apertura · QA · 10 de diciembre de 2026

## Alcance y base

Rama `codex/qa-selector-caja-20261210`, creada desde `origin/release` en `12f8fac5`. Este cambio pasa un `cajaId` explícito a la apertura desde TPV, Arqueo y Cocina. Usa la RPC existente `abc_abrir_sesion_caja`; no altera migraciones, límites del local ni producción. El PR se dirige a `release` solo para revisión y preview. No debe fusionarse sin autorización.

## Comportamiento

- La aplicación consulta cajas físicas activas del local y el estado de sus sesiones. Con una única caja disponible la preselecciona. Con varias exige elegir; no sustituye silenciosamente la selección.
- Las cajas con sesión `PREPARANDO_APERTURA`, `ABIERTA`, `EN_CIERRE` o `CIERRE_PROVISIONAL` se muestran como ocupadas y no pueden seleccionarse.
- Al confirmar, `abrirSesionCajaA10` vuelve a consultar y valida caja activa, local, estado, terminal y fondo antes de enviar el ID a `abc_abrir_sesion_caja`. La RPC conserva la autoridad final ante carreras y límites.
- Al cambiar empresa/local se borra la elección previa. Hay un botón «Actualizar cajas» para recoger cambios de otros puestos. Tras abrir se refresca el listado.

## Pruebas ejecutadas

`node tests/f5/c01/c01-ui-contract.mjs` incluye ejecución de la lógica real de apertura con cliente simulado. Cubre varias cajas sin elección, selección explícita, caja ajena, desactivada u ocupada, error de consulta, fondo negativo, una caja válida y rechazo de cupo. Resultado: `ABC_F5_C01_UI_CONTRACT=PASS`, `S11_SELECTOR_APERTURA_CASOS_DINAMICOS=PASS`.

`python -I source-recovery/recuperar_candidato.py --check` confirma paridad exacta de ambas fuentes. `node --check fuente.js`, `node .github/scripts/validar-manifiesto-ci.mjs` y `git diff --check` pasan.

## Restricción de pruebas end-to-end en QA compartido

En `QA-EMP-A / QA-A1` el ajuste `cajas_abiertas_max` es 1. La sesión de la caja A1 permanece en `CIERRE_PROVISIONAL` y cuenta para ese límite, sin límite por día operativo. Por tanto, elegir una segunda caja mediante el selector **debe** recibir `caja_limite_sesiones_alcanzado`. Abrir A1, finalizar su sesión, desactivarla o elevar ese límite tocaría el estado ajeno y queda fuera de este encargo.

La caja temporal creada durante la auditoría anterior quedó desactivada con autorización específica y nunca tuvo sesiones. El terminal A2 tampoco tenía una sesión vinculada en la consulta del 5 de diciembre. Revalidar ambos datos antes de cualquier nuevo ensayo.

El simulador QA de tarjeta está acotado a `QA-EMP-A / QA-A1` en `supabase/qa-only/funciones/public.abc_qa_confirmar_pago_simulado.sql`. Un local distinto necesita un simulador aislado con la misma barrera de Propietario, validación de pertenencia e importe máximo de 5 € por caso, o un proyecto QA desechable separado. No ampliar la función compartida para todos los locales.

## Matriz pendiente de QA auténtico

Preparar un local de ensayo independiente con dos cajas propias, terminal y responsable propios, catálogo de prueba y configuración fiscal QA. Usar fondo 0 €. Confirmar por consulta antes y después que A1, sus sesiones, sus vínculos y `cajas_abiertas_max` de QA-A1 no cambian. Ejecutar sucesivamente:

1. Seleccionar caja A entre dos y abrir una sola sesión; confirmar ID de caja y terminal, y rechazo de doble apertura.
2. Cobrar un café de 1–5 € en efectivo; confirmar un pago, movimiento, venta y documento. Contar por denominaciones y cerrar definitivamente tras justificar diferencias si las hubiera.
3. Repetir con tarjeta simulada aprobada, rechazada y reintentada. Verificar que la tarjeta no suma efectivo esperado y que un intento pendiente bloquea el cierre hasta resolución.
4. Recuperar conteo, probar cierre provisional y final, y comprobar que la liberación del terminal corresponde solo a la sesión del fixture.
5. Revisar visualmente TPV, Arqueo y Cocina en ordenador, tablet y móvil. Capturar lista de cajas, ocupadas, selección y resultado.

Hasta que exista ese fixture, los cobros y el cierre en QA auténtico están pendientes. Los contratos locales simulan la selección y la RPC, pero no certifican el recorrido completo en el servidor compartido.

# Fase A — Revisión de los PR #244 y #245 (13/12/2026)

Autorización del propietario: «Autorizo» (13/12/2026) para actualizar con `release` las ramas de los PR
#244 y #245, **sin fusionarlos**. No se ha fusionado nada ni se ha publicado en producción.
QA-A1 no se ha tocado.

Modelo usado: el de esta sesión (`claude-opus-5-5`). Astra 6.0 y Luna 5.6 no están disponibles.

## 1. Estado de partida (comprobado)

| | #244 selector de caja | #245 tarjeta QA-A2 |
|---|---|---|
| Rama | `codex/qa-selector-caja-20261210` | `codex/qa-a2-card-simulator` (contiene #244) |
| Cabeza antes | `ea173bc7` | `0b840af9` |
| Frente a release `9a46c1a1` | atrasado, sin conflictos | 4 conflictos (recuentos de CI y lista de funciones) |
| CI previa | 33 OK, 2 neutras | 33 OK, 2 neutras |

## 2. Cambios hechos

**#244** — fusión de `release` sin conflictos → `db255910`.

**#245**
1. Fusión de `release`. Conflictos resueltos:
   - `validar-manifiesto-ci.mjs`, `manifiesto_clasificacion.json` y `puerta-ci-release.yml`: recuentos recalculados
     por el validador: 445 entradas, 428 activas, node 371 y pglite 23 (release 444/427 más la prueba nueva de #245).
   - `lo-que-el-cliente-llama-existe-en-migraciones-contract.mjs`: se conservan los dos lados (la entrada de
     `abc_qa_a2_resolver_tarjeta` y la nota de B2).
2. **Defecto encontrado y corregido (`2d897fb3`).** La función de QA-A2 lanza errores `qa_a2_*`, pero la pantalla solo
   traducía los códigos `abc_qa_simulador_*` de A1. En QA-A2 un rechazo («no eres Propietario», «importe distinto»,
   «pago ya no pendiente») salía como mensaje genérico. Ahora se traducen los dos juegos de códigos. La prueba
   `tests/rediseno/qa-a2-tarjeta-simulada-contract.mjs` lo exige y falla sin el arreglo.

## 3. Revisión de código (resultado)

- **Selector de caja.** Al confirmar se vuelve a leer la lista de cajas (una selección antigua no autoriza otra caja ni
  otro local). Si hay varias cajas, sin elegir no se abre. Una caja ocupada se rechaza. El servidor sigue siendo quien decide
  al final. La lista se vacía al cambiar de empresa o local. Correcto.
- **Arqueo por medio de pago.** Los totales visibles son del día y local. Si el día incluye ventas o cobros de otra
  sesión o sin sesión, el resguardo queda como «informativo» (`DIA_LOCAL_INFORMATIVO`), nunca como «sesión».
  Con varias cajas no se mezclan importes en un resguardo marcado como de sesión. Correcto.
- **Simulador QA-A2.** La función comprueba el emisor del token (solo el proyecto QA), la empresa y el local fijos, el Propietario,
  el importe y el estado. Vive en `supabase/qa-only` y no hay migración de producción. En la aplicación solo se activa
  con `QA-EMP-A`/`QA-A2`. Observación menor: el código de la app contiene identificadores de QA. En
  producción no se ejecuta porque esa empresa no existe.

## 4. Pruebas locales sobre el resultado fusionado

OK: `cfg6d-ui-contract`, `h38b-h24-ui-runtime`, `c01-ui-contract`, `p10-caja-contract`,
`qa-a2-tarjeta-simulada-contract`, `lo-que-el-cliente-llama-existe-en-migraciones-contract`,
`f7-preflight-static-contract`, `preview-arranque-resiliente-contract`, `p3c-client-contract`, y el validador del manifiesto.

## 5. CI

| PR | Cabeza | CI | GitHub |
|---|---|---|---|
| #244 | `db255910` | 33 correctas, 2 neutras, 0 fallos | fusionable (`clean`) |
| #245 | `2d897fb3` | 33 correctas, 2 neutras, 0 fallos | fusionable (`clean`) |

Las vistas previas de Netlify de #245 se generaron bien. Sin comentarios de revisión.

## 6. Lo que falta para cerrar #244 y #245

- Capturas del selector con **varias cajas** a 1440, 1024 y 390 px (ordenador, tablet y móvil). Requiere crear
  temporalmente una segunda caja en **QA-A2** y desactivarla después. No se ha hecho: necesita autorización.
- Tarjeta con otros cobros en curso a la vez: sin probar.
- Cerrar la sesión de QA-A2 `e47042fe`, que quedó en cierre provisional desde el 12/12 (dos cobros de 0,99 €).
- Fusionar: solo con autorización expresa.

# F3: revisión de producción (02/01/2027)

Punto F3 de [la lista para el 100 %](PENDIENTE_PARA_EL_100_2026-12-20.md): funciones antiguas o de prueba que siguen
en producción, y la protección de contraseñas filtradas.

Todo lo de este documento es **solo lectura**. No se ha cambiado nada en producción.

## Resumen

| # | Hallazgo | Riesgo | Propuesta | Quién |
|---|---|---|---|---|
| F3-1 | 8 funciones de servidor antiguas o de prueba | Bajo | Borrarlas | El propietario, en el panel de Supabase |
| F3-2 | Protección de contraseñas filtradas apagada | Medio | Necesita el plan Pro. Es la misma decisión que F2 (copias de seguridad) | El propietario decide |
| F3-3 | Una función de la base sin `search_path` fijo | Muy bajo | Una migración de una línea, primero en QA. **Aplicada en QA y en producción** | Claude, con autorización |
| F3-4 | 3 funciones que el programa usa no tienen el código en el repositorio | Bajo | Copiar su código al repositorio, sin cambiar producción. **Hecho** | Claude |
| F3-5 | 328 funciones `SECURITY DEFINER` a las que llega una sesión | Ninguno | Nada. Están bien | — |
| F3-6 | 51 tablas con RLS y sin políticas | Ninguno | Nada. Están cerradas y solo se usan por funciones | — |

## F3-1: funciones de servidor antiguas o de prueba

Producción tiene 18 funciones de servidor. El programa (rama `main` y rama publicada `release`) no nombra 8 de ellas.
Solo aparecen en el informe antiguo `docs/plan-abc/INFORME_TRASPASO_A_CODEX_2026-10-04.md`.

| Función | ¿Pide sesión? | Qué hace hoy |
|---|---|---|
| `super-function` | No | Responde 410 «Función cerrada por seguridad.» y nada más |
| `importar-albaran-prueba` | No | Responde 410 «Prueba cerrada.» |
| `importar-nomina-prueba` | No | Responde 410 «Prueba cerrada.» |
| `enviar-notificacion-prueba` | Sí | Responde 410 |
| `enviar-notificacion-segura` | Sí | Responde 410 |
| `enviar-notificacion-dispositivo-prueba` | Sí | Responde 410 |
| `push-prueba-un-dispositivo` | Sí | Responde 410 |
| `entrevista-personal-neutral` | Sí | **Funciona**: hace una entrevista con la IA. Solo para Propietario o Encargado activos y desde la web publicada. El programa usa `entrevista-personal`, no esta |

- Siete ya están cerradas: no leen datos ni tienen acceso a nada.
- `entrevista-personal-neutral` funciona. Solo puede usarla un Propietario o Encargado con sesión, y cada uso cuesta
  dinero de la IA. No lee ni guarda datos del negocio.
- En las últimas 24 horas, ninguna de las 8 ha recibido llamadas. La única función con registros es `avisos-diarios`.

**Propuesta:** borrar las 8. Las herramientas de Claude no pueden borrar funciones de servidor, así que lo tiene que
hacer el propietario en el panel de Supabase, en el proyecto de producción:

1. Entra en Edge Functions.
2. Abre cada una de las 8 funciones de la tabla.
3. En «Settings», pulsa «Delete function».

Borrar siete de ellas no pierde nada, porque solo responden 410. De `entrevista-personal-neutral`, Claude guarda antes
una copia del código en el repositorio (con F3-4). Si el propietario prefiere no borrarlas todavía, Claude puede cerrar
`entrevista-personal-neutral` con una respuesta 410, como las otras siete. Para eso hace falta su autorización.

## F3-2: protección de contraseñas filtradas

Supabase avisa de que está apagada. Esa protección rechaza las contraseñas que aparecen en filtraciones conocidas.

- La documentación de Supabase dice que **solo está en el plan Pro o superior**. La organización de producción está en
  el plan gratuito, así que no se puede encender.
- Es la misma decisión que F2 (copias de seguridad automáticas), que también depende del plan Pro.
- Mientras tanto, el programa ya pide un mínimo de caracteres:
  - 10 para el Propietario que se crea desde la consola;
  - 8 al restablecer la contraseña.

**Propuesta:** decidir F2 y F3-2 juntas. Con el plan Pro, el propietario enciende la protección en Authentication,
dentro de los ajustes de contraseña («Prevent use of leaked passwords»). Sin el plan Pro, se queda como aviso conocido.

## F3-3: función sin `search_path` fijo

`private.abc_apariencia_colores_validos` (de la apariencia de empresa) no fija `search_path`.

- No es `SECURITY DEFINER` y está en el esquema `private`, así que nadie con sesión la llama directamente.
- Solo usa funciones y operadores de PostgreSQL. Fijar `search_path = ''` no cambia lo que hace.

**Propuesta:** una migración con `alter function private.abc_apariencia_colores_validos(jsonb) set search_path = ''`,
con su prueba y su deshacer. Va primero a QA y después a producción, cada paso con autorización.

**Preparado (02/01/2027), sin aplicar en ningún sitio:**

- Migración: `supabase/migrations/20270102140000_f3_colores_search_path.sql`. Solo hace ese `alter function`; no
  cambia el cuerpo ni los permisos, y se puede aplicar dos veces.
- Deshacer: `supabase/production-migrations/f3-seguridad/R27_deshacer_f3_colores_search_path.sql`
  (`reset search_path`).
- Prueba: `tests/plan-maestro/f3-colores-search-path-pglite-contract.mjs`. Carga la función real en PGlite, aplica la
  migración dos veces y el deshacer, y comprueba que siete ejemplos dan lo mismo antes y después. También comprueba
  que una función con el mismo nombre en otro esquema no la engaña.
- Lectura del 02/01/2027: el cuerpo de la función es idéntico en QA y en producción (misma huella) y coincide con el
  repositorio. Solo cambian los saltos de línea. Las dos siguen sin `search_path`.

**Aplicada en QA (02/01/2027), con autorización del propietario.**

- Antes (solo lectura): sin `search_path`, no es `SECURITY DEFINER`, misma huella del cuerpo, 394 migraciones.
- Se aplicó el archivo tal cual. Queda en el historial de QA como `20270102124751 f3_colores_search_path`.
- Después:
  - `search_path=""` fijado, y el cuerpo no cambia (misma huella);
  - ni `anon` ni `authenticated` pueden llamarla directamente, igual que antes;
  - cinco ejemplos dan lo mismo que antes: `[true, true, false, false, false]`;
  - la única función que la usa (en `public`) la llama con su esquema, así que no le afecta.

**Aplicada en producción (02/01/2027), con autorización del propietario.**

- Antes (solo lectura): igual que QA. Sin `search_path`, misma huella del cuerpo, sin permiso directo para `anon` ni
  `authenticated`, una sola función que la usa y la llama con su esquema. 264 migraciones en el historial.
- Se aplicó el mismo archivo tal cual. Queda como `20270102125208 f3_colores_search_path` (265 migraciones).
- Después: `search_path=""`, misma huella, mismos permisos y los cinco ejemplos dan `[true, true, false, false, false]`,
  igual que antes.
- Si hiciera falta volver atrás: `supabase/production-migrations/f3-seguridad/R27_deshacer_f3_colores_search_path.sql`.

## F3-4: funciones en uso sin código en el repositorio

El programa usa `entrevista-personal`, `importar-albaran` e `importar-nomina`, pero su código no está en
`supabase/functions/`.

- Se han revisado `importar-albaran` e `importar-nomina`. Las dos comprueban la sesión y el cargo antes de llamar a la
  IA:
  - `importar-albaran`: Propietario o Encargado activos;
  - `importar-nomina`: solo el Propietario activo.
- Leen el cargo de la tabla antigua `perfiles`, no de los cargos por empresa. Hoy esa tabla tiene 3 perfiles activos,
  y todos son Propietario o Encargado.
- No guardan nada: leen la foto y devuelven los datos para que la persona los revise.
- Cuando la IA falla, devuelven su mensaje de error en `detalle`. No contiene secretos, pero sobra.

**Propuesta:** copiar al repositorio el código que hay en producción y añadirlo al manifiesto de seguridad de las
funciones, sin cambiar producción. Así queda a la vista y con pruebas. Pasar a los cargos por empresa y quitar
`detalle` sería otro cambio aparte, que necesita su propio paso por QA.

**Preparado (02/01/2027), sin cambiar producción:**

- Código copiado tal cual de producción: `supabase/functions/entrevista-personal/` (versión 14),
  `supabase/functions/importar-albaran/` (versión 18) y `supabase/functions/importar-nomina/` (versión 12).
- `entrevista-personal-neutral` (versión 4, sin uso) queda guardada en
  `supabase/functions-retiradas/entrevista-personal-neutral/`, fuera de `supabase/functions/`, para que nadie la
  despliegue por error. Ya se puede borrar en el panel sin perder su código.
- Manifiesto de seguridad (`supabase/functions/edge-security-manifest.json`): las 3 con el mismo `verify_jwt` que
  en producción (`entrevista-personal` con JWT; las otras dos sin JWT, comprueban la sesión dentro).
- Pruebas:
  - `tests/plan-maestro/f3-funciones-produccion-contract.mjs`: los archivos son la copia exacta (huella), comprueban
    sesión y cargo antes de la IA, no llevan direcciones ni claves escritas y el programa las sigue usando;
  - `.github/scripts/p2-edge-security/contract.mjs`: añade las 3 a la lista exacta y sus reglas de sesión y cargo.
    Se probaron tres cambios malos (dejar a Encargado en nóminas, quitar «activo», no comprobar la sesión) y la prueba
    los para.
- No hay despliegue automático de funciones desde el repositorio: esto no cambia nada en producción.

## F3-5: funciones `SECURITY DEFINER`

Supabase avisa de 328 funciones del esquema `public` que son `SECURITY DEFINER` y a las que llega una sesión. Es el
diseño del programa: la pantalla solo escribe a través de estas funciones.

- Las 328 fijan `search_path`.
- Ninguna `SECURITY DEFINER` de `public` se puede ejecutar sin sesión (`anon`).
- 326 comprueban la sesión y el permiso dentro de la propia función.
- Las otras 2 (`abc_confirmar_cierre_provisional` y `registrar_devolucion_venta_pm09`) solo llaman a otra función,
  que comprueba la sesión y el permiso antes de hacer nada. En la devolución, una operación de otro negocio se rechaza
  con `contexto_no_autorizado` antes de que se escriba nada.

No hace falta cambiar nada.

## F3-6: tablas con RLS y sin políticas

Supabase avisa de 82 tablas con RLS y sin políticas: 31 en `private` y 51 en `public`.

Con RLS y sin políticas, una sesión no puede leer ni escribir la tabla directamente. Solo se llega a ellas por las
funciones del punto F3-5. Así está hecho a propósito. No hace falta cambiar nada.

## Cómo se ha comprobado

- Lista de funciones de servidor y código de cada una (solo lectura).
- Avisos de seguridad de Supabase del 02/01/2027.
- Búsqueda de cada nombre en `main` y en `release`.
- Registros de funciones de las últimas 24 horas.
- Consultas de solo lectura a `pg_proc` y a `public.perfiles` (solo recuentos).
- Plan de la organización: gratuito.

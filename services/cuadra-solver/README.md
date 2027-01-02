# CUADRA PRO · motor CP-SAT inicial

Este paquete contiene el núcleo matemático de generación de propuestas y una API autenticada. La API valida el JWT de Supabase y lee configuración, equipo y cuadrante mediante RPC con el token del usuario. No contiene ni utiliza una clave service-role. Cuando el resultado es `OPTIMAL` o `FEASIBLE`, registra el conjunto de asignaciones en una propuesta con caducidad; la RPC de aceptación compara de nuevo las revisiones en una transacción y crea un borrador pendiente.

`candidate_builder.build_snapshot(...)` convierte las horas exactas en `configuracion.plantillas[].tramosHorarios` y las franjas semanales en instantes UTC para el periodo. Para una jornada partida genera una candidata única con todos sus tramos. Si la plantilla no tiene horas, el horario cae en un instante DST inexistente/repetido o la duración real cambia por el salto estacional, devuelve `InputError`; no redondea ni inventa horas.

## Qué comprueba el modelo actual

- La cobertura mínima y máxima por intervalo y puesto, usando instantes ISO 8601 con offset.
- Como máximo una jornada candidata por persona y fecha.
- Solapamientos entre candidatas de la misma persona, también entre fechas.
- Bloqueos de trabajo o descanso expresados por persona y fecha.
- Restricciones de no disponibilidad explícitas que ya vienen normalizadas en la instantánea.
- Candidatas semanales por plantilla, trabajador y fecha que genera `candidate_builder`.
- Coste de cambios y penalizaciones de preferencias que acompañen a cada candidata.

No inventa entradas y salidas. `candidates` debe describir jornadas completas, incluidos todos los tramos. Una jornada partida se elige completa. Una pausa sin ubicación se excluye conservadoramente de cobertura. `needs` debe traer intervalos válidos y un mínimo entero.

## Estados

- `OPTIMAL` y `FEASIBLE` devuelven una propuesta con `publishable: false`.
- `INFEASIBLE` devuelve cero asignaciones y diagnósticos comprobables o una explicación general cuando las restricciones interactúan.
- `DATOS_INCOMPLETOS` se devuelve como `InputError`, distinto de inviabilidad.
- En una integración posterior, `UNKNOWN` y `MODEL_INVALID` deben tratarse como estados técnicos, nunca como falta de personal.

Desde la fase 2 el constructor aplica la misma disponibilidad que el validador del servidor (una regla de fecha sustituye a las semanales del mismo tipo; no propone jornadas fuera de las ventanas positivas obligatorias) y no propone a nadie en un puesto que no puede cubrir cuando tiene puestos indicados. Desde la fase 3 no propone trabajo en un día con ausencia registrada en Personal (`ineligibleReason: "ausencia_registrada"`); las solicitudes pendientes no bloquean, y si las ausencias no llegan o no se pueden leer lo dice en `scope.pending`. Desde la fase 4 la API lee `cp_leer_reglas_aplicables` (solo reglas confirmadas por el Propietario del local) y el constructor descarta jornadas que superan la jornada diaria máxima (`supera_jornada_diaria`) o no tienen la pausa mínima (`sin_pausa_minima`; la pausa de una plantilla se declara partiendo el tramo y dejando el hueco). El modelo no elige dos jornadas con menos descanso entre ellas que el mínimo y, en cada periodo de descanso semanal que cabe entero en las fechas, exige los días libres y el descanso seguido. Los turnos bloqueados no se vuelven imposibles: si ya incumplen, lo avisa el validador. Si la base aún no tiene la función (404), los descansos quedan pendientes. Las reglas sin confirmar, el marco laboral, el descanso con cuadrantes vecinos y los periodos semanales incompletos aparecen en `scope.pending`. El modelo no certifica cómputo contractual completo, preferencias (no son restricción), equidad histórica, salarios ni permisos del usuario; la cualificación queda pendiente mientras alguien del equipo no tenga puestos indicados. La respuesta enumera esas carencias en `scope.pending`. No debe guardarse como cuadrante válido hasta incorporar y verificar esos controles en servidor.

## Ejecución local

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -e ".[test]"
.\.venv\Scripts\python -m pytest
```

## Contrato de entrada resumido

```json
{
  "candidates": [{
    "id": "turno-e1-2027-01-04",
    "employeeId": "e1",
    "date": "2027-01-04",
    "segments": [{
      "start": "2027-01-04T08:00:00+01:00",
      "end": "2027-01-04T12:00:00+01:00",
      "position": "Barra",
      "breakMinutes": 0
    }]
  }],
  "needs": [{
    "id": "barra-lunes-manana",
    "start": "2027-01-04T08:00:00+01:00",
    "end": "2027-01-04T12:00:00+01:00",
    "position": "Barra",
    "minimum": 1,
    "maximum": 2
  }]
}
```

La instantánea de producción la construye el servicio autenticado después de comprobar el acceso mediante RPC. El navegador no envía las asignaciones al aceptar: solo envía `proposalId` y un `operationId`, y el servidor recupera el resultado registrado y vuelve a comprobar permisos y las revisiones configuradas antes de crear el borrador. La RPC de borradores también aplica sus controles de bloqueos. Desde el 02/01/2027 la RPC de aceptación compara además, en la misma transacción, cada celda con la versión base y rechaza cualquier cambio fuera del alcance, en turnos bloqueados o en ausencias, aunque la propuesta guardada se haya manipulado (pruebas en `tests/cuadra-pro-db/`). El borrador sigue siendo no publicable.

## API autenticada de vista previa

Instala el extra `api` y configura `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `CUADRA_ALLOWED_ORIGINS` (orígenes web completos, separados por comas). La clave anónima se usa solo como clave pública de Supabase; las RPC reciben el JWT del usuario y aplican sus permisos. No configures una clave service-role en este proceso.

La plantilla `.env.example` muestra las variables requeridas. En producción, `SUPABASE_URL` debe usar HTTPS. Para desarrollo contra Supabase local se puede establecer `CUADRA_ALLOW_LOCAL_HTTP=true`, y el código solo permite entonces `localhost`, `127.0.0.1` o `::1`; no habilita HTTP para servidores remotos.

`CUADRA_SOLVER_SHARED_SECRET` debe ser un secreto aleatorio de al menos 48 caracteres, distinto de las claves de Supabase. Guárdalo también en la tabla privada `private.cp_solver_config`, creada por la migración. Un administrador de base de datos debe provisionar el mismo valor por un canal seguro:

```sql
insert into private.cp_solver_config(singleton, shared_secret)
values (true, '<mismo secreto que CUADRA_SOLVER_SHARED_SECRET>')
on conflict (singleton) do update
set shared_secret = excluded.shared_secret, updated_at = now();
```

La RPC de registro exige esa credencial privada además de comprobar que la sesión del encargado puede modificar el local. No la incluyas en JavaScript ni la guardes en el repositorio. Si falta en el API, la propuesta no se registrará y la aplicación devolverá un error de configuración.

```powershell
python -m pip install -e ".[api,test]"
$env:SUPABASE_URL = "https://tu-proyecto.supabase.co"
$env:SUPABASE_ANON_KEY = "tu-clave-anon"
$env:CUADRA_ALLOWED_ORIGINS = "https://tu-dominio.example"
uvicorn cuadra_solver.api:app --host 127.0.0.1 --port 8010
```

La interfaz habilita el botón **Generar propuesta CP-SAT** cuando el host que integra CUADRA PRO define `window.__CUADRA_PRO_API_URL`. La ruta del módulo `?vista=mi-cuadrante` presenta la semana del empleado y navega entre semanas. Su endpoint `GET /v1/mi-cuadrante` resuelve al trabajador desde la sesión y la RPC `cp_leer_mi_cuadrante_publicado`; el lector solo devuelve asignaciones de una versión con puntero de publicación. La publicación continúa bloqueada porque faltan contratos, ausencias, cualificaciones, descansos aplicables y validaciones completas. La propuesta aceptada crea solo un borrador pendiente.


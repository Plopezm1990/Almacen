# 47 · Preparar la publicación de Cocina, Q18, Q19, Q22 y Q29

Fecha: 01/01/2027. Estado: **preparado.** Mientras se preparaba, en producción solo se leyó (SELECT) y no se tocó QA-A1.
El mismo día, con permiso del propietario, se aplicó en producción: ver [48 Publicación en producción](48_PUBLICACION_PRODUCCION.md).

## En una frase

Los cinco cambios del servidor están listos para producción: la comprobación previa sale bien en producción, el
ensayo en la copia local de producción sale bien y, al terminar, las funciones quedan iguales que en QA.

## Qué se publica

| Pieza | Qué trae | Dónde se probó |
|---|---|---|
| AP-56 · cargo «Cocina» | El cargo técnico «Cocina» en el servidor (12 funciones) | QA el 26/12/2026 (documento 19) |
| Q18 · ficha propia al fichar | La persona ve su propia ficha para fichar, sin depender de Personal | QA-A2 el 01/01/2027 (documento 37) |
| Q19 · fichar con la hora local | Los fichajes guardan la hora del local, no la de Londres | QA-A2 el 01/01/2027 (documento 42) |
| Q22 · arqueo por sesión | Dos turnos de caja el mismo día, cada uno con su arqueo | QA-A2 el 01/01/2027 (documento 42) |
| Q29 · devolver parte de la señal | Devolver solo una parte de la señal de un encargo | QA-A2 el 01/01/2027 (documento 42) |
| Programa | Todo lo de la rama: Q18 a Q34 en pantalla, Cocina y los arreglos de las fases 1 a 5 | QA-A2 (documentos 36 a 46) |

## Orden y huellas

Primero las migraciones, una a una, en este orden. Después las dos funciones de servidor. El programa, al final.

| Paso | Archivo | md5 |
|---|---|---|
| 1. AP-56 | `supabase/migrations/20261231100000_ap56_cargo_cocina.sql` | `a9bdeb37ea7b13a9686838511bed4f03` |
| 2. Q18 | `supabase/migrations/20270101120000_q18_ficha_propia_fichaje.sql` | `1dfe87d249495abda2f9a6e4c89f0d92` |
| 3. Q19 | `supabase/migrations/20270101130000_q19_fichaje_hora_local.sql` | `50a320370ee7614a44b5469a7531b314` |
| 4. Q22 | `supabase/migrations/20270101140000_q22_arqueo_por_sesion.sql` | `809c4e77393e4e7c2895f557b462a7a5` |
| 5. Q29 | `supabase/migrations/20270101150000_q29_devolucion_parcial_senal.sql` | `83124fe3bf4710c35bc3fcad4bfe36be` |
| 6. Funciones de servidor | `crear-cuenta-empleado` y `enviar-notificacion` | ver abajo |
| 7. Programa | PR de la rama a `main` y después `main` → `release` | versión `q31-20270101` |

Cada paquete tiene su carpeta en `supabase/production-migrations/` con su comprobación previa, su comprobación
posterior, su deshacer y su README:

| Migración | Carpeta |
|---|---|
| AP-56 | `cargo-cocina/` |
| Q18 | `ficha-propia/` |
| Q19 | `fichaje-hora-local/` |
| Q22 | `arqueo-por-sesion/` |
| Q29 | `devolucion-parcial-senal/` |

Con cada migración:
1. Pasar su comprobación previa, justo antes. Todo a `true`.
2. Aplicar la migración tal cual está en el repositorio, con su nombre. Nada de `db push` ni `migration repair`.
3. Pasar su comprobación posterior, justo después. Si algo sale mal, parar y no seguir con la siguiente.

**Ojo con AP-56 y Q18.** Las dos cambian `obtener_contexto_operativo`. La posterior de AP-56 espera la huella de
la función con AP-56 y sin Q18 (`223867a5…`). Por eso hay que pasar la posterior de AP-56 antes de aplicar Q18. Con
Q18 puesta, esa columna sale `false` y es lo normal. La huella final, con las dos, es
`471bab3ac156e5938566d390d27afab5`, la misma que en QA. La previa de Q18 acepta la función con AP-56 y sin ella.

## Comprobación previa en producción (solo lectura, 01/01/2027)

Se pasaron las cinco comprobaciones previas en producción, sin cambiar nada:

| Paquete | Resultado |
|---|---|
| AP-56 | todo `true`; las 12 funciones con la huella esperada; nadie con el cargo «Cocina» |
| Q18 | todo `true`; la función es la de producción sin AP-56 (`05661e8c…`) |
| Q19 | todo `true`; las tres funciones de fichar con la huella esperada; la regla del día del local existe |
| Q22 | todo `true`; ningún arqueo repetido por sesión y día |
| Q29 | todo `true`; D-05 está en producción |

Recuentos de producción (solo números): 1 empresa, 1 local, 3 perfiles, 2 membresías, 1 ficha de empleado,
0 fichajes, 0 arqueos, 0 pagos de encargo y 1 regla de día. Las migraciones no cambian datos.

Las migraciones de producción terminan en `apar5_apariencia_historial` (26/12/2026). Ninguna de estas cinco está.

## Ensayo en la copia local de producción (01/01/2027)

La copia local (PostgreSQL 17) tiene la estructura de producción del 26/12/2026 con el historial de apariencia ya
puesto, igual que producción hoy. La función `obtener_contexto_operativo` se igualó a la de producción (solo los
saltos de línea); después las cinco comprobaciones previas dieron lo mismo que en producción. Datos ficticios.

| Comprobación | Resultado |
|---|---|
| Aplicar las cinco en orden, con su previa justo antes | todas a la primera, entre 26 y 42 ms cada una |
| Comprobaciones posteriores | todo bien. AP-56 da bien antes de Q18 (ver «Ojo» arriba) |
| Repetir cada migración | AP-56, Q18, Q19 y Q22 no hacen nada; Q29 se niega (`Q29_PREFLIGHT_FALLO`). La base queda igual |
| Deshacer paso a paso, de Q29 a AP-56 | cada paso deja la base **idéntica** (estructura y datos) a la de antes de esa migración |
| Volver a aplicar lo deshecho | base idéntica a la primera vez |
| Deshacer sin la migración puesta | no cambia nada; el de AP-56 se para con `AP56_DESHACER:no_instalada` |
| Q18 antes que AP-56 | también funciona, con la misma huella final `471bab3a…` |
| Deshacer AP-56 con una cuenta «Cocina» | se para con `AP56_DESHACER:hay_cuentas_cocina` y no cambia nada |
| Resultado final frente a QA | las 19 funciones que tocan estos paquetes, **iguales byte a byte** a las de QA |

## Funciones de servidor (paso 6)

AP-56 necesita que dos funciones de servidor de producción conozcan el cargo «Cocina». `qa-crear-empleado` es solo
de QA y no va a producción.

| Función | En producción hoy | Qué desplegar |
|---|---|---|
| `crear-cuenta-empleado` | v14 | La de producción con una sola línea más: «Cocina» en los cargos válidos. Es el mismo archivo que se desplegó en QA (v9). |
| `enviar-notificacion` | v9 | La de la rama: la de `main` con «Cocina» en Stock bajo, Lote caducado y Lote a punto de caducar. |

La `crear-cuenta-empleado` de la rama es más nueva que la de producción: pide 8 letras de contraseña, no 6, y
cambia el borrado de una cuenta a medias. Eso no se probó en QA, así que no va en esta publicación. Queda apuntado
para otra vez.

Justo antes de desplegar, se vuelve a leer cada función en producción y se compara byte a byte con lo que se va a
subir: solo deben cambiar las líneas de «Cocina».

## Programa (paso 7)

- La rama va 46 commits por delante de `main` y 0 por detrás. `release` solo tiene un merge que `main` no tiene.
- `index.html` pide `fuente.js?v=q31-20270101`. En producción está `apar5-20261226`. La versión `q31-20270101`
  no se ha publicado nunca, así que sirve también para el segundo arreglo de Q31 y para Q34.
- Después de publicar, la rama pasó a `fuente.js?v=f6e1-20270101`, luego a `fuente.js?v=f6e2-20270101`, luego a
  `fuente.js?v=f6e3-20270101` (fase 6 de inventario, entregas 1, 2 y 3) y luego a `fuente.js?v=f4fix-20270102`
  (arreglos del ensayo F4, [50](50_ARREGLOS_ENSAYO_F4.md)). Esas versiones aún no están en producción.
- Lo que el programa nuevo llama en el servidor ya existe en producción, menos
  `abc_devolver_parte_pago_encargo_caja`, que llega con Q29. Por eso el programa va después de las migraciones.
- Si el programa llegara antes que Q29, devolver la señal entera sigue igual y devolver una parte avisa de que aún no
  está activado, sin dar nada por devuelto.

## Si algo sale mal

Se deshace en el orden contrario, con la comprobación posterior del paso anterior después de cada uno:

| Paso | Archivo |
|---|---|
| 1. Q29 | `devolucion-parcial-senal/RQ29_deshacer_q29_devolucion_parcial_senal.sql` |
| 2. Q22 | `arqueo-por-sesion/RQ22_deshacer_q22_arqueo_por_sesion.sql` |
| 3. Q19 | `fichaje-hora-local/RQ19_deshacer_q19_fichaje_hora_local.sql` |
| 4. Q18 | `ficha-propia/RQ18_deshacer_q18_ficha_propia.sql` |
| 5. AP-56 | `cargo-cocina/RAP56_deshacer_ap56_cargo_cocina.sql` |

- El deshacer de AP-56 se para si alguien tiene ya el cargo «Cocina».
- El deshacer de Q22 vuelve a crear el índice de un arqueo por día: si ya hay dos arqueos el mismo día en distintas
  sesiones, hay que anular uno antes.
- Las funciones de servidor se vuelven a la versión de antes (v14 y v9).
- El programa se vuelve atrás con un PR de `release` al commit anterior.

## Prueba que ata este plan a los paquetes

`tests/rediseno/pubq-plan-publicacion-contract.mjs` comprueba, sin base de datos:
- que cada README lleva la huella de su migración, su previa, su posterior y su deshacer;
- que las previas y las posteriores solo leen;
- que este documento nombra las cinco migraciones en orden, con su huella, y los deshacer al revés;
- que la versión del programa es la de `index.html`;
- y que ningún README da nada por aplicado en producción.

## Lo que falta

Tu autorización para, por este orden:
1. aplicar las cinco migraciones en producción;
2. desplegar las dos funciones de servidor;
3. fusionar el PR de la rama a `main` y publicar `main` → `release`.

# 48 · Publicación en producción de Cocina, Q18, Q19, Q22 y Q29

Fecha: 01/01/2027. Estado: **hecho en la base y en las funciones de servidor.** El programa se publica
después con dos PR (rama → `main` → `release`); su resultado se apunta al final.
Con autorización del propietario. Plan en [47 Preparar la publicación](47_PREPARAR_PUBLICACION.md).

## Migraciones

Cada una con su comprobación previa justo antes y su comprobación posterior justo después. Aplicadas tal
cual están en el repositorio, con el mismo nombre que en QA.

| Paso | Migración | Previa | Posterior |
|---|---|---|---|
| 1 | `ap56_cargo_cocina` | todo `true` | todo `true`: las 12 funciones con su huella, nadie con el cargo «Cocina» |
| 2 | `q18_ficha_propia_fichaje` | todo `true` | todo `true`; huella final `471bab3ac156e5938566d390d27afab5`, la misma que en QA |
| 3 | `q19_fichaje_hora_local` | todo `true` | todo `true`; huellas `1b0f0124…`, `d45b2ac7…` y `9527ecfb…`, las mismas que en QA |
| 4 | `q22_arqueo_por_sesion` | todo `true` (pasada dos veces) | todo `true`; huella `d9a3f63f2aee075fc9f2a704837d927e`, la misma que en QA |
| 5 | `q29_devolucion_parcial_senal` | todo `true` | todo `true`; huella `8528475ed2c0bd99ab6099a48c71cc3f`, la misma que en QA |

**Q22, primer intento.** La confirmación caducó sin respuesta y no se aplicó nada. Se comprobó, solo
leyendo, que la base no cambió (el índice por día seguía, no había índices de Q22 y la función del arqueo
tenía la huella de antes). Con un nuevo permiso del propietario se pasó otra vez la previa y se aplicó bien.

**Comprobación final.** Las 19 funciones que tocan estas cinco migraciones tienen en producción la misma
huella que en QA (leídas las dos el 01/01/2027).

## Funciones de servidor

Se desplegó **lo que ya había en producción, más «Cocina»**, igual que en QA. Antes de desplegar se leyó
cada función de producción y se comparó con git, byte a byte.

| Función | Antes | Ahora | Único cambio | `verify_jwt` |
|---|---|---|---|---|
| `crear-cuenta-empleado` | v14 (igual a 82ea5130) | v15 | «Cocina» en los cargos válidos | `true`, sin cambio |
| `enviar-notificacion` | v9 (igual a `main`) | v10 | «Cocina» recibe Stock bajo, Lote caducado y Lote a punto de caducar | `false`, sin cambio |

- `_shared/tenant-scope.js` se desplegó igual que estaba.
- La contraseña de las cuentas nuevas sigue pidiendo 6 letras como mínimo. La versión de git (en `main` y en
  la rama) pide 8 y borra mejor una cuenta que se quedó sin terminar, pero no se ha probado en QA y no se desplegó. Por eso, en
  esta función, lo desplegado no es igual a git: es 82ea5130 + «Cocina».
- Después de desplegar se leyeron otra vez las dos funciones: tienen «Cocina» y nada más cambió.

## Cómo deshacer

- Migraciones: los cinco deshacer del paquete, en orden contrario (Q29 → Q22 → Q19 → Q18 → AP-56). Ver el 47.
- Funciones de servidor: volver a desplegar el contenido de antes (82ea5130 para `crear-cuenta-empleado` y
  `main` para `enviar-notificacion`).

## Programa

Pendiente en el momento de escribir esto: PR de la rama a `main`, y después de `main` a `release`.

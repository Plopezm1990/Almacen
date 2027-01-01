# 48 · Publicación en producción de Cocina, Q18, Q19, Q22 y Q29

Fecha: 01/01/2027. Estado: **a medias. AP-56, Q18 y Q19 aplicadas en producción; Q22 y Q29 sin aplicar.**
Con autorización del propietario. Plan en [47 Preparar la publicación](47_PREPARAR_PUBLICACION.md).

## Migraciones

Cada una con su comprobación previa justo antes y su comprobación posterior justo después. Aplicadas tal
cual están en el repositorio, con el mismo nombre que en QA.

| Paso | Migración | Previa | Posterior |
|---|---|---|---|
| 1 | `ap56_cargo_cocina` | todo `true` | todo `true`: las 12 funciones con su huella, nadie con el cargo «Cocina» |
| 2 | `q18_ficha_propia_fichaje` | todo `true` | todo `true`; huella final `471bab3ac156e5938566d390d27afab5`, la misma que en QA |
| 3 | `q19_fichaje_hora_local` | todo `true` | todo `true`; huellas `1b0f0124…`, `d45b2ac7…` y `9527ecfb…`, las mismas que en QA |
| 4 | `q22_arqueo_por_sesion` | todo `true` | **sin aplicar**: la confirmación caducó sin respuesta |
| 5 | `q29_devolucion_parcial_senal` | — | sin aplicar |

Después de que caducara la confirmación de Q22 se comprobó, solo leyendo, que la base no cambió:
el índice por día sigue, no hay índices de Q22 y la función del arqueo tiene la huella de antes.

## Pendiente

1. Q22 y Q29, con su previa y su posterior.
2. Las dos funciones de servidor (`crear-cuenta-empleado` y `enviar-notificacion`).
3. El programa: rama → `main` → `release`.

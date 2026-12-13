# B1 y B2 en producción: APLICADOS (12/12/2026)

Estado: **B1 y B2 aplicados en producción el 12/12/2026, con autorización expresa del propietario.** El programa (web) todavía no se ha publicado: llevar la rama a `release` necesita otra autorización.

## Cómo se aplicó

1. **Subida del texto.** El texto exacto de cada bloque se subió a producción en trozos, a una tabla temporal (`igualar_tmp.trozos`) a la que nadie más tenía acceso.
   - Cada trozo se comprobó con su huella (md5) al subirlo.
   - Después se comprobó el bloque entero: B1 `a407c1ec…` y B2 `869a3f97…`, idénticos a los ensayados.
2. **B1.** Se ejecutó desde ese texto. Sus candados de «antes» y «después» pasaron.
   - Huella intermedia comprobada: funciones `74e890e2…`, 489 funciones; el resto, igual que en el ensayo.
3. **B2.** Se aplicó a continuación. Sus candados también pasaron.
4. **Comprobación final** (solo lectura): la huella coincide con la del ensayo en sus 7 apartados (funciones `a5753b64…`, 530 funciones).
   - Existen `abc_config_listar_plano_sala`, `abc_obtener_conteo_cierre` y las dos funciones de prefiltros.
5. **Limpieza.** Se borró la tabla temporal y su esquema `igualar_tmp`.
   - Los datos siguen igual: 1 empleado, 2 membresías activas y 0 prefiltros.
6. **Migraciones en el repositorio (13/12).**
   - `supabase/migrations/20261212140000_b1_tpv_y_caja_igualar_produccion.sql` y `20261212150000_b2_funciones_nuevas_igualar_produccion.sql`.
   - Son el texto aplicado, sin los candados y con guardas, así que se pueden ejecutar otra vez sin efecto.
   - Ensayadas en copias de producción, antes y después de B1+B2, dos veces cada una: quedan igual que producción, restricciones incluidas.
   - Contrato: `tests/rediseno/b1-b2-migraciones-produccion-contract.mjs`.
   - En `supabase/qa-only` salen las seis funciones de vale regalo, ticket por correo y tipo de negocio, porque ya tienen migración.

## Qué traen

- **B1 (TPV y caja):**
  - arreglos de cierre de caja (F5);
  - la venta rápida ya no manda a cocina (F1-06);
  - BIZUM;
  - cocina a10c;
  - conteo de cierre;
  - tarifas por horario;
  - bloqueo de datos de tarjeta;
  - lectura de caja según permisos.
- **B2 (funciones que producción no tiene):** entre ellas, las de prefiltros de candidatos.
- **Entre los dos:**
  - 50 funciones nuevas (9 en B1 y 41 en B2), 10 tablas nuevas vacías y los permisos que las acompañan;
  - entre ellas, las dos que el programa de producción ya llama y hoy fallan: `abc_config_listar_plano_sala` y `abc_obtener_conteo_cierre`.

Después de B1+B2, las funciones de producción son las mismas que las de QA.

## Comprobado antes de preparar

- **Producción está exactamente como la copia del ensayo.** Se comparó el 12/12 por la tarde:
  - huella de funciones b366c5f2…, 480 funciones;
  - columnas, políticas, índices, disparadores y tablas: iguales;
  - misma versión, PostgreSQL 17.12.
- **Los datos de producción son compatibles** (solo lectura):
  - 0 de 120 eventos y 0 de 8 intentos de pago chocan con el bloqueo de tarjeta;
  - pagos: solo EFECTIVO;
  - 0 precios con más de 8 decimales;
  - 0 prefiltros.

## Ficheros

| Fichero | Para qué |
|---|---|
| `APLICAR_B1_produccion.sql` | B1 entre dos candados |
| `APLICAR_B2_produccion.sql` | B2 entre dos candados |
| `DESHACER_B1_B2_produccion.sql` | Volver atrás si hiciera falta |
| `herramientas/armar_aplicar_b1_b2.py`, `herramientas/armar_deshacer_b1_b2.py` | Generan los tres anteriores |

Cómo funcionan los candados:
- **Antes de tocar nada**, comprueban que la base está exactamente como en el ensayo.
- **Al terminar**, comprueban que ha quedado exactamente como en el ensayo.
- Si algo no cuadra, salta un error y **no se aplica nada**, porque todo va en una sola transacción.

## Ensayo en una copia de producción

| Prueba | Resultado |
|---|---|
| B2 antes que B1 | rechazado, sin cambios |
| B1 | correcto (0,2 s) |
| B1 repetido | rechazado, sin cambios |
| B2 | correcto |
| B2 repetido | rechazado, sin cambios |
| Resultado final | idéntico a la copia de referencia «después» |
| B1 sobre producción sin B8 | rechazado |
| DESHACER sin haber aplicado | rechazado |
| DESHACER tras B1+B2 | correcto |
| DESHACER repetido | rechazado |

Tras DESHACER, todo queda igual que antes en funciones, políticas, disparadores, índices, restricciones y permisos de tablas. La excepción es lo que se conserva a propósito (ver abajo).

**Detalle encontrado y corregido.** Algunas funciones de QA tienen saltos de línea de Windows (CRLF) dentro de su texto. Git los convertía al guardar los `.sql`. Con eso, el fichero del repositorio ya no era idéntico al ensayado y el candado lo habría rechazado. Ahora `.gitattributes` guarda tal cual los `.sql` de esta carpeta.

## Qué conserva DESHACER (a propósito)

- **Las 10 tablas nuevas y 4 columnas nuevas:**
  - `session_id`, `requiere_preparacion`, `revision` y `tipo_negocio`;
  - motivo: no perder datos que se escriban después;
  - el programa antiguo no las usa.
- **`precio_unitario`** se queda en `numeric(24,8)`.
- **La función `private.abc_b10_payload_sin_datos_tarjeta`**: la usa una tabla nueva, y solo comprueba que no se guarden datos de tarjeta.

## Programa (web)

- **Cambio en la pantalla de prefiltros.** Con B2 ya no se puede escribir directamente en la tabla de prefiltros, así que la pantalla pasa a usar las funciones del servidor.
- Si el servidor todavía no tiene esas funciones, la pantalla vuelve sola al camino antiguo. Por eso **da igual qué se publique primero**.
- Pruebas: `tests/pm26/p10-prefiltros-por-funcion-servidor-contract.mjs` (nueva) y la p09 de siempre.

Orden recomendado (cada paso con su autorización):
1. ✅ `APLICAR_B1_produccion.sql` y, justo después, `APLICAR_B2_produccion.sql` (hecho el 12/12).
2. ✅ Comprobación rápida de solo lectura: huella final y las dos funciones que faltaban (hecho).
3. ✅ **Hecho el 13/12** (PR #246 fusionado en `release`, despliegue de Netlify listo): Publicar el programa: llevar esta rama a `release`.
   - Entre el paso 1 y este, el programa de producción actual sigue funcionando. De hecho deja de fallar en el plano de sala y en el conteo de cierre.
   - Lo único que no podría hacer en ese rato es crear o borrar prefiltros (hoy hay 0).
4. ✅ B5 (permisos de tablas) aplicado en producción el 13/12; huella de permisos igual que QA. B6 y B7 (comentarios y retirada de 3 funciones antiguas) aplicados en producción también el 13/12.

## Un cambio que conviene saber: quién ve la lista de empleados

**Ahora.** La ven el Propietario y el Encargado de ese local.

**Con B2.**
- La ve el Propietario.
- El resto solo si su cargo tiene el permiso «Consultar personal» (`PM13_PERSONAL_CONSULTAR`).
- Es lo que ya hace QA, y lo que pide la migración `20261017185011_pm13_p05_empleados_rls_gate.sql` del repositorio.

**En producción hoy** (solo lectura):
- hay 1 Encargado;
- hay 1 empleado;
- ningún cargo tiene ese permiso.

**Consecuencia:** tras B2, ese Encargado dejaría de ver la lista de empleados hasta que se le dé el permiso desde la configuración de cargos. Si debe seguir viéndola, hay que darle ese permiso después de aplicar B2.

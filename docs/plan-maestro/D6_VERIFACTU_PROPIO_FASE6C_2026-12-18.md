# D6 · VERI*FACTU propio: paso 6c, identidad del sistema desde la configuración (18/12/2026)

**Estado:** terminado en la rama `claude/determined-noether-ezmebw`, aplicado en QA y probado con la AEAT de pruebas el 18/12.

- La migración se aplicó en QA el 18/12. Las cuatro funciones instaladas son idénticas a las del archivo (comprobado con md5).
- El trabajador `verifactu-worker-qa` se desplegó como versión 8. Los seis archivos desplegados son idénticos a los de la rama.
- Envío real a la AEAT de pruebas: **aceptado**, con CSV.
- No se ha tocado producción. QA-A1 sigue intacto.

Antecedentes: [diseño de la fase 6](D6_VERIFACTU_PROPIO_FASE6_DISENO_2026-12-18.md), [paso 6a](D6_VERIFACTU_PROPIO_FASE6A_2026-12-18.md), [paso 6b](D6_VERIFACTU_PROPIO_FASE6B_2026-12-18.md).

## 1. Qué resuelve

Cada registro que se envía a la AEAT lleva el bloque `SistemaInformatico`: quién produce el programa (nombre y NIF), cómo se llama, su código, su versión, el número de instalación y tres marcas de uso.

Antes de este paso:

- El productor salía de una tabla de QA (`fabricante_qa`), pero el resto del bloque estaba escrito en el código.
- El número de instalación era siempre «1», sin forma de cambiarlo.
- En producción no había de dónde sacar el productor.

Con el paso 6c:

- **Todo el bloque lo da el servidor** en cada lote, con la función `private.abc_verifactu_sistema_informatico(entorno)`:
  - nombre, código, versión y marcas: los mismos que la declaración responsable (`abc_verifactu_sistema_actual()`, paso 6b);
  - número de instalación: tabla `private.abc_verifactu_instalaciones`, uno por entorno;
  - productor en **pruebas**: el de `fabricante_qa`, como hasta ahora (la AEAT rechazó el marcador con el error 4109);
  - productor en **producción**: el de la declaración responsable **vigente de producción** para la versión en uso. Sin ella, o si el productor no tiene NIF español, la función devuelve nulo.
- **Decisión 1 del propietario (18/12): el productor es persona física.** La declaración responsable guarda ahora el tipo de productor (persona física o entidad) y el texto se adapta:
  - persona física: «Nombre y apellidos de la persona productora», «La persona productora declara…»;
  - entidad: «Razón o denominación social completa de la entidad productora», «La entidad productora declara…».
  - En la pantalla hay un selector «h) El productor es», con «Una persona física» marcado por defecto.

El envío a producción sigue bloqueado en el código (`VF_PRODUCCION_BLOQUEADA`) hasta el paso 6d.

## 2. Fuentes

- Orden HAC/1177/2024, anexo, apartado 2.6: datos del sistema informático en cada registro.
- Orden HAC/1177/2024, art. 15.1, apartados h) e i): nombre y NIF del productor en la declaración.
- XSD `SuministroInformacion.xsd`, tipo `SistemaInformaticoType`. Límites que comprueba el módulo:
  - NombreRazon: 120 caracteres;
  - NIF: 9;
  - NombreSistemaInformatico: 30;
  - IdSistemaInformatico: 2;
  - Version: 50;
  - NumeroInstalacion: 100;
  - las tres marcas: «S» o «N».
- Modelo de declaración de la AEAT (v0.5.1): para una persona física usa «nombre y apellidos».
- La huella no incluye el bloque `SistemaInformatico` (especificación de la huella). Cambiar la identidad no rompe la cadena.

## 3. Qué cambia

| Pieza | Cambio |
|---|---|
| `fiscal/verifactu/registro-xml.mjs` | Acepta el bloque completo, con los límites del XSD y las marcas S/N (`VF_MARCA_INVALIDA`). Lo que no llegue se toma de los valores por defecto. Nueva función `esIdentidadProvisional`: dice si la identidad es la de los marcadores, que nunca vale para producción. |
| `fiscal/verifactu/trabajador.mjs` | `sistemaDesdeLote` traduce el `sistema_informatico` que manda el servidor. Sigue leyendo el formato antiguo (solo NIF y nombre). |
| `fiscal/verifactu/declaracion-responsable.mjs` | `TIPOS_PRODUCTOR` (`PERSONA_FISICA`, `ENTIDAD`). Un tipo no válido da `DR_TIPO_PRODUCTOR_INVALIDO`. El texto de h), i), j) y k) se adapta al tipo. |
| Migración `20261219200000_abc_verifactu_f6c_identidad_sistema_qa.sql` | Tabla de instalaciones y función de identidad. Reemplaza `abc_verifactu_qa_reclamar_lote` y `abc_verifactu_qa_exportar`: son las definiciones de la fase 5b con una sola línea cambiada, la que obtiene la identidad (comprobado con un diff). La normalización de la declaración admite el tipo de productor (campo `h_tipo` si es inválido). No guarda datos de ningún productor. |
| Pantalla (`fuente.js` y copia recuperada) | Selector de tipo de productor en el formulario de la declaración, con mensaje de error propio. |
| `verifactu-worker-qa` | Versión 8, con los módulos nuevos. En el comentario de cabecera, el nombre propio se sustituye por «el propietario». |

Permisos:

- `abc_verifactu_sistema_informatico`: solo `service_role`.
- La tabla de instalaciones: nadie desde la API.
- `abc_verifactu_qa_reclamar_lote`: solo `service_role`.
- `abc_verifactu_qa_exportar`: solo `authenticated`, con el permiso del local, como antes.

## 4. Pruebas

| Prueba | Resultado |
|---|---|
| Módulos: `verifactu-trabajador-contract` (3 pruebas nuevas), `verifactu-declaracion-responsable-contract` (persona física o entidad), `verifactu-registro-xml-contract`, `verifactu-declaracion-ui-static-contract` (selector) | 59 correctas, 0 fallos |
| PGlite `verifactu-f3-cola-envio-pglite-contract`, sección 15 (fase 6c) | `VERIFACTU_F3_COLA=PASS` (231 comprobaciones) |
| `verifactu-f6b-declaracion-pglite-contract` | PASS |
| `f7-preflight-static-contract` (migración nueva excluida y asignada a su prueba) | OK |
| Batería completa (413 pruebas) | Solo falla `tests/netlify-publish-boundary.mjs`, como siempre en este entorno |

La sección 15 de PGlite comprueba, entre otras cosas:

- en pruebas, la identidad es la del fabricante configurado y la del sistema del servidor;
- el lote enviado lleva `NumeroInstalacion`, la versión y las marcas, y pasa el XSD oficial;
- la exportación lleva la misma identidad y su XML pasa el XSD;
- en producción la identidad es nula sin declaración vigente, y también si el productor solo tiene un documento extranjero;
- con una declaración vigente de producción, el productor es el declarado;
- un tipo de productor inventado se rechaza (`h_tipo`); sin tipo sigue valiendo (declaraciones anteriores);
- la migración se puede aplicar dos veces sin pisar el número de instalación;
- la cadena sigue siendo válida.

## 5. Prueba real en QA (18/12)

1. Comprobado en QA: la función devuelve en pruebas el bloque completo (L&A Suite, LA, 1.0.0, instalación «1», marcas S), con un NIF válido. En producción devuelve nulo, porque no hay declaración de producción.
2. Para la prueba se puso el número de instalación de pruebas en «QA-6C» y se activó un momento la entidad de pruebas en QA-A2.
3. Desde el panel VERI*FACTU se subsanó VF-PRUEBAS-000002 (motivo «Prueba paso 6c: identidad del sistema») y se envió con el trabajador v8.
4. La AEAT de pruebas **la aceptó**, con CSV. Es el registro n.º 8 de la cadena de pruebas.
   - La respuesta de la AEAT no repite el bloque `SistemaInformatico`. Lo que demuestra la prueba es que la AEAT acepta el registro construido con la identidad que da el servidor.
   - Que el bloque lleva la instalación configurada lo comprueba la prueba PGlite.
5. En la sección «Declaración responsable» el selector aparece con «Una persona física» marcado. Al elegir «Una sociedad o entidad», la etiqueta cambia a «Razón o denominación social completa». No se firmó nada.
6. QA se dejó como estaba:
   - instalación de pruebas «1»;
   - la entidad normal activa en QA-A2;
   - envío automático desactivado;
   - cadena válida (8 encadenados);
   - QA-A1 intacto (`269370974a89161a8d59534938d4bae0/98`).

Las capturas están solo en el entorno de trabajo, no en el repositorio.

## 6. Qué queda

- **6d:** trabajador de producción separado. Usará `abc_verifactu_sistema_informatico('PRODUCCION')` y se negará a enviar si devuelve nulo o si la identidad es provisional. Necesita la decisión 2 (cómo se firma en producción) y la autorización del propietario.
- **Con 6d:** el propietario firmará la declaración de producción con sus datos reales, como persona física.
  - El servidor solo deja firmarla a un administrador de la plataforma.
  - La pantalla de hoy solo firma en pruebas; la firma de producción se habilitará en 6d.
  - Los datos se escriben en la pantalla, nunca en el chat ni en el código.
- **6e:** primer negocio real (decisión 3).

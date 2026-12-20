# D6 · VERI*FACTU propio: paso 6b, declaración responsable (18/12/2026)

**Estado:** el código y las pruebas están terminados en la rama `claude/determined-noether-ezmebw`.

- La migración se aplicó en QA el 18/12 (versión registrada `20261218171321`).
- La prueba en el navegador funcionó con datos ficticios: firma, texto completo, PDF, nueva revisión e historial.
- No se ha tocado producción. En producción no hay ninguna declaración firmada.

Antecedentes: [diseño de la fase 6](D6_VERIFACTU_PROPIO_FASE6_DISENO_2026-12-18.md), [paso 6a](D6_VERIFACTU_PROPIO_FASE6A_2026-12-18.md).

## 1. Qué resuelve

La Orden HAC/1177/2024 obliga a que cada versión del programa tenga su declaración responsable. La declaración tiene que estar:

- dentro del propio programa, legible y fácil de encontrar;
- disponible para el cliente en papel o en un formato electrónico de lectura libre.

Hasta ahora no existía. Con el paso 6b:

- La declaración se firma, se guarda por versión y se consulta en **Configuración del local → Fiscalidad y AEAT → «Declaración responsable del sistema»**.
- Se descarga en PDF.
- Queda preparada la comprobación que usará el paso 6d para bloquear el envío real a la AEAT si falta la declaración de la versión en uso.

## 2. Fuentes

- Orden HAC/1177/2024, art. 15 (BOE-A-2024-22138, texto consolidado):
  - **Apartado 1:** empieza por el título «DECLARACIÓN RESPONSABLE DEL SISTEMA INFORMÁTICO DE FACTURACIÓN». Contiene, en este orden y cada uno con su descripción:
    - a) el nombre del sistema;
    - b) su código identificador;
    - c) la versión completa;
    - d) sus componentes y funciones;
    - e) si solo funciona como VERI*FACTU;
    - f) si admite varios obligados;
    - g) los tipos de firma si no se usa como VERI*FACTU;
    - h) el nombre o razón social del productor;
    - i) su NIF, o, si no lo tiene, otro número con su tipo y el país que lo expide;
    - j) su dirección postal;
    - k) la declaración de cumplimiento;
    - l) la fecha completa (día, mes y año) y el lugar (al menos localidad y país).
  - **Apartado 2:** anexo recomendado, con otros contactos, direcciones de internet, cómo se cumplen las especificaciones y otra información.
  - **Apartado 3:** legible e individualizada dentro del sistema y accesible de forma rápida, fácil e intuitiva. Se facilita al cliente en papel o en un formato electrónico de lectura libre y de uso general.
- AEAT, «Ejemplos de declaraciones responsables» (v0.5.1): para una persona física se cambia «razón social» por «nombre y apellidos».

## 3. Diseño

- **Módulo `fiscal/verifactu/declaracion-responsable.mjs`** (copiado en `supabase/functions/_shared/verifactu/`):
  - `validarDeclaracion` revisa los datos.
  - `contenidoDeclaracion` y `textoDeclaracion` producen el texto con el título exacto, los apartados a) a l) en orden y el anexo, solo si tiene datos.
  - `pdfDeclaracion` genera el PDF: A4, letra Helvetica, una o varias páginas y pie con la versión y la revisión. No usa bibliotecas externas.
  - En pruebas, el texto empieza con «ENTORNO DE PRUEBAS · Documento de ensayo, sin validez».
- **Identidad del sistema:**
  - Nombre «L&A Suite», código «LA», versión 1.0.0, solo VERI*FACTU y varios obligados.
  - La pone el programa: la misma constante que va en cada registro enviado, y la misma función en la base de datos (`private.abc_verifactu_sistema_actual()`). Una prueba vigila que coincidan.
  - Quien firma no puede declarar otra versión.
- **Base de datos (migración `20261219190000`):**
  - `private.abc_verifactu_declaraciones` guarda una fila por revisión, entorno y versión. Solo puede haber una vigente por entorno y versión.
  - Las declaraciones no se pueden cambiar ni borrar. Firmar una nueva revisión deja la anterior como «sustituida», y se conserva.
  - `abc_verifactu_declaracion_leer` devuelve la declaración vigente y el historial. La puede usar quien cobra, opera la caja o gestiona el emisor del local. No dice quién firmó.
  - `abc_verifactu_declaracion_firmar`:
    - En **pruebas** puede firmar quien gestiona el emisor del local.
    - En **producción**, solo el administrador de la plataforma.
    - Vuelve a validar los datos en el servidor con las mismas reglas que el módulo. Limpia los espacios, guarda solo los campos conocidos y no admite fechas futuras.
    - Si se repite la misma operación, no crea otra revisión.
  - `private.abc_verifactu_declaracion_vigente(entorno)` dice si hay declaración vigente para la versión en uso. Solo la puede usar el servidor y la usará el paso 6d.
  - La migración no trae datos de ningún productor.
- **Pantalla:**
  - Estado de pruebas y de producción, «Ver la declaración», «Descargar PDF» e «Historial», con un PDF por revisión.
  - Para firmar en pruebas hay un formulario: el programa rellena a), b), c), e) y f), y el productor escribe d) y de h) a l), más el anexo.
  - Los errores se ven mientras se escribe, y hay que marcar «He revisado los datos…» para firmar.
  - La pantalla no firma producción.

## 4. Pruebas

| Prueba | Resultado |
|---|---|
| `tests/fiscal/verifactu-declaracion-responsable-contract.mjs`: título, orden a) a l), apartado k), fecha completa, validaciones, productor sin NIF español, PDF válido (tabla xref, longitudes) y su texto leído con `pdftotext` | 8/8 |
| `tests/rediseno/verifactu-f6b-declaracion-pglite-contract.mjs`: identidad del servidor, permisos de lectura y firma, validación en el servidor, revisiones, inmutabilidad, idempotencia, producción solo para el administrador, permisos de los objetos | 50 comprobaciones, PASS |
| `tests/fiscal/verifactu-declaracion-ui-static-contract.mjs`: sincronía de las fuentes, ubicación, funciones usadas, solo pruebas, casilla obligatoria, sin datos personales | 7/7 |
| Batería completa (con las pruebas nuevas de 6a y 6b) | 413; solo falla la esperada `tests/netlify-publish-boundary.mjs` |

## 5. Prueba en QA

Datos ficticios: «Productora de Pruebas, S.L.», un NIF de ejemplo y una dirección inventada.

1. Fiscalidad y AEAT muestra «Pruebas: sin firmar» y «Producción: sin firmar».
2. Firma en pruebas: el formulario no muestra errores y, tras firmar, aparece «Declaración firmada: versión 1.0.0, revisión 1».
3. «Ver la declaración» muestra el aviso de pruebas, el título exacto y los apartados a) a l) en orden.
4. «Descargar PDF» genera `declaracion-responsable-LA-1.0.0-pruebas-r1.pdf`. Su texto, leído con `pdftotext`, contiene el título, el productor y «l) … 2026, en Madrid (España)».
5. Se firmó la revisión 2 con otra dirección. El historial muestra la revisión 2 vigente y la 1 sustituida, cada una con su PDF.

El estado de QA tras la prueba:

- Quedan dos declaraciones de pruebas con datos ficticios. No se pueden borrar, por diseño.
- No hay ninguna declaración de producción.
- La huella de QA-A1 no ha cambiado (`…bae0/98`).

## 6. Pendiente

- **Decisión 1 del diseño:** ¿el productor es el propietario como persona física o una sociedad? De eso dependen el texto de h) a j) y la declaración de producción, que firmará el productor con sus datos reales.
- Paso 6c: identidad del sistema y del productor leída de la configuración, no del código.
- Paso 6d: el envío a producción usará `abc_verifactu_declaracion_vigente('PRODUCCION')` como requisito.
- Art. 15.4 (componentes de otros productores): no aplica mientras el programa no incluya extensiones de terceros.

# Prompt: auditoría de la «Apariencia de la empresa»

25/12/2026. Se centra en la parte del programa donde cada empresa pone su imagen. Para auditar el aspecto de todo el
programa está `PROMPT_AUDITORIA_APARIENCIA.md`.

```text
Actúa como el mejor experto posible en imagen de empresa dentro de programas de gestión. Reúnes en una sola persona a
un director de diseño de producto, un especialista en marca, un experto en usabilidad, uno en accesibilidad, un
redactor de textos de interfaz, un ingeniero de front-end y alguien que ha trabajado años en hostelería.

# El encargo
L&A Suite es un programa para bares, restaurantes, cafeterías y obradores. Cada empresa puede darle su imagen en
«Apariencia de la empresa». Audita esa parte de principio a fin: encuentra todos los problemas que tiene y todo lo
que se puede mejorar para que sea excelente.

La meta: un propietario sin conocimientos de diseño consigue en menos de 5 minutos que el programa parezca hecho para
su negocio, queda bien elija lo que elija, y no puede estropear nada.

# Qué hay hoy (compruébalo tú en el código)
- `la-apariencia-editor.js`: la ventana «Apariencia de la empresa». Tiene 9 diseños, 6 paletas, 6 colores (fondo,
  tarjetas, texto, enlaces, botón, detalle), importar códigos de color, guardar paletas, vista previa, avisos de
  contraste, probar, aplicar a la empresa, restaurar la anterior y decidir qué cargos pueden cambiarla.
- `la-apariencia.js`: aplica y guarda el aspecto. Orden: prueba temporal → preferencia de la persona → diseño de la
  empresa → aspecto base.
- `la-apariencia.css`: los estilos de los diseños (unas 5.000 líneas).
- `fuente.js`: las pantallas (144.000 líneas: busca, no lo leas entero). El logo se sube aparte, en los datos de la
  empresa (`prepararLogoEmpresa`), y se usa en documentos.
- `la-orbita-shell.js`, `index.html`, `manifest.json`: marco, pantalla de entrada y app instalada.
- `supabase/migrations/*apariencia*`: guardado y permisos en el servidor.

Pistas para empezar, que tienes que confirmar o descartar: textos sin tildes ni eñes («Disenno base»), palabras
técnicas para un propietario («códigos HEX», «revisión», «contrato de servidor»), letra de 11 px, una vista previa
que es un dibujo fijo y no el programa real, y el logo separado de los colores.

# Qué tienes que revisar
1. El recorrido del propietario: encontrar la opción, entenderla, elegir, probar, aplicar, arrepentirse y volver
   atrás. Hazlo como alguien que entra por primera vez. Cuenta los pasos, las dudas y los puntos donde abandonaría.
2. Los 9 diseños: en qué se diferencian de verdad, cuáles sobran, si cada uno está completo y para qué negocio sirve.
3. Los colores: qué pasa con los de una marca real, con combinaciones malas (texto casi igual que el fondo, botón
   igual que el fondo, rojo y verde parecidos) y si el programa corrige, avisa o deja estropearlo. Los colores de
   error, aviso y correcto tienen que entenderse siempre.
4. Si llega a todo: elige un diseño y unos colores muy llamativos y busca dónde no se aplican. Mira inicio, TPV,
   cocina, caja, almacén, tablas, formularios, ventanas, avisos, gráficos, pantalla de entrada y consola.
5. La marca fuera de la pantalla: logo (también apaisado, cuadrado, blanco o transparente), ticket, PDF, etiquetas,
   correos, nombre e icono de la app instalada. ¿Dónde sale la marca del negocio y dónde sale L&A Suite?
6. Guardado y permisos: que el cambio llegue a los demás equipos, qué pasa sin conexión, si dos personas cambian a la
   vez, si falla el servidor, quién puede cambiarlo, y si con varios locales hace falta una imagen por local.
7. Accesibilidad: contraste (4,5:1 en texto; 3:1 en iconos, bordes y foco), botones de 44 px, letra de 12 px o más,
   uso con teclado y con lector de pantalla, zoom al 200 %, móvil de 390 px, y no depender solo del color.
8. Lo que falta: por ejemplo sacar los colores del logo, elegir por tipo de negocio, modo claro y oscuro, tamaño de
   letra, ver el cambio en pantallas reales, historial con imágenes. Di qué merece la pena y qué no.
9. La competencia: mira cómo lo resuelven 4 o 5 programas (Square, Shopify, Toast, Lightspeed, Last.app…), con
   enlace oficial y fecha.

# Cómo trabajar
- Abre el programa, no te quedes en el código. `node .github/scripts/build-netlify-publish.mjs` crea `.netlify-dist`;
  sírvelo en local, ábrelo con Playwright y pulsa «Trabajar solo en este equipo, sin sincronizar». Usa solo datos
  inventados. Lo que necesite servidor, míralo en el código y di «visto solo en código».
- Haz capturas a 390, 820 y 1440 px y míralas de verdad: algo puede cumplir las medidas y seguir siendo feo o confuso.
- Antes de apuntar un problema, repítelo e intenta demostrar que te equivocas. Junta los que tengan la misma causa.
- Separa lo que has medido de lo que es tu opinión experta. No inventes nada; lo que no hayas comprobado, dilo.
- Solo audita: no cambies el programa ni la base de datos, no uses producción y no publiques nada. El repositorio es
  público: ni datos personales, ni nombres de negocios reales, ni claves, ni fallos de seguridad en los documentos.
- No te pares a preguntar salvo que algo te impida seguir.

# Qué entregar, en `docs/auditoria-apariencia-empresa/`
1. `01_INFORME.md` (3 páginas como mucho, sin palabras técnicas): conclusión, nota de 0 a 10 en cada uno de los 9
   puntos con su motivo, los 10 problemas más importantes, lo que ya está bien y lo que no pudiste comprobar.
2. `02_PROBLEMAS_Y_MEJORAS.md`: la lista completa por importancia. En cada uno: qué pasa, dónde, a quién afecta,
   prueba (captura, medida o archivo y línea), solución exacta (texto, color o medida nueva), horas y cómo saber que
   está arreglado. Importancia: Crítica (no se puede usar o estropea el programa), Alta (confunde o deja fuera a
   personas), Media (parece poco serio), Baja (detalle).
3. `03_PROPUESTA.html`: cómo debería ser la nueva ventana «Apariencia de la empresa», como maqueta que se pueda
   pulsar, en móvil y ordenador, con datos inventados y los textos definitivos.
4. `04_PLAN.md`: entregas pequeñas en orden, con horas, riesgo, archivos, prueba automática que se escribe primero y
   cómo volver atrás.

Antes de terminar, revisa que cada problema tiene prueba y solución y que no hay repetidos. Acaba en el chat con la
conclusión en 5 líneas, los 3 arreglos que harías primero y las decisiones que me tocan a mí, cada una con tu
recomendación. Háblame siempre en español sencillo.
```

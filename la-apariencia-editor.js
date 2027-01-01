/* ==========================================================================
   L&A Suite - Ventana «Apariencia de la empresa» (org-37, rehecha en APAR-3)
   --------------------------------------------------------------------------
   Permite elegir uno de los nueve estilos, unos colores preparados o los seis
   colores uno a uno, verlo en Inicio, Caja y Ticket, probarlo en el programa
   sin guardar, usarlo en toda la empresa y volver a la apariencia anterior.

   APAR-3: los controles se dibujan una sola vez y al elegir solo cambian las
   marcas, los valores y la vista previa (el foco no salta). Cerrar con cambios
   pregunta antes, y si otra persona guarda a la vez los cambios no se pierden.

   No toca datos de negocio. Lee y escribe solo la clave "apariencia" a través
   del motor la-apariencia.js, que ya la separa por empresa.
   ========================================================================== */
(function () {
  "use strict";
  if (window.__laAparienciaEditor) return;
  window.__laAparienciaEditor = true;

  function motor() { return window.LAApariencia; }

  var dialogo = null;
  var caja = null;
  var ultimoFoco = null;
  var contextoAbierto = null;
  var borrador = null;      /* { diseno, paleta, colores } */
  var revisionLeida = null;
  /* APAR-2 (A05): lo que la empresa tiene de verdad. «Usar en toda la empresa»
     solo se enciende cuando el borrador es distinto. */
  var guardado = null;
  /* APAR-3 (A10): lo que había al abrir (o tras guardar). Si el borrador es
     distinto, cerrar pregunta antes. */
  var claveInicial = null;
  var botonAplicar = null;
  var aplicarBloqueado = false;
  var pestanaPrevia = "inicio";
  var refs = null;

  /* ------------------------------------------------------------- estilos */

  var CSS = [
    /* APAR-1 (A02): la ventana tiene sus propios colores fijos. Antes usaba los
       de la empresa y, con unos colores ilegibles, la ventana para arreglarlos
       tampoco se podía leer. La vista previa sí pinta lo elegido. */
    ".la-ed-fondo,.la-ed-lanzador{--c-bg:#F4F5F7;--c-surface:#FFFFFF;--c-ink:#1C2126;--c-ink-soft:#4A5561;--c-divider:#D5DAE0;--c-line:#6B7682;--c-border-control:#6B7682;--c-accent:#1F4E8C;--c-accent-fill:#1F4E8C;--c-on-accent:#FFFFFF;--c-accent-soft:#E6EEF8;--c-focus-ring:#1F4E8C;--c-amber:#7A4B00;--c-amber-soft:#FFF3DC;--c-red:#A32620;--c-red-soft:#FCE9E7;--c-green:#17663A;--c-green-soft:#E5F4EB;--c-badge-ring:transparent}",
    ".la-ed-fondo{position:fixed;inset:0;z-index:10070;background:rgba(8,14,11,.62);display:flex;align-items:center;justify-content:center;padding:16px}",
    ".la-ed{position:relative;background:var(--c-surface);color:var(--c-ink);border:1px solid var(--c-divider);border-radius:16px;width:min(1100px,100%);max-height:min(92vh,900px);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.35);font-family:var(--la-font);font-size:14px}",
    ".la-ed header{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--c-divider)}",
    ".la-ed header h2{margin:0;font-size:18px;font-weight:700;flex:1}",
    ".la-ed .la-ed-cuerpo{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0;overflow:auto;flex:1}",
    ".la-ed .la-ed-col{padding:16px 18px;min-width:0}",
    ".la-ed .la-ed-col+.la-ed-col{border-left:1px solid var(--c-divider)}",
    ".la-ed h3{font-size:15px;font-weight:700;margin:0 0 4px}",
    ".la-ed .la-ed-ayuda{margin:0 0 10px;font-size:13px;color:var(--c-ink-soft)}",
    ".la-ed .la-ed-bloque{margin-bottom:20px}",
    ".la-ed-rejilla{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px}",
    ".la-ed-opcion{min-height:44px;width:100%;text-align:left;padding:9px 11px;border-radius:10px;border:1px solid var(--c-border-control);background:var(--c-bg);color:var(--c-ink);cursor:pointer;font:600 14px/1.25 var(--la-font)}",
    ".la-ed-opcion small{display:block;font-weight:400;font-size:13px;color:var(--c-ink-soft);margin-top:2px}",
    /* AP-4B (AP-41): miniatura de cada diseño con su menú, una tarjeta y un botón. */
    ".la-ed-mini{display:flex;width:120px;height:72px;max-width:100%;border-radius:8px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(0,0,0,.18);margin-bottom:8px}",
    ".la-ed-mini .mini-menu{width:24px;flex:none}",
    ".la-ed-mini .mini-cuerpo{flex:1;display:flex;flex-direction:column;gap:6px;padding:8px}",
    ".la-ed-mini .mini-tarjeta{flex:1;border-radius:5px;border-width:1px;border-style:solid}",
    ".la-ed-mini .mini-boton{height:14px;width:62%;border-radius:4px}",
    ".la-ed-opcion[aria-pressed='true']{border:2px solid var(--c-accent-fill);background:var(--c-accent-soft)}",
    ".la-ed-muestra{display:flex;gap:3px;margin-top:6px}",
    ".la-ed-muestra>span{flex:1;height:14px;border-radius:4px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)}",
    ".la-ed-guardada{display:flex;flex-direction:column;gap:4px}",
    ".la-ed-guardada .la-ed-btn{min-height:44px}",
    ".la-ed-campos{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}",
    ".la-ed-campo{display:flex;align-items:center;gap:8px}",
    ".la-ed-campo label{flex:0 0 92px;font-size:14px;font-weight:600}",
    ".la-ed-campo label small{display:block;font-weight:400;font-size:13px;color:var(--c-ink-soft)}",
    ".la-ed-campo input[type='color']{width:44px;height:44px;padding:0;border:1px solid var(--c-border-control);border-radius:8px;background:none;cursor:pointer;flex:0 0 44px}",
    ".la-ed-campo input[type='text']{flex:1;min-width:0;min-height:44px;border:1px solid var(--c-border-control);border-radius:8px;background:var(--c-bg);color:var(--c-ink);padding:0 10px;font:600 14px/1 ui-monospace,monospace;text-transform:uppercase}",
    ".la-ed details{border:1px solid var(--c-divider);border-radius:10px;padding:0 12px}",
    ".la-ed summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:600}",
    ".la-ed details[open]{padding-bottom:12px}",
    ".la-ed textarea{width:100%;min-height:72px;border:1px solid var(--c-border-control);border-radius:8px;background:var(--c-bg);color:var(--c-ink);padding:8px 10px;font:14px/1.4 ui-monospace,monospace;box-sizing:border-box}",
    ".la-ed input[type='text'].la-ed-nombre{width:100%;min-height:44px;border:1px solid var(--c-border-control);border-radius:8px;background:var(--c-bg);color:var(--c-ink);padding:0 10px;font:14px/1 var(--la-font);text-transform:none;box-sizing:border-box}",
    ".la-ed-fila{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}",
    /* APAR-5 (A19): cambios anteriores, con miniatura de sus seis colores. */
    ".la-ed-historial ul{list-style:none;margin:0 0 4px;padding:0;display:grid;gap:6px}",
    ".la-ed-historial li{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:8px 10px;border:1px solid var(--c-divider);border-radius:10px;background:var(--c-bg)}",
    ".la-ed-miniatura{display:grid;grid-template-columns:repeat(3,12px);grid-auto-rows:12px;gap:2px;flex:none}",
    ".la-ed-miniatura span{border-radius:3px;border:1px solid rgba(0,0,0,.18)}",
    ".la-ed-historial-texto{flex:1;min-width:150px;font-size:14px;font-weight:600}",
    ".la-ed-historial-texto small{display:block;font-weight:400;font-size:13px;color:var(--c-ink-soft);margin-top:2px}",
    ".la-ed-ahora{font:700 13px/1 var(--la-font);color:var(--c-green);padding:0 6px}",
    ".la-ed-historial p{margin:0 0 6px;font-size:13px;color:var(--c-ink-soft)}",
    ".la-ed-btn{min-height:44px;padding:0 14px;border-radius:10px;border:1px solid var(--c-border-control);background:var(--c-bg);color:var(--c-ink);font:600 14px/1 var(--la-font);cursor:pointer}",
    ".la-ed-btn.primario{background:var(--c-accent-fill);color:var(--c-on-accent);border-color:var(--c-accent-fill)}",
    ".la-ed-btn[disabled]{opacity:.55;cursor:not-allowed}",
    ".la-ed footer{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 18px;border-top:1px solid var(--c-divider);background:var(--c-bg)}",
    ".la-ed footer .la-ed-espacio{flex:1}",
    /* AP-4B (AP-78): en el móvil, lo secundario va en «⋯»; «Usar en toda la empresa» siempre a la vista. */
    ".la-ed-secundarias{display:flex;flex-wrap:wrap;gap:8px}",
    /* AP-4C (AP-79 y AP-80): ventana «Este equipo» y casilla de la empresa. */
    ".la-ed.la-equipo{width:min(480px,100%)}",
    ".la-equipo .la-equipo-cuerpo{padding:16px 18px;overflow:auto;flex:1}",
    ".la-equipo fieldset{border:0;padding:0;margin:0 0 14px}",
    ".la-equipo legend{font-weight:700;font-size:15px;margin-bottom:8px;padding:0}",
    ".la-equipo-opcion,.la-ed-casilla{display:flex;gap:10px;align-items:flex-start;min-height:44px;padding:10px 12px;border:1px solid var(--c-border-control);border-radius:10px;margin-bottom:8px;cursor:pointer;background:var(--c-bg)}",
    ".la-equipo-opcion input,.la-ed-casilla input{width:20px;height:20px;margin:2px 0 0;flex:none;accent-color:var(--c-accent-fill)}",
    ".la-equipo-opcion b{display:block;font:600 15px/1.3 var(--la-font)}",
    ".la-equipo-opcion small{display:block;font-size:13px;color:var(--c-ink-soft);margin-top:2px}",
    ".la-equipo-opcion:has(input:disabled){opacity:.6;cursor:not-allowed}",
    ".la-ed-casilla span{font:600 14px/1.35 var(--la-font)}",
    ".la-ed-mas{display:none}",
    ".la-ed-mensajes:empty{display:none}",
    ".la-ed-mensajes{padding:10px 18px 0}",
    ".la-ed-mensaje{font-size:14px;padding:8px 10px;border-radius:8px;margin-bottom:10px}",
    ".la-ed-mensaje .la-ed-btn{margin-top:8px}",
    ".la-ed-mensaje.aviso{background:var(--c-amber-soft);color:var(--c-amber);border:1px solid var(--c-amber)}",
    ".la-ed-mensaje.error{background:var(--c-red-soft);color:var(--c-red);border:1px solid var(--c-red)}",
    ".la-ed-mensaje.ok{background:var(--c-green-soft);color:var(--c-green);border:1px solid var(--c-green)}",
    /* APAR-2 (A22): el «todo bien» es verde y con su marca; antes parecía un error. */
    ".la-ed-mensaje.ok::before{content:\"\\2713 \";font-weight:700}",
    /* APAR-3 (A07): vista previa con Inicio, Caja y Ticket. */
    ".la-ed-pestanas{display:inline-flex;border:1px solid var(--c-border-control);border-radius:10px;overflow:hidden;margin-bottom:10px}",
    ".la-ed-pestanas button{min-height:44px;padding:0 16px;border:0;background:var(--c-bg);color:var(--c-ink);font:600 14px/1 var(--la-font);cursor:pointer}",
    ".la-ed-pestanas button[aria-selected='true']{background:var(--c-accent-fill);color:var(--c-on-accent)}",
    ".la-ed-previa{border:1px solid var(--c-divider);border-radius:12px;overflow:hidden}",
    ".la-ed-previa .pantalla{padding:12px;display:flex;flex-direction:column;gap:10px;min-height:260px}",
    ".la-ed-previa .barra{border-radius:8px;padding:10px 12px;font:700 14px/1.2 var(--la-font);display:flex;justify-content:space-between;gap:8px}",
    ".la-ed-previa .barra span{font-weight:400;font-size:13px}",
    /* APAR-4 (A12): el logo del negocio, sobre blanco, en el menú y en el ticket. */
    ".la-ed-previa .barra .marca{display:flex;align-items:center;gap:8px;min-width:0}",
    ".la-ed-previa .barra .logo{display:inline-flex;align-items:center;justify-content:center;border-radius:6px;padding:2px 4px;height:28px;max-width:96px}",
    ".la-ed-previa .barra .logo img{max-height:24px;max-width:88px;object-fit:contain;display:block}",
    ".la-ed-previa .papel .logo-papel{display:block;margin:0 auto 6px;max-width:40%;max-height:44px;object-fit:contain}",
    ".la-ed .la-ed-logo-caja{display:flex;align-items:center;justify-content:center;min-height:72px;border:1px solid var(--c-divider);border-radius:10px;background:#FFFFFF;padding:8px;margin-bottom:8px}",
    ".la-ed .la-ed-logo-caja img{max-height:64px;max-width:220px;object-fit:contain}",
    ".la-ed .la-ed-logo-caja .vacio{color:#555B63;font-size:13px}",
    ".la-ed .la-ed-logo-caja.oscura{background:#1F2328}",
    /* El selector de archivo del navegador habla en su idioma («Choose File»).
       Se esconde a la vista y lo abre un botón propio, que es su etiqueta. */
    ".la-ed .la-ed-archivo{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);border:0;white-space:nowrap}",
    ".la-ed .la-ed-elegir{display:inline-flex;align-items:center}",
    ".la-ed .la-ed-archivo:disabled + .la-ed-elegir{opacity:.5;cursor:not-allowed}",
    ".la-ed .la-ed-archivo:focus-visible + .la-ed-elegir{outline:3px solid var(--c-focus,#1A73E8);outline-offset:2px}",
    ".la-ed .la-ed-papel{max-height:40px;max-width:120px;object-fit:contain;border:1px solid var(--c-divider);border-radius:8px;background:#FFFFFF;padding:2px}",
    ".la-ed .la-ed-subtitulo{margin:12px 0 4px;font-size:14px;font-weight:700}",
    ".la-ed-previa .titulo{font:700 17px/1.2 var(--la-font);margin:2px 0}",
    ".la-ed-previa .tarjeta{border-radius:10px;padding:12px;border-width:1px;border-style:solid}",
    ".la-ed-previa .tarjeta b{display:block;font-size:14px;margin-bottom:4px}",
    ".la-ed-previa .tarjeta span{font-size:13px}",
    ".la-ed-previa .linea{display:flex;justify-content:space-between;font-size:14px;padding:3px 0}",
    ".la-ed-previa .linea.total{font-weight:700;border-top-width:1px;border-top-style:solid;margin-top:4px;padding-top:7px}",
    ".la-ed-previa .enlace{font-size:14px;text-decoration:underline}",
    ".la-ed-previa .aviso{border-radius:8px;padding:8px 10px;font-size:13px;border-width:1px;border-style:solid}",
    ".la-ed-previa .boton{display:block;text-align:center;border-radius:9px;padding:13px 14px;font:700 15px/1 var(--la-font)}",
    ".la-ed-previa .papel{background:#FFFFFF;color:#111111;width:min(280px,100%);margin:0 auto;padding:14px 16px;border:1px dashed #9AA3AD;font:14px/1.4 ui-monospace,monospace}",
    ".la-ed-previa .papel .centro{text-align:center}",
    ".la-ed-previa .papel b{font-size:15px}",
    ".la-ed-previa .nota{font-size:13px;color:#4A5561;background:#F4F5F7;padding:8px 12px;margin:0}",
    /* APAR-3 (A10): la pregunta antes de cerrar con cambios. */
    ".la-ed-pregunta{position:absolute;inset:0;z-index:3;background:rgba(244,245,247,.94);display:flex;align-items:center;justify-content:center;padding:16px}",
    ".la-ed-pregunta>div{background:var(--c-surface);border:1px solid var(--c-divider);border-radius:14px;padding:18px;max-width:420px;box-shadow:0 12px 30px rgba(0,0,0,.2)}",
    ".la-ed-pregunta h3{font-size:17px;margin:0 0 6px}",
    ".la-ed-pregunta p{margin:0 0 14px;font-size:14px;color:var(--c-ink-soft)}",
    ".la-ed :focus-visible{outline:3px solid var(--c-focus-ring);outline-offset:2px}",
    ".la-ed-lanzador[hidden]{display:none!important}",
    ".la-ed-lanzador{position:fixed;right:14px;bottom:max(14px,env(safe-area-inset-bottom));z-index:10040;min-height:44px;padding:0 14px;border-radius:22px;border:1px solid var(--c-accent-fill);background:var(--c-surface);color:var(--c-ink);font:600 14px/1 var(--la-font);cursor:pointer;box-shadow:0 8px 22px rgba(0,0,0,.18)}",
    /* APAR-3 (A17): en pantalla estrecha, la vista previa va arriba y fija para
       ver el resultado mientras se elige. */
    "@media(max-width:860px){.la-ed .la-ed-cuerpo{display:flex;flex-direction:column}.la-ed .la-ed-col{flex-shrink:0}.la-ed .la-ed-col+.la-ed-col{border-left:0}.la-ed .la-ed-col-previa{order:-1;position:sticky;top:0;z-index:2;max-height:120px;overflow:auto;background:var(--c-surface);border-bottom:1px solid var(--c-divider);padding:10px 12px}.la-ed .la-ed-previa .pantalla{min-height:0}.la-ed .la-ed-secundarias{display:none}.la-ed .la-ed-secundarias.abierta{display:flex;order:3;flex-basis:100%}.la-ed .la-ed-mas{display:inline-flex;align-items:center;justify-content:center;min-width:44px;font-size:20px}}",
    "@media(prefers-reduced-motion:reduce){.la-ed,.la-ed-fondo{transition:none!important;animation:none!important}}"
  ].join("\n");

  function inyectarEstilos() {
    if (document.getElementById("la-ed-estilos")) return;
    var tag = document.createElement("style");
    tag.id = "la-ed-estilos";
    tag.textContent = "@layer base, componentes, disenos, impresion;@layer componentes{" + CSS + "}"; // AP-5D: en capa
    document.head.appendChild(tag);
  }

  /* ------------------------------------------------------------ utilidades */

  function el(etiqueta, props, hijos) {
    var nodo = document.createElement(etiqueta);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "texto") nodo.textContent = props[k];
      else if (k.indexOf("on") === 0) nodo.addEventListener(k.slice(2), props[k]);
      else if (props[k] != null) nodo.setAttribute(k, props[k]);
    });
    (hijos || []).forEach(function (h) { if (h) nodo.appendChild(h); });
    return nodo;
  }

  /* Los colores se ponen con el estilo del elemento (no con el atributo): así
     el navegador los guarda como rgb() y ninguna regla de la hoja que busque
     un color escrito los cambia por su cuenta (A07). */
  function pinta(nodo, fondo, texto, borde) {
    if (fondo) nodo.style.backgroundColor = fondo;
    if (texto) nodo.style.color = texto;
    if (borde) nodo.style.borderColor = borde;
    return nodo;
  }

  function muestra(colores) {
    var m = motor();
    return el("span", { class: "la-ed-muestra", "aria-hidden": "true" }, m.CAMPOS.map(function (campo) {
      return pinta(el("span"), colores[campo.id]);
    }));
  }

  function coloresDelBorrador() {
    var m = motor();
    if (borrador.colores) return borrador.colores;
    if (borrador.paleta) {
      var p = m.coloresDePaleta(borrador.paleta);
      if (p) return p;
    }
    return m.coloresDe({ diseno: borrador.diseno });
  }

  function claveConfig(c) {
    return JSON.stringify(c ? [c.diseno || null, c.paleta || null, c.colores || null] : null);
  }
  /* APAR-4 (A12): el logo es el de la ficha de empresa. Se compara aparte porque
     se guarda aparte (con los datos de la empresa, no con los colores). */
  function claveLogo(c) {
    return c ? JSON.stringify([c.logo || "", c.logoPapel || "", c.logoClaro === true]) : "";
  }
  function claveTodo(c) { return claveConfig(c) + "|" + claveLogo(c); }
  function coloresCambiados() { return claveConfig(borrador) !== claveConfig(guardado); }
  function logoCambiado() { return claveLogo(borrador) !== claveLogo(guardado); }
  function hayCambios() {
    return coloresCambiados() || logoCambiado();
  }
  function cambiosSinGuardar() {
    return Boolean(borrador) && claveTodo(borrador) !== claveInicial;
  }
  function puenteLogo() {
    var p = window.__laLogoEmpresa;
    return p && typeof p.leer === "function" ? p : null;
  }
  function datosLogo(origen) {
    return { logo: (origen && origen.logo) || "", logoPapel: (origen && origen.logoPapel) || "", logoClaro: Boolean(origen && origen.logoClaro === true) };
  }
  /* El logo que se pone sobre blanco: la versión para el papel o, si el logo no
     es blanco, el logo. Es la misma regla que usa el programa (logoParaPapelAPAR4). */
  function logoSobreBlanco(c) {
    if (!c) return "";
    if (c.logoPapel) return c.logoPapel;
    return c.logo && c.logoClaro !== true ? c.logo : "";
  }
  function actualizarAplicar() {
    if (botonAplicar) botonAplicar.disabled = aplicarBloqueado || !hayCambios();
  }
  function mismosColores(a, b) {
    var m = motor();
    return Boolean(a && b) && m.CAMPOS.every(function (c) { return String(a[c.id]).toUpperCase() === String(b[c.id]).toUpperCase(); });
  }
  function nombreNegocio() {
    var n = window.__empresaActivaNombreParaApariencia;
    return typeof n === "string" && n.trim() ? n.trim() : "Tu negocio";
  }

  /* ------------------------------------------------------------- mensajes */

  function mostrarMensaje(tipo, texto, extra) {
    if (!refs) return;
    refs.mensajes.innerHTML = "";
    refs.mensajes.appendChild(el("div", { class: "la-ed-mensaje " + tipo }, [
      el("span", { texto: texto }), extra ? el("div", {}, [extra]) : null
    ]));
  }
  function limpiarMensaje() { if (refs) refs.mensajes.innerHTML = ""; }

  /* ---------------------------------------------------- bloques (una vez) */

  var AVISO_LOGO_BLANCO = "Tu logo es blanco. En el ticket no se vería: sube también una versión oscura.";

  /* APAR-4 (A12 y A24): el logo es el paso 1. Es el mismo dato que la ficha de
     empresa: lo que se elige aquí se guarda allí al pulsar «Usar en toda la empresa». */
  function bloqueLogo() {
    var seccion = el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "logo" }, [el("h3", { texto: "1. Logo" })]);
    var p = puenteLogo();
    if (!p) {
      seccion.appendChild(el("p", { class: "la-ed-ayuda", texto: "El logo se cambia en Locales de la empresa → Ficha de empresa." }));
      return seccion;
    }
    function entrada(clave, etiqueta) {
      var id = "la-ed-logo-" + clave;
      var input = el("input", { type: "file", id: id, class: "la-ed-archivo", accept: "image/png,image/jpeg,image/webp", "data-la-ed-logo": clave, "aria-label": etiqueta });
      input.addEventListener("change", async function () {
        var archivo = input.files && input.files[0];
        if (!archivo) return;
        try {
          var r = await p.preparar(archivo);
          if (!refs || !borrador) return;
          if (clave === "principal") { borrador.logo = r.logo || ""; borrador.logoClaro = r.claro === true; }
          else borrador.logoPapel = r.logo || "";
          limpiarMensaje();
          actualizar();
        } catch (e) {
          mostrarMensaje("error", (e && e.message) || "No se ha podido preparar el logo. Prueba con un PNG, JPG o WEBP.");
        }
        try { input.value = ""; } catch (e) {}
      });
      var boton = el("label", { for: id, class: "la-ed-btn la-ed-elegir", "aria-hidden": "true" });
      refs.textosElegir = refs.textosElegir || {};
      refs.textosElegir[clave] = boton;
      return el("span", {}, [input, boton]);
    }
    refs.logoImg = el("img", { "data-la-ed-logo-actual": "", alt: "Logo actual" });
    refs.logoVacio = el("span", { class: "vacio", texto: "Todavía no hay logo" });
    refs.logoQuitar = el("button", { type: "button", class: "la-ed-btn", texto: "Quitar logo", onclick: function () { borrador.logo = ""; borrador.logoClaro = false; actualizar(); } });
    refs.logoAviso = el("div");
    refs.papelImg = el("img", { class: "la-ed-papel", "data-la-ed-logo-papel": "", alt: "Versión para el papel" });
    refs.papelQuitar = el("button", { type: "button", class: "la-ed-btn", texto: "Quitar la versión para el papel", onclick: function () { borrador.logoPapel = ""; actualizar(); } });
    var envolturas = [entrada("principal", "Subir el logo"), entrada("papel", "Subir la versión del logo para el papel")];
    refs.entradasLogo = envolturas.map(function (e) { return e.querySelector("input"); });
    [
      el("p", { class: "la-ed-ayuda", texto: "Sale en el menú, en el ticket (en gris, debajo del QR) y en los informes. Es el mismo de la ficha de empresa." }),
      el("div", { class: "la-ed-logo-caja" }, [refs.logoImg, refs.logoVacio]),
      el("div", { class: "la-ed-fila" }, [envolturas[0], refs.logoQuitar]),
      refs.logoAviso,
      el("p", { class: "la-ed-subtitulo", texto: "Versión para el papel (opcional)" }),
      el("p", { class: "la-ed-ayuda", texto: "Se usa en el ticket y en los informes impresos. Útil si tu logo es claro." }),
      el("div", { class: "la-ed-fila" }, [refs.papelImg, envolturas[1], refs.papelQuitar])
    ].forEach(function (n) { seccion.appendChild(n); });
    return seccion;
  }

  function pintarLogo() {
    if (!refs || !refs.logoImg) return;
    if (borrador.logo) refs.logoImg.setAttribute("src", borrador.logo); else refs.logoImg.removeAttribute("src");
    refs.logoImg.hidden = !borrador.logo;
    refs.logoVacio.hidden = Boolean(borrador.logo);
    /* Un logo blanco se enseña sobre oscuro: sobre blanco no se vería. */
    refs.logoImg.parentNode.classList.toggle("oscura", Boolean(borrador.logo && borrador.logoClaro));
    refs.logoQuitar.hidden = !borrador.logo;
    if (borrador.logoPapel) refs.papelImg.setAttribute("src", borrador.logoPapel); else refs.papelImg.removeAttribute("src");
    refs.papelImg.hidden = !borrador.logoPapel;
    refs.papelQuitar.hidden = !borrador.logoPapel;
    refs.textosElegir.principal.textContent = borrador.logo ? "Cambiar logo" : "Subir logo";
    refs.textosElegir.papel.textContent = borrador.logoPapel ? "Cambiar versión para el papel" : "Subir versión para el papel";
    /* El aviso se pone y se quita (no solo se esconde) para que un lector de
       pantalla lo anuncie al aparecer. */
    refs.logoAviso.innerHTML = "";
    if (borrador.logo && borrador.logoClaro && !borrador.logoPapel) {
      refs.logoAviso.appendChild(el("div", { class: "la-ed-mensaje aviso", role: "status", texto: AVISO_LOGO_BLANCO }));
    }
  }

  /* AP-4B (AP-41): cómo se ve cada diseño, con sus colores ya corregidos. */
  function miniatura(id) {
    var m = motor();
    var r = m.resolverColores(m.coloresDe({ diseno: id }));
    return pinta(el("span", { class: "la-ed-mini", "aria-hidden": "true" }, [
      pinta(el("span", { class: "mini-menu" }), r.chrome),
      el("span", { class: "mini-cuerpo" }, [
        pinta(el("span", { class: "mini-tarjeta" }), r.tarjetas, null, r.borde),
        pinta(el("span", { class: "mini-boton" }), r.boton)
      ])
    ]), r.fondo);
  }

  function bloqueEstilo() {
    var m = motor();
    var opciones = m.DISENOS.map(function (d) {
      return el("button", {
        type: "button", class: "la-ed-opcion", "data-la-ed-id": d.id, "aria-pressed": "false",
        onclick: function () { borrador.diseno = d.id; actualizar(); }
      }, [miniatura(d.id), el("span", { texto: d.nombre }), el("small", { texto: d.resumen })]);
    });
    refs.estilos = opciones;
    return el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "estilo" }, [
      el("h3", { texto: "2. Estilo" }),
      el("p", { class: "la-ed-ayuda", texto: "Cambia el aire de todo el programa: la portada, el menú y la letra de los títulos." }),
      el("div", { class: "la-ed-rejilla" }, opciones)
    ]);
  }

  function bloquePaleta() {
    var m = motor();
    var muestraOriginal = el("span", { class: "la-ed-muestra", "aria-hidden": "true" });
    var originales = el("button", {
      type: "button", class: "la-ed-opcion", "data-la-ed-id": "originales", "aria-pressed": "false",
      onclick: function () { borrador.paleta = null; borrador.colores = null; actualizar(); }
    }, [el("span", { texto: "Colores originales" }), el("small", { texto: "Los del estilo elegido" }), muestraOriginal]);
    refs.originales = originales;
    refs.muestraOriginal = muestraOriginal;
    refs.paletas = m.PALETAS.map(function (p) {
      return el("button", {
        type: "button", class: "la-ed-opcion", "data-la-ed-id": p.id, "aria-pressed": "false",
        onclick: function () { borrador.paleta = p.id; borrador.colores = null; actualizar(); }
      }, [el("span", { texto: p.nombre }), muestra(p)]);
    });
    refs.guardadas = el("div", { class: "la-ed-rejilla", style: "margin-top:8px" });
    return el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "paleta" }, [
      el("h3", { texto: "3. Color de tu marca" }),
      el("p", { class: "la-ed-ayuda", texto: "Elige unos colores ya preparados. Si quieres, los ajustas uno a uno en el paso 4." }),
      el("div", { class: "la-ed-rejilla" }, [originales].concat(refs.paletas)),
      refs.guardadas
    ]);
  }

  /* Las paletas guardadas en este equipo cambian al guardar o borrar: solo se
     redibuja su lista. */
  function pintarGuardadas() {
    var m = motor();
    var lista = m.leerBiblioteca();
    refs.guardadas.innerHTML = "";
    refs.botonesGuardadas = [];
    lista.forEach(function (p) {
      var colores = { fondo: p.fondo, tarjetas: p.tarjetas, texto: p.texto, enlaces: p.enlaces, boton: p.boton, detalle: p.detalle };
      var opcion = el("button", {
        type: "button", class: "la-ed-opcion", "data-la-ed-id": "guardada:" + p.nombre, "aria-pressed": "false",
        onclick: function () { borrador.paleta = null; borrador.colores = colores; actualizar(); }
      }, [el("span", { texto: p.nombre }), el("small", { texto: "Guardada en este equipo" }), muestra(colores)]);
      opcion.__colores = colores;
      refs.botonesGuardadas.push(opcion);
      var borrar = el("button", {
        type: "button", class: "la-ed-btn", texto: "Borrar",
        "data-la-ed-borrar-paleta": p.nombre, "aria-label": "Borrar la paleta " + p.nombre,
        onclick: function () {
          var r = m.borrarDeBiblioteca(p.nombre);
          if (!r.ok) { mostrarMensaje("error", "No se ha podido borrar la paleta «" + p.nombre + "»."); return; }
          pintarGuardadas();
          actualizar();
          refs.originales.focus();
          mostrarMensaje("ok", "Paleta «" + p.nombre + "» borrada de este equipo.");
        }
      });
      refs.guardadas.appendChild(el("div", { class: "la-ed-guardada" }, [opcion, borrar]));
    });
  }

  function bloqueColores() {
    var m = motor();
    refs.campos = {};
    var campos = m.CAMPOS.map(function (campo) {
      var texto = el("input", { type: "text", id: "la-ed-" + campo.id, maxlength: "7", spellcheck: "false", autocomplete: "off" });
      var color = el("input", { type: "color", "aria-label": campo.etiqueta + ": elegir en la paleta del equipo" });
      function cambiar(nuevo) {
        var hex = m.normalizarHex(nuevo);
        if (!hex) return;
        var base = Object.assign({}, coloresDelBorrador());
        base[campo.id] = hex;
        borrador.colores = base;
        borrador.paleta = null;
        actualizar();
      }
      color.addEventListener("input", function () { cambiar(color.value); });
      texto.addEventListener("change", function () {
        if (!m.normalizarHex(texto.value)) {
          texto.setAttribute("aria-invalid", "true");
          mostrarMensaje("error", "«" + texto.value + "» no es un color válido. Escribe # y seis cifras o letras, por ejemplo #14432F.");
          return;
        }
        texto.removeAttribute("aria-invalid");
        cambiar(texto.value);
      });
      refs.campos[campo.id] = { texto: texto, color: color };
      return el("div", { class: "la-ed-campo" }, [
        el("label", { for: "la-ed-" + campo.id }, [document.createTextNode(campo.etiqueta), el("small", { texto: campo.ayuda || "" })]),
        color, texto
      ]);
    });
    return el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "colores" }, [
      el("h3", { texto: "4. Ajustar cada color" }),
      el("p", { class: "la-ed-ayuda", texto: "Si algún color no se leería bien, el programa lo aclara u oscurece lo justo y te lo dice." }),
      el("div", { class: "la-ed-campos" }, campos)
    ]);
  }

  function bloqueMas() {
    var m = motor();
    var area = el("textarea", {
      "aria-label": "Colores para pegar",
      placeholder: "Pega cinco o seis colores, por ejemplo: #14432F #F6F4EE #FFFFFF #1B211E #846622"
    });
    var nombre = el("input", { type: "text", class: "la-ed-nombre", placeholder: "Nombre para estos colores", "aria-label": "Nombre para guardar estos colores" });
    var pegar = el("button", {
      type: "button", class: "la-ed-btn", texto: "Usar los colores pegados",
      onclick: function () {
        var r = m.importarHex(area.value, coloresDelBorrador());
        if (!r.ok) {
          mostrarMensaje("error", "Hacen falta cinco o seis colores válidos. Se han encontrado " + r.encontrados + ".");
          return;
        }
        borrador.colores = r.colores;
        borrador.paleta = null;
        actualizar();
        mostrarMensaje("ok", r.conservadoSexto
          ? "Listo. Se han usado cinco colores; el de «Detalle» se queda como estaba."
          : "Listo. Se han usado los seis colores.");
      }
    });
    var guardar = el("button", {
      type: "button", class: "la-ed-btn", texto: "Guardar estos colores",
      onclick: function () {
        var n = nombre.value.trim();
        if (!n) { mostrarMensaje("error", "Escribe un nombre para guardar estos colores."); nombre.focus(); return; }
        var r = m.guardarEnBiblioteca(n, coloresDelBorrador());
        if (!r.ok) { mostrarMensaje("error", "No se han podido guardar estos colores."); return; }
        pintarGuardadas();
        actualizar();
        mostrarMensaje("ok", r.reemplazada
          ? "Se ha actualizado «" + n + "» en este equipo."
          : "Guardado «" + n + "» en este equipo. Lo tienes en el paso 3.");
      }
    });
    return el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "mas" }, [
      el("details", {}, [
        el("summary", { texto: "Pegar o guardar colores" }),
        el("p", { class: "la-ed-ayuda", texto: "Útil si tienes los colores de tu marca apuntados. Lo que guardes aquí solo queda en este equipo." }),
        area,
        el("div", { class: "la-ed-fila" }, [nombre]),
        el("div", { class: "la-ed-fila" }, [pegar, guardar])
      ])
    ]);
  }

  /* -------------------------------------------- cambios anteriores (A19) */
  /* APAR-5 (A19): los últimos 10 cambios de la empresa, del servidor. Elegir uno
     no guarda nada: lo carga en la ventana para verlo en la vista previa, y se
     guarda con «Usar en toda la empresa», como cualquier otro cambio. */
  var historial = { estado: "sin-pedir", revisiones: [] };

  function nombreDiseno(id) {
    var d = motor().DISENOS.filter(function (x) { return x.id === id; })[0];
    return d ? d.nombre : id;
  }
  function nombreColores(c) {
    if (c.colores) return "colores propios";
    if (c.paleta) {
      var p = motor().PALETAS.filter(function (x) { return x.id === c.paleta; })[0];
      if (p) return p.nombre;
    }
    return "sus colores";
  }
  function fechaCambio(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      return d.toLocaleString("es-ES", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return d.toISOString().slice(0, 16).replace("T", " "); }
  }

  function cargarEnVentana(config, texto) {
    borrador = Object.assign({ diseno: config.diseno, paleta: config.paleta || null, colores: config.colores || null }, datosLogo(borrador));
    actualizar();
    mostrarMensaje("ok", texto);
  }

  function bloqueHistorial() {
    refs.historial = el("div", { class: "la-ed-historial" });
    var original = el("button", {
      type: "button", class: "la-ed-btn", "data-la-ed-accion": "original", texto: "Volver a la apariencia original",
      onclick: function () {
        cargarEnVentana({ diseno: "orbita" },
          "Cargada la apariencia original: Órbita con sus colores. Mírala en la vista previa y pulsa «Usar en toda la empresa» para quedártela.");
      }
    });
    return el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "historial" }, [
      el("h3", { texto: "Cambios anteriores" }),
      el("p", { class: "la-ed-ayuda", texto: "Los últimos 10 cambios de toda la empresa. Al elegir uno se carga aquí, para verlo antes de guardarlo." }),
      refs.historial,
      el("div", { class: "la-ed-fila" }, [original])
    ]);
  }

  async function cargarHistorial() {
    var m = motor();
    if (!refs || !refs.historial) return;
    historial = { estado: "cargando", revisiones: [] };
    pintarHistorial();
    var r = await m.leerHistorial();
    if (!dialogo || contextoAbierto !== m.contexto()) return;
    if (r.ok) historial = { estado: "listo", revisiones: r.revisiones };
    else if (r.motivo === "contrato-no-desplegado" || r.motivo === "sin-permiso") historial = { estado: "no-disponible", revisiones: [] };
    else historial = { estado: "error", revisiones: [] };
    pintarHistorial();
  }

  function pintarHistorial() {
    if (!refs || !refs.historial) return;
    var m = motor();
    var lista = refs.historial;
    lista.innerHTML = "";
    if (historial.estado === "cargando") { lista.appendChild(el("p", { texto: "Cargando cambios anteriores…" })); return; }
    if (historial.estado === "solo-equipo") {
      lista.appendChild(el("p", { texto: "Los cambios anteriores se guardan cuando la apariencia se usa en toda la empresa con la sesión iniciada." }));
      return;
    }
    if (historial.estado === "no-disponible") { lista.appendChild(el("p", { texto: "Los cambios anteriores todavía no están disponibles." })); return; }
    if (historial.estado === "error") {
      lista.appendChild(el("div", { class: "la-ed-mensaje aviso" }, [
        el("span", { texto: "No se ha podido cargar la lista de cambios. Comprueba la conexión." }),
        el("div", {}, [el("button", { type: "button", class: "la-ed-btn", texto: "Volver a intentar", onclick: function () { cargarHistorial(); } })])
      ]));
      return;
    }
    if (!historial.revisiones.length) { lista.appendChild(el("p", { texto: "Todavía no hay cambios guardados." })); return; }
    lista.appendChild(el("ul", {}, historial.revisiones.map(function (rev) {
      var colores = m.coloresDe(rev);
      var titulo = nombreDiseno(rev.diseno) + " · " + nombreColores(rev);
      var fecha = fechaCambio(rev.creadoEn);
      var detalle = [fecha, rev.actorNombre, rev.accion === "RESTAURAR" ? "volvió atrás" : ""].filter(Boolean).join(" · ");
      var final = rev.vigente
        ? el("span", { class: "la-ed-ahora", texto: "Ahora" })
        : el("button", {
          type: "button", class: "la-ed-btn", texto: "Volver a esta",
          "aria-label": "Volver a la apariencia del " + fecha + ": " + titulo,
          onclick: function () {
            cargarEnVentana(rev, "Cargada la apariencia del " + fecha + " (" + titulo + "). Mírala en la vista previa y pulsa «Usar en toda la empresa» para quedártela.");
          }
        });
      return el("li", { "data-la-ed-historial-rev": String(rev.revision) }, [
        el("span", { class: "la-ed-miniatura", "aria-hidden": "true" }, m.CAMPOS.map(function (campo) { return pinta(el("span"), colores[campo.id]); })),
        el("span", { class: "la-ed-historial-texto" }, [el("span", { texto: titulo }), el("small", { texto: detalle })]),
        final
      ]);
    })));
  }

  /* ------------------------------------------------ delegación por cargo */
  /* La lista llega del servidor y solo el propietario la ve. Mientras no se
     sabe, no se dibuja nada; si no está disponible o el cargo no es
     propietario, la sección no aparece. */
  var delegacion = { estado: "sin-pedir", delegaciones: [], cargos: [] };

  async function cargarDelegaciones() {
    var m = motor();
    if (!m || typeof m.listarDelegaciones !== "function") { delegacion.estado = "no-disponible"; return; }
    var r = await m.listarDelegaciones();
    if (r.ok) delegacion = { estado: "listo", delegaciones: r.delegaciones, cargos: r.cargos };
    else delegacion = { estado: "no-disponible", delegaciones: [], cargos: [], motivo: r.motivo };
    pintarDelegacion();
  }

  function pintarDelegacion() {
    if (!refs) return;
    refs.delegacion.innerHTML = "";
    if (delegacion.estado !== "listo") return;
    var m = motor();
    var concedidos = delegacion.delegaciones.map(function (d) { return d.rol; });
    var filas = delegacion.cargos.map(function (rol) {
      var tiene = concedidos.indexOf(rol) >= 0;
      var boton = el("button", {
        type: "button", class: "la-ed-btn" + (tiene ? "" : " primario"), "data-la-ed-rol": rol,
        texto: tiene ? "Quitar permiso" : "Dar permiso",
        "aria-label": (tiene ? "Quitar a " : "Dar a ") + rol + " el permiso de cambiar la apariencia",
        onclick: async function () {
          boton.disabled = true;
          var r = tiene ? await m.retirarDelegacion(rol) : await m.delegar(rol);
          boton.disabled = false;
          if (!r.ok) {
            mostrarMensaje("error", r.motivo === "sin-permiso"
              ? "Solo el propietario puede dar o quitar este permiso."
              : "No se ha podido cambiar el permiso de " + rol + ". Inténtalo de nuevo.");
            return;
          }
          delegacion.delegaciones = r.delegaciones;
          delegacion.cargos = r.cargos;
          pintarDelegacion();
          var mismo = refs.delegacion.querySelector('[data-la-ed-rol="' + rol + '"]');
          if (mismo) mismo.focus();
          mostrarMensaje("ok", tiene
            ? rol + " ya no puede cambiar la apariencia."
            : rol + " ya puede cambiar la apariencia de la empresa.");
        }
      });
      return el("div", { class: "la-ed-campo", style: "justify-content:space-between" }, [
        el("span", { texto: rol + (tiene ? ": puede cambiarla" : ": solo puede mirarla"), style: "flex:1" }),
        boton
      ]);
    });
    refs.delegacion.appendChild(el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "permisos" }, [
      el("h3", { texto: "Quién puede cambiar la apariencia" }),
      el("p", { class: "la-ed-ayuda", texto: "Además del propietario. Se comprueba cada vez que alguien guarda." }),
      filas.length
        ? el("div", { style: "display:grid;gap:6px" }, filas)
        : el("div", { class: "la-ed-mensaje aviso", texto: "Esta empresa no tiene otros cargos activos." })
    ]));
  }

  /* ------------------------------------------------------- vista previa */

  var PESTANAS = [["inicio", "Inicio"], ["caja", "Caja"], ["ticket", "Ticket"]];

  function bloqueVistaPrevia() {
    refs.pestanas = PESTANAS.map(function (p, i) {
      var b = el("button", {
        type: "button", role: "tab", id: "la-ed-pestana-" + p[0], "aria-controls": "la-ed-panel-previa",
        "aria-selected": "false", tabindex: "-1", texto: p[1],
        onclick: function () { pestanaPrevia = p[0]; actualizar(); }
      });
      b.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        var siguiente = PESTANAS[(i + (e.key === "ArrowRight" ? 1 : PESTANAS.length - 1)) % PESTANAS.length];
        pestanaPrevia = siguiente[0];
        actualizar();
        refs.pestanas[PESTANAS.indexOf(siguiente)].focus();
      });
      return b;
    });
    refs.panelPrevia = el("div", { class: "la-ed-previa", role: "tabpanel", id: "la-ed-panel-previa", tabindex: "0" });
    refs.notas = el("div", { style: "margin-top:10px" });
    return el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "previa" }, [
      el("h3", { texto: "Así se verá" }),
      el("div", { class: "la-ed-pestanas", role: "tablist", "aria-label": "Pantalla de la vista previa" }, refs.pestanas),
      refs.panelPrevia,
      refs.notas
    ]);
  }

  function pintarPrevia() {
    var m = motor();
    var c = m.resolverColores(coloresDelBorrador());
    var t = m.tokensDeColores ? m.tokensDeColores(coloresDelBorrador()) : {};
    var nombre = nombreNegocio();
    var logo = logoSobreBlanco(borrador);
    /* APAR-4 (A12): el menú enseña el logo del negocio sobre un recuadro blanco. */
    function marca() {
      return el("span", { class: "marca" }, [
        logo ? pinta(el("span", { class: "logo" }, [el("img", { src: logo, alt: "Logo de " + nombre })]), "#FFFFFF") : null,
        el("b", { texto: nombre })
      ]);
    }
    var panel = refs.panelPrevia;
    panel.innerHTML = "";
    panel.setAttribute("aria-labelledby", "la-ed-pestana-" + pestanaPrevia);
    function tarjeta(hijos) { return pinta(el("div", { class: "tarjeta" }, hijos), c.tarjetas, c.texto, c.borde); }
    function boton(texto) { return pinta(el("span", { class: "boton", "data-la-ed-previa-boton": "" , texto: texto }), c.boton, c.tintaBoton); }
    function linea(a, b, total) {
      var n = el("div", { class: "linea" + (total ? " total" : "") }, [el("span", { texto: a }), el("span", { texto: b })]);
      if (total) n.style.borderTopColor = c.borde;
      return n;
    }
    var pantalla;
    if (pestanaPrevia === "ticket") {
      pantalla = el("div", {}, [
        el("div", { class: "pantalla", style: "background:#F4F5F7" }, [
          el("div", { class: "papel" }, [
            logo ? (function () { var i = el("img", { class: "logo-papel", src: logo, alt: "" }); i.style.filter = "grayscale(1)"; return i; })() : null,
            el("div", { class: "centro" }, [el("b", { texto: nombre })]),
            el("div", { class: "centro", texto: "Mesa 4 · 26/12 13:42" }),
            el("div", { texto: "--------------------------" }),
            linea("2 Café con leche", "3,00 €"),
            linea("1 Cruasán", "1,80 €"),
            el("div", { texto: "--------------------------" }),
            linea("Total", "4,80 €"),
            el("div", { class: "centro", texto: "Gracias por su visita" })
          ])
        ]),
        el("p", { class: "nota", texto: "El ticket se imprime en blanco y negro: los colores no cambian el papel. El logo sale en gris, debajo del QR." })
      ]);
    } else if (pestanaPrevia === "caja") {
      var aviso = el("div", { class: "aviso", texto: "La mesa 2 lleva 20 minutos sin cobrar." });
      pinta(aviso, t["--c-amber-soft"], t["--c-amber"], t["--c-amber"]);
      pantalla = pinta(el("div", { class: "pantalla" }, [
        pinta(el("div", { class: "barra" }, [marca(), el("span", { texto: "Caja" })]), c.chrome, c.tintaChrome),
        el("div", { class: "titulo", texto: "Mesa 4" }),
        tarjeta([linea("2 Café con leche", "3,00 €"), linea("1 Cruasán", "1,80 €"), linea("Total", "4,80 €", true)]),
        aviso,
        boton("Cobrar 4,80 €")
      ]), c.fondo, c.texto);
    } else {
      pantalla = pinta(el("div", { class: "pantalla" }, [
        pinta(el("div", { class: "barra" }, [marca(), el("span", { texto: "Inicio" })]), c.chrome, c.tintaChrome),
        el("div", { class: "titulo", texto: "Hoy" }),
        tarjeta([el("b", { texto: "Ventas de hoy" }), el("span", { texto: "1.248,40 € · 86 tickets" })]),
        tarjeta([el("b", { texto: "Mesas abiertas" }), el("span", { texto: "4 de 12" })]),
        pinta(el("a", { class: "enlace", href: "#", tabindex: "-1", texto: "Ver el detalle del turno", onclick: function (e) { e.preventDefault(); } }), null, c.enlaces),
        boton("Abrir la caja")
      ]), c.fondo, c.texto);
    }
    panel.appendChild(pantalla);

    refs.notas.innerHTML = "";
    /* AP-4B (AP-40): un color que se parece al rojo de los errores se avisa
       aunque se lea bien, con un parecido para usarlo de un toque. */
    var parecidos = typeof m.parecidosAlRojoDeError === "function" ? m.parecidosAlRojoDeError(coloresDelBorrador()) : [];
    if (parecidos.length) {
      var NOMBRES_CAMPO = { enlaces: "Enlaces", boton: "Botón", detalle: "Detalle" };
      refs.notas.appendChild(el("div", { class: "la-ed-mensaje aviso", role: "status", "data-la-ed-parecido": "" }, [
        el("b", { texto: "Tu color se parece al rojo de los errores. Prueba uno más oscuro o más azul." }),
        el("div", { texto: parecidos.map(function (p) { return NOMBRES_CAMPO[p.campo] + ": " + p.color + " → " + p.sugerido; }).join(" · ") }),
        el("button", { type: "button", class: "la-ed-btn", texto: "Usar el parecido", onclick: function () {
          var nuevos = Object.assign({}, coloresDelBorrador());
          parecidos.forEach(function (p) { nuevos[p.campo] = p.sugerido; });
          borrador.paleta = null;
          borrador.colores = nuevos;
          actualizar();
        } })
      ]));
    }
    var avisos = m.revisarContraste(c);
    if (avisos.length || !parecidos.length) refs.notas.appendChild(avisos.length
      ? el("div", { class: "la-ed-mensaje aviso", role: "status" }, [
          el("b", { texto: avisos.length === 1 ? "Hay 1 combinación que se lee mal:" : "Hay " + avisos.length + " combinaciones que se leen mal:" }),
          el("ul", { style: "margin:6px 0 0 18px;padding:0" }, avisos.map(function (a) { return el("li", { texto: a.mensaje }); }))
        ])
      : el("div", { class: "la-ed-mensaje ok", role: "status", texto: "Todo se lee bien." }));
    /* APAR-1 (A02): el programa corrige solo lo que no se leería y lo dice. */
    var NOMBRES_AJUSTE = { fondo: "el fondo", tarjetas: "las tarjetas", texto: "el texto", enlaces: "los enlaces", boton: "el botón", borde: "los bordes" };
    var ajustados = Object.keys(NOMBRES_AJUSTE).filter(function (k) { return c.ajustes[k]; }).map(function (k) { return NOMBRES_AJUSTE[k]; });
    if (ajustados.length) {
      refs.notas.appendChild(el("div", { class: "la-ed-mensaje aviso", role: "status", "data-la-ed-ajustes": "", texto:
        "Para que todo se lea bien hemos aclarado u oscurecido un poco " +
        (ajustados.length > 1 ? ajustados.slice(0, -1).join(", ") + " y " + ajustados[ajustados.length - 1] : ajustados[0]) +
        ". La vista previa ya lo muestra así. Tu logo no cambia." }));
    }
  }

  /* ----------------------------------------------------------- actualizar */

  /* APAR-3 (A09): nada se vuelve a crear. Se cambian marcas, valores y la
     vista previa; el elemento con el foco sigue siendo el mismo. */
  function actualizar() {
    if (!refs) return;
    var m = motor();
    var colores = coloresDelBorrador();
    refs.estilos.forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-la-ed-id") === borrador.diseno));
    });
    refs.originales.setAttribute("aria-pressed", String(!borrador.paleta && !borrador.colores));
    refs.muestraOriginal.innerHTML = "";
    var deEstilo = m.coloresDe({ diseno: borrador.diseno });
    m.CAMPOS.forEach(function (campo) { refs.muestraOriginal.appendChild(pinta(el("span"), deEstilo[campo.id])); });
    refs.paletas.forEach(function (b) {
      b.setAttribute("aria-pressed", String(!borrador.colores && borrador.paleta === b.getAttribute("data-la-ed-id")));
    });
    (refs.botonesGuardadas || []).forEach(function (b) {
      b.setAttribute("aria-pressed", String(!borrador.paleta && mismosColores(borrador.colores, b.__colores)));
    });
    m.CAMPOS.forEach(function (campo) {
      var f = refs.campos[campo.id];
      var valor = colores[campo.id];
      if (document.activeElement !== f.texto) {
        f.texto.value = valor;
        f.texto.removeAttribute("aria-invalid");
      }
      var minus = String(valor).toLowerCase();
      if (f.color.value !== minus) f.color.value = minus;
    });
    refs.pestanas.forEach(function (b) {
      var activa = b.id === "la-ed-pestana-" + pestanaPrevia;
      b.setAttribute("aria-selected", String(activa));
      b.setAttribute("tabindex", activa ? "0" : "-1");
    });
    pintarLogo();
    pintarPrevia();
    actualizarAplicar();
  }

  /* ------------------------------------------------------------- guardar */

  async function guardar() {
    var m = motor();
    if (contextoAbierto !== m.contexto()) { cerrarDialogo(true); return; }
    botonAplicar.disabled = true;
    /* APAR-4 (A12): los colores van al servidor de la apariencia y el logo a la
       ficha de empresa. Si solo cambió el logo, no se toca la apariencia. */
    var r = coloresCambiados() ? await m.guardarEmpresa(borrador, revisionLeida) : { ok: true, config: null };
    if (!dialogo || contextoAbierto !== m.contexto()) return;
    if (r.ok) {
      if (r.config) {
        revisionLeida = r.config.revision;
        guardado = Object.assign({ diseno: r.config.diseno, paleta: r.config.paleta, colores: r.config.colores }, datosLogo(guardado));
      }
      if (logoCambiado()) {
        var p = puenteLogo();
        var nuevoLogo = datosLogo(borrador);
        var rl = null;
        try { rl = p ? await p.guardar(nuevoLogo) : null; } catch (e) { rl = null; }
        if (!dialogo || contextoAbierto !== m.contexto()) return;
        if (!rl || !rl.ok) {
          actualizarAplicar();
          mostrarMensaje("error", "No se ha guardado el logo. Tus cambios siguen aquí: vuelve a intentarlo.");
          return;
        }
        guardado = Object.assign({}, guardado, nuevoLogo);
      }
      claveInicial = claveTodo(borrador);
      actualizarAplicar();
      if (r.soloLocal) mostrarMensaje("aviso", "Guardado solo en este equipo. Inicia sesión para usarlo en toda la empresa.");
      else mostrarMensaje("ok", "Listo. Toda la empresa usa ya esta apariencia.");
      if (r.config && r.servidor) cargarHistorial();
      return;
    }
    actualizarAplicar();
    if (r.motivo === "sin-permiso") {
      mostrarMensaje("error", "Puedes mirar y probar, pero solo el propietario puede cambiar la apariencia de la empresa.");
      return;
    }
    if (r.motivo === "revision-obsoleta") {
      /* APAR-3 (A10): el choque se resuelve sin volver a elegir. */
      var vigente = r.revisionVigente != null ? r.revisionVigente : (r.actual ? r.actual.revision : null);
      if (r.actual) guardado = Object.assign({ diseno: r.actual.diseno, paleta: r.actual.paleta, colores: r.actual.colores }, datosLogo(guardado));
      actualizarAplicar();
      var mios = el("button", {
        type: "button", class: "la-ed-btn primario", texto: "Usar los míos",
        onclick: function () { revisionLeida = vigente; limpiarMensaje(); botonAplicar.focus(); guardar(); }
      });
      mostrarMensaje("aviso", "Otra persona cambió la apariencia hace un momento. Tus cambios siguen aquí. ¿Quieres poner los tuyos?", mios);
      mios.focus();
      return;
    }
    if (r.motivo === "configuracion-invalida") {
      mostrarMensaje("error", "Hay algún color que no es válido. Revísalo y vuelve a intentarlo.");
      return;
    }
    mostrarMensaje("error", "No se ha guardado. Tus cambios siguen aquí: comprueba la conexión y vuelve a intentarlo.");
  }

  /* ---------------------------------------------------------------- abrir */

  async function abrir() {
    var m = motor();
    if (!m) return;
    inyectarEstilos();
    if (dialogo) return;
    ultimoFoco = document.activeElement;

    var contexto = m.contexto();
    var actual = await m.leerEmpresa();
    if (dialogo || contexto !== m.contexto()) return;
    contextoAbierto = contexto;
    var acceso = m.estadoServidor();
    var cargoRestringido = acceso.disponible === true && acceso.puedeAplicar === false;
    var enPrueba = m.enPrueba() ? m.estado().config : null;
    /* APAR-2 (A05): si la empresa nunca eligió, se empieza por lo que se está
       viendo (Órbita), no por Oliva. */
    var visto = m.estado().config || { diseno: "orbita" };
    var base = enPrueba || actual || visto;
    revisionLeida = actual ? actual.revision : null;
    /* Lo que está probando no está guardado: sin nada guardado, lo vigente es Órbita. */
    var vigente = actual || (enPrueba ? { diseno: "orbita" } : visto);
    var logoActual = datosLogo(puenteLogo() ? puenteLogo().leer() : null);
    guardado = Object.assign({ diseno: vigente.diseno, paleta: vigente.paleta, colores: vigente.colores }, logoActual);
    borrador = Object.assign({ diseno: base.diseno, paleta: base.paleta, colores: base.colores }, logoActual);
    claveInicial = claveTodo(borrador);
    pestanaPrevia = "inicio";

    refs = { mensajes: el("div", { class: "la-ed-mensajes", role: "status", "aria-live": "polite" }), delegacion: el("div") };

    var cerrar = el("button", { type: "button", class: "la-ed-btn", "data-la-ed-accion": "cerrar", texto: "Cerrar", onclick: function () { pedirCierre(); } });

    var probar = el("button", {
      type: "button", class: "la-ed-btn", "data-la-ed-accion": "probar", texto: "Probar en el programa",
      onclick: function () {
        if (contextoAbierto !== m.contexto()) { cerrarDialogo(true); return; }
        if (!m.iniciarPrueba(borrador)) { mostrarMensaje("error", "Hay algún color que no es válido. Revísalo y vuelve a intentarlo."); return; }
        cerrarDialogo(true);
      }
    });

    var aplicar = el("button", {
      type: "button", class: "la-ed-btn primario", "data-la-ed-accion": "aplicar", texto: "Usar en toda la empresa",
      disabled: "disabled", onclick: function () { guardar(); }
    });

    var restaurar = el("button", {
      type: "button", class: "la-ed-btn", "data-la-ed-accion": "restaurar", texto: "Volver a la apariencia anterior",
      disabled: cargoRestringido ? "disabled" : null,
      onclick: async function () {
        if (contextoAbierto !== m.contexto()) { cerrarDialogo(true); return; }
        restaurar.disabled = true;
        var r = await m.restaurarAnterior(revisionLeida);
        if (!dialogo || contextoAbierto !== m.contexto()) return;
        restaurar.disabled = false;
        if (r.ok) {
          revisionLeida = r.config.revision;
          borrador = Object.assign({ diseno: r.config.diseno, paleta: r.config.paleta, colores: r.config.colores }, datosLogo(borrador));
          guardado = Object.assign({ diseno: r.config.diseno, paleta: r.config.paleta, colores: r.config.colores }, datosLogo(guardado));
          claveInicial = claveTodo(borrador);
          actualizar();
          mostrarMensaje("ok", "Listo. Se ha vuelto a la apariencia anterior.");
          if (r.servidor) cargarHistorial();
          return;
        }
        if (r.motivo === "revision-obsoleta") {
          mostrarMensaje("aviso", "Otra persona cambió la apariencia mientras tenías esto abierto. Cierra y vuelve a abrir para ver la actual antes de volver atrás.");
        } else {
          mostrarMensaje("aviso", r.motivo === "sin-revision-anterior"
            ? "Todavía no hay una apariencia anterior."
            : "No se ha podido volver a la apariencia anterior.");
        }
      }
    });

    /* AP-4B (AP-78): en el móvil, «Probar» y «Volver atrás» van en «⋯». */
    var secundarias = el("div", { class: "la-ed-secundarias", id: "la-ed-secundarias" }, [probar, restaurar]);
    var mas = el("button", {
      type: "button", class: "la-ed-btn la-ed-mas", "data-la-ed-accion": "mas", texto: "\u22EF",
      "aria-label": "Más acciones", "aria-expanded": "false", "aria-controls": "la-ed-secundarias",
      onclick: function () {
        var abrirlas = !secundarias.classList.contains("abierta");
        secundarias.classList.toggle("abierta", abrirlas);
        mas.setAttribute("aria-expanded", String(abrirlas));
      }
    });

    /* APAR-5 (A19): un cargo que solo puede mirar no ve los cambios anteriores. */
    var bloques = [bloqueLogo(), bloqueEstilo(), bloquePaleta(), bloqueColores(), bloqueMas()];
    if (!cargoRestringido) bloques.push(bloqueEquipoEmpresa());
    if (!cargoRestringido) bloques.push(bloqueHistorial());
    bloques.push(refs.delegacion);
    var colIzq = el("div", { class: "la-ed-col" }, bloques);
    var colDer = el("div", { class: "la-ed-col la-ed-col-previa" }, [bloqueVistaPrevia()]);

    caja = el("div", { class: "la-ed", role: "dialog", "aria-modal": "true", "aria-labelledby": "la-ed-titulo" }, [
      el("header", {}, [el("h2", { id: "la-ed-titulo", texto: "Apariencia de la empresa" }), cerrar]),
      refs.mensajes,
      el("div", { class: "la-ed-cuerpo" }, [colIzq, colDer]),
      el("footer", {}, [mas, secundarias, el("div", { class: "la-ed-espacio" }), aplicar])
    ]);

    botonAplicar = aplicar;
    aplicarBloqueado = cargoRestringido;
    /* Un cargo que solo puede mirar tampoco cambia el logo desde aquí. */
    if (cargoRestringido && refs.entradasLogo) refs.entradasLogo.forEach(function (i) { i.disabled = true; });
    /* APAR-3 (A10): pulsar fuera no cierra; se cierra con «Cerrar» o Escape. */
    dialogo = el("div", { class: "la-ed-fondo" }, [caja]);
    document.addEventListener("keydown", alTeclado, true);
    document.body.appendChild(dialogo);
    pintarGuardadas();
    actualizar();
    if (cargoRestringido) {
      mostrarMensaje("aviso", "Puedes mirar y probar la apariencia, pero tu cargo no puede cambiarla para toda la empresa.");
    }
    cerrar.focus();
    /* La delegación se pide aparte: si el cargo no es propietario o no está
       disponible, la sección simplemente no se dibuja. */
    delegacion = { estado: "sin-pedir", delegaciones: [], cargos: [] };
    if (!cargoRestringido) cargarDelegaciones();
    historial = { estado: acceso.disponible === true ? "sin-pedir" : "solo-equipo", revisiones: [] };
    if (!cargoRestringido) {
      if (acceso.disponible === true) cargarHistorial();
      else pintarHistorial();
    }
  }

  /* ------------------------------------------------------------ cerrar */

  function preguntaAbierta() { return caja ? caja.querySelector("[data-la-ed-pregunta]") : null; }

  function pedirCierre() {
    if (!dialogo) return;
    if (!cambiosSinGuardar()) { cerrarDialogo(true); return; }
    if (preguntaAbierta()) return;
    var seguir = el("button", { type: "button", class: "la-ed-btn primario", texto: "Seguir aquí", onclick: cerrarPregunta });
    var salir = el("button", { type: "button", class: "la-ed-btn", texto: "Salir sin guardar", onclick: function () { cerrarDialogo(true); } });
    var p = el("div", { class: "la-ed-pregunta", "data-la-ed-pregunta": "", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "la-ed-pregunta-titulo", "aria-describedby": "la-ed-pregunta-texto" }, [
      el("div", {}, [
        el("h3", { id: "la-ed-pregunta-titulo", texto: "Tienes cambios sin guardar" }),
        el("p", { id: "la-ed-pregunta-texto", texto: "Si sales ahora, se pierden. Para que se queden, pulsa «Usar en toda la empresa»." }),
        el("div", { class: "la-ed-fila" }, [seguir, salir])
      ])
    ]);
    caja.appendChild(p);
    seguir.focus();
  }

  function cerrarPregunta() {
    var p = preguntaAbierta();
    if (p && p.parentNode) p.parentNode.removeChild(p);
    var cerrar = caja && caja.querySelector('[data-la-ed-accion="cerrar"]');
    if (cerrar) cerrar.focus();
  }

  function alTeclado(e) {
    if (!dialogo) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      if (preguntaAbierta()) cerrarPregunta(); else pedirCierre();
      return;
    }
    if (e.key !== "Tab") return;
    var raiz = preguntaAbierta() || dialogo;
    var focalizables = raiz.querySelectorAll("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), summary, a[href]:not([tabindex='-1']), select:not(:disabled), [role='tabpanel']");
    var estrecha = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 860px)").matches;
    var lista = Array.prototype.filter.call(focalizables, function (n) {
      if (n.getAttribute("tabindex") === "-1") return false;
      /* AP-4B (AP-78): lo que está plegado en «⋯» no recibe el foco. */
      return !(estrecha && n.closest(".la-ed-secundarias:not(.abierta)"));
    });
    if (!lista.length) return;
    var primero = lista[0], ultimo = lista[lista.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  }

  /* AP-4C (AP-79): la empresa decide si cada equipo puede elegir claro u oscuro.
     Va en la ficha de empresa (llega a todos los equipos) y se guarda al momento. */
  function bloqueEquipoEmpresa() {
    var puente = window.__laEmpresaEquipo;
    if (!puente || typeof puente.guardar !== "function") return null;
    var casilla = el("input", { type: "checkbox" });
    casilla.checked = puente.permitido !== false;
    var aviso = el("p", { class: "la-ed-ayuda", role: "status" });
    casilla.addEventListener("change", function () {
      var valor = casilla.checked;
      Promise.resolve(puente.guardar(valor)).then(function (r) {
        aviso.textContent = r && r.ok === false ? "No se pudo guardar. Prueba otra vez."
          : valor ? "Guardado: cada equipo puede elegir." : "Guardado: todos los equipos se ven como la empresa.";
      }, function () { aviso.textContent = "No se pudo guardar. Prueba otra vez."; });
    });
    return el("section", { class: "la-ed-bloque", "data-la-ed-bloque": "equipo" }, [
      el("h3", { texto: "Cada equipo" }),
      el("label", { class: "la-ed-casilla" }, [casilla, el("span", { texto: "Cada equipo puede elegir claro u oscuro" })]),
      el("p", { class: "la-ed-ayuda", texto: "Por ejemplo, la cocina en oscuro y la caja en claro. Siempre con los colores de la empresa. Se guarda al momento." }),
      aviso
    ]);
  }

  /* ---------------------------------------------------- «Este equipo» (4C) */
  /* AP-4C (AP-79 y AP-80): cualquiera puede elegir cómo se ve SU equipo: claro,
     oscuro o como el ajuste del equipo, y letra grande. No cambia la empresa. */
  var equipoDialogo = null, equipoFoco = null;

  function abrirEquipo() {
    var m = motor();
    if (!m || typeof m.preferenciasEquipo !== "function") return;
    inyectarEstilos();
    if (equipoDialogo) return;
    equipoFoco = document.activeElement;
    var pref = m.preferenciasEquipo();
    var permitido = m.empresaPermiteEquipo();
    var OPCIONES = [
      ["empresa", "Como la empresa", "Los colores que eligió la empresa."],
      ["claro", "Claro", "Fondo claro, con los colores de la empresa."],
      ["oscuro", "Oscuro", "Fondo oscuro, con los colores de la empresa. Cansa menos con poca luz."],
      ["sistema", "Como el equipo", "Sigue el ajuste claro u oscuro de este equipo."]
    ];
    var opciones = OPCIONES.map(function (o) {
      var radio = el("input", { type: "radio", name: "la-equipo-modo", value: o[0] });
      radio.checked = pref.modo === o[0];
      radio.disabled = !permitido;
      radio.addEventListener("change", function () { if (radio.checked) m.guardarPreferenciasEquipo({ modo: o[0] }); });
      return el("label", { class: "la-equipo-opcion" }, [radio, el("span", {}, [el("b", { texto: o[1] }), el("small", { texto: o[2] })])]);
    });
    var letra = el("input", { type: "checkbox", "data-la-equipo-letra": "" });
    letra.checked = pref.letraGrande;
    letra.addEventListener("change", function () { m.guardarPreferenciasEquipo({ letraGrande: letra.checked }); });
    var grupo = [el("legend", { texto: "Colores" })].concat(opciones);
    if (!permitido) grupo.push(el("p", { class: "la-ed-mensaje aviso", texto: "La empresa ha elegido que todos los equipos se vean igual." }));
    var caja = el("div", { class: "la-ed la-equipo", role: "dialog", "aria-modal": "true", "aria-labelledby": "la-equipo-titulo", "data-la-equipo": "" }, [
      el("header", {}, [
        el("h2", { id: "la-equipo-titulo", texto: "Este equipo" }),
        el("button", { type: "button", class: "la-ed-btn", texto: "Cerrar", onclick: cerrarEquipo })
      ]),
      el("div", { class: "la-equipo-cuerpo" }, [
        el("p", { class: "la-ed-ayuda", texto: "Solo cambia este equipo. Los demás equipos y la empresa siguen igual." }),
        el("fieldset", {}, grupo),
        el("label", { class: "la-equipo-opcion" }, [letra, el("span", {}, [
          el("b", { texto: "Letra grande" }),
          el("small", { texto: "El texto pasa de 13 a 16 px. En Cocina, los platos y las notas, de 22 px o más." })
        ])])
      ]),
      el("footer", {}, [el("div", { class: "la-ed-espacio" }), el("button", { type: "button", class: "la-ed-btn primario", texto: "Listo", onclick: cerrarEquipo })])
    ]);
    equipoDialogo = el("div", { class: "la-ed-fondo", "data-la-equipo-fondo": "" }, [caja]);
    equipoDialogo.addEventListener("mousedown", function (e) { if (e.target === equipoDialogo) cerrarEquipo(); });
    document.addEventListener("keydown", tecladoEquipo, true);
    document.body.appendChild(equipoDialogo);
    var primero = caja.querySelector('input[name="la-equipo-modo"]:checked:not(:disabled)') || letra;
    primero.focus();
  }

  function tecladoEquipo(e) {
    if (!equipoDialogo) return;
    if (e.key === "Escape") { e.stopPropagation(); cerrarEquipo(); return; }
    if (e.key !== "Tab") return;
    var lista = Array.prototype.filter.call(equipoDialogo.querySelectorAll("button, input:not(:disabled)"), function (n) { return n.type !== "radio" || n.checked || !equipoDialogo.querySelector('input[name="' + n.name + '"]:checked'); });
    if (!lista.length) return;
    var primero = lista[0], ultimo = lista[lista.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  }

  function cerrarEquipo() {
    if (!equipoDialogo) return;
    document.removeEventListener("keydown", tecladoEquipo, true);
    if (equipoDialogo.parentNode) equipoDialogo.parentNode.removeChild(equipoDialogo);
    equipoDialogo = null;
    if (equipoFoco && typeof equipoFoco.focus === "function" && equipoFoco.isConnected) equipoFoco.focus();
  }

  function cerrarDialogo() {
    if (!dialogo) return;
    document.removeEventListener("keydown", alTeclado, true);
    if (dialogo.parentNode) dialogo.parentNode.removeChild(dialogo);
    dialogo = null; caja = null; refs = null; botonAplicar = null; borrador = null;
    if (ultimoFoco && typeof ultimoFoco.focus === "function" && ultimoFoco.isConnected) ultimoFoco.focus();
  }

  /* ------------------------------------------------------------ lanzador */

  /* APAR-2 (A23): en la pantalla de entrada no hay empresa a la que aplicar
     nada, así que el botón no se ofrece. Aparece al entrar en una empresa. */
  function hayEmpresa() {
    var m = motor();
    try { return Boolean(m && JSON.parse(m.contexto())[0]); } catch (e) { return false; }
  }

  /* AP-4B (AP-77): solo para quien puede cambiar la apariencia. */
  function puedeCambiar() {
    var m = motor();
    return !(m && typeof m.puedeCambiar === "function" && m.puedeCambiar() === false);
  }

  function sincronizarLanzador() {
    var boton = document.getElementById("la-ed-lanzador");
    if (boton) boton.hidden = !hayEmpresa() || !puedeCambiar();
  }

  function montarLanzador() {
    if (document.getElementById("la-ed-lanzador")) { sincronizarLanzador(); return; }
    inyectarEstilos();
    var boton = el("button", {
      id: "la-ed-lanzador", type: "button", class: "la-ed-lanzador",
      texto: "Apariencia", "aria-haspopup": "dialog",
      onclick: function () { abrir(); }
    });
    document.body.appendChild(boton);
    sincronizarLanzador();
  }

  window.addEventListener("la-apariencia:abrir-editor", function () { abrir(); });
  window.addEventListener("la-apariencia:permiso", function () { sincronizarLanzador(); });
  window.addEventListener("la-apariencia:contexto-cambiado", function () {
    if (dialogo) cerrarDialogo(true);
    sincronizarLanzador();
  });
  if (window.LAApariencia) window.LAApariencia.abrirEditor = abrir;
  if (window.LAApariencia) window.LAApariencia.abrirEquipo = abrirEquipo;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", montarLanzador);
  } else {
    montarLanzador();
  }
})();

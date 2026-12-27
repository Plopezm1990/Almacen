/* ==========================================================================
   L&A Suite - Apariencia por empresa (motor en tiempo de ejecucion)
   --------------------------------------------------------------------------
   Resuelve y aplica el aspecto de la suite sin tocar datos, permisos ni
   operaciones. Solo escribe atributos y variables CSS sobre <html>.

   Precedencia (plan 2.4):
     prueba temporal del usuario -> preferencia personal -> disenno de la
     empresa -> interfaz base.

   Persistencia: clave generica "apariencia" de window.storage, que el
   programa ya segrega por empresa con RLS y sincroniza con la nube. No se
   annade tabla ni migracion.

   Resiliencia (plan 2.6): cualquier fallo de lectura, un disenno no
   registrado o un color invalido dejan la interfaz base en pie y nunca
   interrumpen una operacion en curso.
   ========================================================================== */
(function () {
  "use strict";
  if (window.__laApariencia) return;

  var CLAVE = "apariencia";
  var CLAVE_PRUEBA = "la:apariencia:prueba";
  var CLAVE_BIBLIOTECA = "la:apariencia:biblioteca";
  /* APAR-5 (A15): última apariencia confirmada por el servidor, por empresa. */
  var CLAVE_ULTIMA = "la:apariencia:ultima:";

  var DISENOS = [
    { id: "oliva",  nombre: "Oliva",  resumen: "Verde y dorado. El de referencia." },
    { id: "claro",  nombre: "Claro",  resumen: "Blanco y azul, con mucha luz." },
    { id: "pulso",  nombre: "Pulso",  resumen: "Oscuro, con muchas cifras a la vista." },
    { id: "patio",  nombre: "Patio",  resumen: "Crema y marrón, cálido." },
    { id: "rumbo",  nombre: "Rumbo",  resumen: "Lila, para moverse buscando." },
    { id: "sello",  nombre: "Sello",  resumen: "Clásico, verde botella y dorado." },
    { id: "orbita", nombre: "Órbita", resumen: "Oscuro, gris carbón y coral." },
    { id: "ascua",  nombre: "Ascua",  resumen: "Cálido: rojo, naranja y crema." },
    { id: "pase",   nombre: "Pase",   resumen: "Para el servicio: sala y cola de pedidos." }
  ];

  /* Los seis campos semanticos del editor, en el orden de la especificacion. */
  var CAMPOS = [
    { id: "fondo",    etiqueta: "Fondo",    ayuda: "Detrás de todo", token: "--c-bg" },
    { id: "tarjetas", etiqueta: "Tarjetas", ayuda: "Cajas y listas", token: "--c-surface" },
    { id: "texto",    etiqueta: "Texto",    ayuda: "Letra normal", token: "--c-ink" },
    { id: "enlaces",  etiqueta: "Enlaces",  ayuda: "Enlaces y marcas", token: "--c-accent" },
    { id: "boton",    etiqueta: "Botón",    ayuda: "Botón principal", token: "--c-accent-fill" },
    { id: "detalle",  etiqueta: "Detalle",  ayuda: "Líneas y bordes", token: "--c-line" }
  ];

  var PALETAS = [
    { id: "bosque",       nombre: "Bosque",       fondo: "#0F1F17", tarjetas: "#1E3A2E", texto: "#C7CBB8", enlaces: "#6B7F67", boton: "#3E5A3F", detalle: "#3D4337" },
    { id: "cafe-tostado", nombre: "Café tostado", fondo: "#1A120E", tarjetas: "#3A2418", texto: "#D5C4AE", enlaces: "#A88462", boton: "#6B4A2E", detalle: "#4A4A46" },
    { id: "azul-ambar",   nombre: "Azul y ámbar", fondo: "#0B132B", tarjetas: "#1C2541", texto: "#F4D6B0", enlaces: "#5BC0DE", boton: "#D97706", detalle: "#3A506B" },
    { id: "amatista",     nombre: "Amatista",     fondo: "#0E0B1D", tarjetas: "#2A1E4D", texto: "#C9C2E3", enlaces: "#8B7CC7", boton: "#5A3B8C", detalle: "#3A3A52" },
    { id: "granada",      nombre: "Granada",      fondo: "#1A0F2E", tarjetas: "#3B1B4F", texto: "#F4D7D4", enlaces: "#D6598F", boton: "#FF6B6B", detalle: "#7A2E6F" },
    { id: "ascua",        nombre: "Ascua",        fondo: "#FFF7ED", tarjetas: "#FFE4C7", texto: "#7F1D1D", enlaces: "#F97316", boton: "#DC2626", detalle: "#FDBA74" }
  ];

  /* ---------------------------------------------------------------- color */

  function normalizarHex(valor) {
    if (typeof valor !== "string") return null;
    var v = valor.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(v)) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
    if (!/^[0-9a-fA-F]{6}$/.test(v)) return null;
    return "#" + v.toUpperCase();
  }

  function aRgb(hex) {
    var h = normalizarHex(hex);
    if (!h) return null;
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }

  function luminancia(hex) {
    var rgb = aRgb(hex);
    if (!rgb) return 0;
    var c = rgb.map(function (v) {
      var s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function contraste(a, b) {
    var la = luminancia(a), lb = luminancia(b);
    var alto = Math.max(la, lb), bajo = Math.min(la, lb);
    return (alto + 0.05) / (bajo + 0.05);
  }

  function mezclar(hexA, hexB, proporcion) {
    var a = aRgb(hexA), b = aRgb(hexB);
    if (!a || !b) return normalizarHex(hexA) || normalizarHex(hexB);
    var p = Math.min(1, Math.max(0, proporcion));
    var mezcla = a.map(function (v, i) { return Math.round(v + (b[i] - v) * p); });
    return "#" + mezcla.map(function (v) {
      return v.toString(16).padStart(2, "0").toUpperCase();
    }).join("");
  }

  /* Tinta legible sobre un relleno: blanca o negra, la de mayor contraste.
     Con negro puro (y no casi negro) cualquier relleno llega a 4,58:1 como minimo. */
  function tintaSobre(fondo) {
    return contraste(fondo, "#FFFFFF") >= contraste(fondo, "#000000") ? "#FFFFFF" : "#000000";
  }

  /**
   * Acerca un color al blanco o al negro, conservando su tono, hasta alcanzar
   * el contraste minimo frente a los fondos indicados. La especificacion pide
   * "ajustar el tono de enlaces" en vez de rechazar la paleta del propietario.
   * Si no se alcanza el minimo, devuelve el valor con mejor contraste logrado.
   */
  function ajustarContraste(color, fondos, minimo) {
    var base = normalizarHex(color);
    if (!base) return color;
    var lista = (Array.isArray(fondos) ? fondos : [fondos]).map(normalizarHex).filter(Boolean);
    if (!lista.length) return base;
    function peor(c) {
      return lista.reduce(function (min, f) { return Math.min(min, contraste(c, f)); }, Infinity);
    }
    if (peor(base) >= minimo) return base;
    var fondoClaro = lista.every(function (f) { return luminancia(f) >= 0.35; });
    var destino = fondoClaro ? "#000000" : "#FFFFFF";
    var mejor = base, mejorRatio = peor(base);
    for (var paso = 1; paso <= 20; paso++) {
      var intento = mezclar(base, destino, paso / 20);
      var ratio = peor(intento);
      if (ratio > mejorRatio) { mejor = intento; mejorRatio = ratio; }
      if (ratio >= minimo) return intento;
    }
    return mejor;
  }

  /*
   * APAR-1 (A02 y A04). Colores de error, aviso y correcto: fijos, uno para
   * fondos claros y otro para fondos oscuros, siempre con icono y palabra en
   * pantalla. No dependen del diseno ni de lo que elija el propietario, para que
   * siempre se entiendan.
   */
  var ESTADOS = {
    claro: {
      "--c-red": "#A32620", "--c-red-fill": "#A32620", "--c-on-red": "#FFFFFF", "--c-red-soft": "#FCE9E7",
      "--c-amber": "#7A4B00", "--c-amber-fill": "#7A4B00", "--c-on-amber": "#FFFFFF", "--c-amber-soft": "#FFF3DC",
      "--c-green": "#17663A", "--c-green-soft": "#E5F4EB"
    },
    oscuro: {
      "--c-red": "#FFB5A9", "--c-red-fill": "#8E2A1E", "--c-on-red": "#FFFFFF", "--c-red-soft": "#472420",
      "--c-amber": "#FFCE89", "--c-amber-fill": "#6B4A00", "--c-on-amber": "#FFFFFF", "--c-amber-soft": "#42321A",
      "--c-green": "#8FE0B0", "--c-green-soft": "#1E3A2B"
    }
  };

  /* Claro u oscuro: lo que diga el fondo (el texto negro o el blanco, el que mas contraste). */
  function modoDe(fondo) {
    return contraste(fondo, "#000000") >= contraste(fondo, "#FFFFFF") ? "claro" : "oscuro";
  }

  /*
   * Aclara (modo claro) u oscurece (modo oscuro) un fondo lo justo para que los
   * textos de error, aviso y correcto se lean encima. Un fondo de tono medio
   * (gris, rojo vivo) no deja leer ni texto claro ni oscuro: se acerca al blanco
   * o al negro conservando su tono.
   */
  function asegurarFondo(color, modo) {
    var base = normalizarHex(color);
    var estados = ESTADOS[modo];
    var textos = [estados["--c-red"], estados["--c-amber"], estados["--c-green"]];
    var destino = modo === "claro" ? "#FFFFFF" : "#000000";
    function vale(c) { return textos.every(function (t) { return contraste(t, c) >= 4.5; }); }
    if (vale(base)) return base;
    for (var paso = 1; paso <= 40; paso++) {
      var intento = mezclar(base, destino, paso / 40);
      if (vale(intento)) return intento;
    }
    return destino;
  }

  /* El primer color de la serie (de mas cercano a `desde` a `hasta`) que cumple `vale`. */
  function primeraMezcla(desde, hasta, proporciones, vale) {
    for (var i = 0; i < proporciones.length; i++) {
      var c = mezclar(desde, hasta, proporciones[i]);
      if (vale(c)) return c;
    }
    return normalizarHex(desde);
  }

  /**
   * Resuelve los seis campos del propietario en los colores que el programa
   * usa y los corrige lo justo para que todo se lea (APAR-1, A02):
   * texto, texto suave y enlaces 4,5:1 sobre fondo y tarjetas; boton 3:1 con
   * el fondo y su texto 4,5:1; bordes y foco 3:1; avisos 4,5:1.
   * Un color que ya se lee no se toca. `ajustes` dice cuales se han cambiado,
   * para poder decirselo al propietario. Lo guardado no cambia: se corrige al
   * aplicarlo, tambien en lo que ya estaba guardado.
   */
  function resolverColores(colores) {
    var original = normalizarColores(colores) || colores;
    var modo = modoDe(original.fondo);
    var fondo = asegurarFondo(original.fondo, modo);
    /* Las tarjetas van en el mismo modo que el fondo: un texto no puede leerse
       a la vez sobre un fondo negro y sobre tarjetas blancas. */
    var tarjetas = asegurarFondo(modoDe(original.tarjetas) === modo ? original.tarjetas : mezclar(original.tarjetas, modo === "claro" ? "#FFFFFF" : "#000000", 0.5), modo);
    var fondos = [fondo, tarjetas];
    var texto = ajustarContraste(original.texto, fondos, 4.5);
    var enlaces = ajustarContraste(original.enlaces, fondos, 4.5);
    var boton = ajustarContraste(original.boton, fondos, 3);
    var borde = ajustarContraste(original.detalle, fondos, 3);
    function legibleSobreFondos(minimo) {
      return function (c) { return fondos.every(function (f) { return contraste(c, f) >= minimo; }); };
    }
    var textoSuave = primeraMezcla(texto, fondo, [0.32, 0.26, 0.2, 0.14, 0.08, 0.04, 0], legibleSobreFondos(4.5));
    var acentoSuave = primeraMezcla(fondo, enlaces, [0.14, 0.1, 0.07, 0.04, 0.02, 0], function (c) {
      return contraste(enlaces, c) >= 4.5 && contraste(texto, c) >= 4.5;
    });
    var chrome = modo === "oscuro" ? mezclar(fondo, "#000000", 0.25) : boton;
    return {
      modo: modo,
      fondo: fondo,
      tarjetas: tarjetas,
      texto: texto,
      textoSuave: textoSuave,
      enlaces: enlaces,
      boton: boton,
      detalle: original.detalle,
      borde: borde,
      acentoSuave: acentoSuave,
      chrome: chrome,
      tintaChrome: tintaSobre(chrome),
      tintaBoton: tintaSobre(boton),
      ajustes: {
        fondo: fondo !== normalizarHex(original.fondo),
        tarjetas: tarjetas !== normalizarHex(original.tarjetas),
        texto: texto !== normalizarHex(original.texto),
        enlaces: enlaces !== normalizarHex(original.enlaces),
        boton: boton !== normalizarHex(original.boton),
        borde: borde !== normalizarHex(original.detalle)
      }
    };
  }

  /** El juego completo de variables que el programa recibe para unos colores. */
  function tokensDeColores(colores) {
    var r = resolverColores(colores);
    var t = {
      "--c-bg": r.fondo,
      "--c-surface": r.tarjetas,
      "--c-ink": r.texto,
      "--c-ink-soft": r.textoSuave,
      /* Borde funcional legible; el detalle original queda como separador. */
      "--c-line": r.borde,
      "--c-border-control": r.borde,
      "--c-divider": r.detalle,
      "--c-accent": r.enlaces,
      "--c-accent-fill": r.boton,
      "--c-on-accent": r.tintaBoton,
      "--c-accent-soft": r.acentoSuave,
      "--c-focus-ring": r.enlaces,
      "--c-badge-ring": r.modo === "oscuro" ? "#FFFFFF" : "transparent",
      "--c-chrome": r.chrome,
      "--c-on-chrome": r.tintaChrome,
      /* AP-1B (AP-17): calendario, listas y barras del navegador en claro u oscuro según el fondo. */
      "--la-esquema": r.modo === "oscuro" ? "dark" : "light"
    };
    var estados = ESTADOS[r.modo];
    Object.keys(estados).forEach(function (k) { t[k] = estados[k]; });
    return t;
  }

  /* Informe de contraste de una combinacion ya resuelta, para el editor. */
  function revisarContraste(colores) {
    var r = resolverColores(colores);
    var avisos = [];
    function exigir(nombre, texto, fondo, minimo) {
      var ratio = contraste(texto, fondo);
      if (ratio < minimo) {
        avisos.push({
          campo: nombre,
          ratio: Math.round(ratio * 100) / 100,
          minimo: minimo,
          mensaje: "El contraste de " + nombre + " es " + (Math.round(ratio * 100) / 100) +
            ":1 y el minimo exigido es " + minimo + ":1."
        });
      }
    }
    exigir("texto sobre fondo", r.texto, r.fondo, 4.5);
    exigir("texto sobre tarjetas", r.texto, r.tarjetas, 4.5);
    exigir("enlaces sobre fondo", r.enlaces, r.fondo, 4.5);
    exigir("enlaces sobre tarjetas", r.enlaces, r.tarjetas, 4.5);
    exigir("tinta del boton", r.tintaBoton, r.boton, 4.5);
    exigir("borde funcional sobre fondo", r.borde, r.fondo, 3);
    exigir("borde funcional sobre tarjetas", r.borde, r.tarjetas, 3);
    return avisos;
  }

  /*
   * AP-4B (AP-40). Un color de la empresa que se parece al rojo de los errores
   * confunde: un botón o un borde «rojo error» parece un fallo. El contraste no lo
   * ve (#C00000 se lee bien), así que se mira el tono: rojo vivo, ni muy oscuro ni
   * muy claro para el fondo. El granate (más oscuro y más azul) no avisa.
   */
  function aHsl(hex) {
    var rgb = aRgb(hex);
    if (!rgb) return null;
    var r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    var l = (max + min) / 2, h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    return [(h + 360) % 360, s, l];
  }
  function desdeHsl(h, s, l) {
    var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    var p = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return "#" + p.map(function (v) { return Math.round((v + m) * 255).toString(16).padStart(2, "0").toUpperCase(); }).join("");
  }
  var TONO_ROJO_ERROR = 3;
  function pareceRojoError(hex, modo) {
    var hsl = aHsl(hex);
    if (!hsl) return false;
    var dist = Math.abs(hsl[0] - TONO_ROJO_ERROR);
    dist = Math.min(dist, 360 - dist);
    /* En fondo oscuro, un rojo vivo también se lee como error, aunque el rojo
       de los errores de ese modo sea más claro. */
    var luz = modo === "oscuro" ? [0.32, 0.85] : [0.32, 0.62];
    return dist <= 10 && hsl[1] >= 0.55 && hsl[2] >= luz[0] && hsl[2] <= luz[1];
  }
  /* «Usar el parecido»: el mismo color, un poco más azul (granate) y más oscuro
     en fondo claro o más claro en fondo oscuro. */
  function sugerirLejosDelRojo(hex, modo) {
    var hsl = aHsl(hex);
    if (!hsl) return normalizarHex(hex);
    var l = modo === "oscuro" ? Math.min(0.9, Math.max(hsl[2], 0.72)) : Math.min(hsl[2] * 0.8, 0.3);
    return desdeHsl(345, Math.min(1, hsl[1]), l);
  }
  /* Los colores que ya trae cada diseño y cada paleta no avisan: los eligió
     quien diseñó el programa. Se avisa de lo que elige la empresa. */
  var coloresPropios = null;
  function esColorPropio(hex) {
    if (!coloresPropios) {
      coloresPropios = {};
      DISENOS.forEach(function (d) {
        var c = coloresDe({ diseno: d.id });
        Object.keys(c || {}).forEach(function (k) { var h = normalizarHex(c[k]); if (h) coloresPropios[h] = true; });
      });
      PALETAS.forEach(function (p) {
        ["fondo", "tarjetas", "texto", "enlaces", "boton", "detalle"].forEach(function (k) { var h = normalizarHex(p[k]); if (h) coloresPropios[h] = true; });
      });
    }
    return coloresPropios[normalizarHex(hex)] === true;
  }
  function parecidosAlRojoDeError(colores) {
    var c = normalizarColores(colores) || colores || {};
    var modo = modoDe(normalizarHex(c.fondo) || "#FFFFFF");
    return ["enlaces", "boton", "detalle"].filter(function (campo) {
      return normalizarHex(c[campo]) && !esColorPropio(c[campo]) && pareceRojoError(c[campo], modo);
    }).map(function (campo) {
      return { campo: campo, color: normalizarHex(c[campo]), sugerido: sugerirLejosDelRojo(c[campo], modo) };
    });
  }

  /* ------------------------------------------------------- normalizacion */

  function esDisenoRegistrado(id) {
    return DISENOS.some(function (d) { return d.id === id; });
  }

  function paletaPorId(id) {
    for (var i = 0; i < PALETAS.length; i++) if (PALETAS[i].id === id) return PALETAS[i];
    return null;
  }

  function normalizarColores(entrada) {
    if (!entrada || typeof entrada !== "object") return null;
    var salida = {};
    for (var i = 0; i < CAMPOS.length; i++) {
      var hex = normalizarHex(entrada[CAMPOS[i].id]);
      if (!hex) return null;
      salida[CAMPOS[i].id] = hex;
    }
    return salida;
  }

  /* Una configuracion invalida no se aplica: se devuelve null y manda la base. */
  function normalizarConfig(entrada) {
    if (!entrada || typeof entrada !== "object") return null;
    var diseno = typeof entrada.diseno === "string" ? entrada.diseno : "";
    if (!esDisenoRegistrado(diseno)) return null;
    var paleta = typeof entrada.paleta === "string" && paletaPorId(entrada.paleta) ? entrada.paleta : null;
    var colores = normalizarColores(entrada.colores);
    return {
      diseno: diseno,
      paleta: paleta,
      colores: colores,
      revision: Number(entrada.revision) > 0 ? Number(entrada.revision) : 1,
      actualizadoPor: typeof entrada.actualizadoPor === "string" ? entrada.actualizadoPor : "",
      actualizadoEn: typeof entrada.actualizadoEn === "string" ? entrada.actualizadoEn : "",
      anterior: entrada.anterior && typeof entrada.anterior === "object" ? entrada.anterior : null
    };
  }

  /* ------------------------------------------- copia en el equipo (A15) */
  /* APAR-5 (A15): lo último que el servidor confirmó para una empresa queda en
     este equipo. Se pone al arrancar, antes de que conteste el servidor, y se usa
     si no contesta. Va por empresa: nunca se pone la de otra. Solo se escribe con
     lo que dice el servidor, nunca con una prueba ni con un guardado solo local. */
  function guardarCopia(empresa, config) {
    if (!empresa) return;
    try {
      if (!config) { localStorage.removeItem(CLAVE_ULTIMA + empresa); return; }
      localStorage.setItem(CLAVE_ULTIMA + empresa, JSON.stringify({
        diseno: config.diseno, paleta: config.paleta, colores: config.colores, revision: config.revision
      }));
    } catch (e) {}
  }

  function leerCopia(empresa) {
    if (!empresa) return null;
    try {
      var bruto = localStorage.getItem(CLAVE_ULTIMA + empresa);
      return bruto ? normalizarConfig(JSON.parse(bruto)) : null;
    } catch (e) { return null; }
  }

  /* Lo que se ve de una configuración: si coincide, no hace falta repintar. */
  function claveVista(c) {
    return c ? JSON.stringify([c.diseno, c.paleta || null, c.colores || null, c.revision || null]) : "";
  }

  /* --------------------------------------------------------------- aplicar */

  var raiz = document.documentElement;
  var estado = { config: null, origen: "base" };

  var VARIABLES = ["--c-bg", "--c-surface", "--c-ink", "--c-ink-soft", "--c-line", "--c-border-control",
    "--c-divider", "--c-accent", "--c-accent-fill", "--c-on-accent", "--c-accent-soft",
    "--c-focus-ring", "--c-badge-ring", "--c-chrome", "--c-on-chrome",
    "--c-red", "--c-red-fill", "--c-on-red", "--c-red-soft",
    "--c-amber", "--c-amber-fill", "--c-on-amber", "--c-amber-soft",
    "--c-green", "--c-green-soft", "--la-esquema"];

  function limpiarVariables() {
    var estilo = raiz.style;
    VARIABLES.forEach(function (t) { estilo.removeProperty(t); });
  }

  function aplicarColores(colores) {
    var estilo = raiz.style;
    var t = tokensDeColores(colores);
    Object.keys(t).forEach(function (k) { estilo.setProperty(k, t[k]); });
  }

  /* ------------------------------------------------- marca en el papel */

  /* APAR-4 (A25): los documentos (PDF de inventario, informes impresos) usan el
     color del botón de la empresa, oscurecido lo justo para leerse sobre blanco.
     Sale de lo que la empresa tiene guardado, nunca de una prueba: un documento
     para otra persona no puede llevar unos colores que nadie ha elegido aún. */
  var configPapel = null;

  function colorParaPapel() {
    if (!configPapel) return null;
    var boton = normalizarHex(coloresDe(configPapel).boton);
    return boton ? ajustarContraste(boton, "#FFFFFF", 4.5) : null;
  }

  function fijarPapel(config) {
    configPapel = config || null;
    var color = colorParaPapel();
    if (color) raiz.style.setProperty("--la-color-papel", color);
    else raiz.style.removeProperty("--la-color-papel");
  }

  /* AP-4E (AP-106, fase 1): la barra del navegador y la de la app instalada
     (<meta name="theme-color">) llevan el color de la marca de la empresa, el
     mismo de la barra lateral. Sin apariencia vuelve al de L&A Suite. El nombre
     y el icono de la app por empresa quedan para la decisión 7. */
  var BARRA_BASE = "#15171B";

  function fijarBarra(config, colores) {
    try {
      var color = BARRA_BASE;
      if (config) {
        var vivo = normalizarHex((raiz.style.getPropertyValue("--c-chrome") || "").trim());
        color = vivo || normalizarHex(resolverColores(colores || coloresDe(config)).chrome) || BARRA_BASE;
      }
      var meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("name", "theme-color");
        (document.head || raiz).appendChild(meta);
      }
      if (meta.getAttribute("content") !== color) meta.setAttribute("content", color);
    } catch (e) { /* la barra del navegador no es imprescindible */ }
  }

  /* APAR-4 (A13): encaja un logo en una caja sin deformarlo. Sin medidas
     válidas devuelve null: mejor no dibujarlo que dibujarlo estirado. */
  function encajarLogo(ancho, alto, maxAncho, maxAlto) {
    var a = Number(ancho), b = Number(alto);
    if (!isFinite(a) || !isFinite(b) || !(a > 0) || !(b > 0)) return null;
    var escala = Math.min(Number(maxAncho) / a, Number(maxAlto) / b);
    return { ancho: a * escala, alto: b * escala };
  }

  /* APAR-4 (A24): un logo es «blanco» si casi todo lo que se ve es muy claro y
     el resto es transparente. Sobre el papel blanco del ticket no se vería. Un
     logo con su propio recuadro de color no cuenta: ese sí se ve. Recibe los
     píxeles RGBA de la imagen (lo que da getImageData). */
  function esLogoClaro(datos) {
    if (!datos || !datos.length) return false;
    var total = Math.floor(datos.length / 4), visibles = 0, claros = 0, transparentes = 0;
    for (var i = 0; i < total * 4; i += 4) {
      if (datos[i + 3] < 128) { transparentes++; continue; }
      visibles++;
      var luz = (0.2126 * datos[i] + 0.7152 * datos[i + 1] + 0.0722 * datos[i + 2]) / 255;
      if (luz >= 0.85) claros++;
    }
    if (!visibles) return false;
    return transparentes / total >= 0.05 && claros / visibles >= 0.9;
  }

  /* Los seis colores de una paleta de biblioteca, sin tokens derivados. */
  function coloresDePaleta(id) {
    var p = paletaPorId(id);
    if (!p) return null;
    return { fondo: p.fondo, tarjetas: p.tarjetas, texto: p.texto, enlaces: p.enlaces, boton: p.boton, detalle: p.detalle };
  }

  /** Lo que el motor escribe en la pagina para una configuracion. Vacio si mandan los colores del diseno. */
  function tokensDe(entrada) {
    var config = normalizarConfig(entrada);
    if (!config) return {};
    var colores = config.colores || (config.paleta ? coloresDePaleta(config.paleta) : null);
    return colores ? tokensDeColores(colores) : {};
  }

  /* ------------------------------------------------ este equipo (AP-4C) */
  /*
   * AP-4C (AP-79 y AP-80). Cada equipo puede verse en claro u oscuro y con letra
   * grande, sin cambiar la empresa. Decisión 3 del propietario sin respuesta: se
   * sigue la recomendación del informe (de cada equipo; la empresa lo puede
   * apagar en «Apariencia de la empresa»). Se guarda solo en este navegador
   * (localStorage), nunca en el almacén que viaja a los demás equipos.
   *   modo: "empresa" (como la eligió la empresa), "claro", "oscuro" o
   *         "sistema" (sigue el ajuste claro u oscuro del equipo).
   */
  var CLAVE_EQUIPO = "la:apariencia:equipo";
  var MODOS_EQUIPO = ["empresa", "claro", "oscuro", "sistema"];

  function preferenciasEquipo() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem(CLAVE_EQUIPO) || "null"); } catch (e) { p = null; }
    if (!p || typeof p !== "object") p = {};
    return { modo: MODOS_EQUIPO.indexOf(p.modo) >= 0 ? p.modo : "empresa", letraGrande: p.letraGrande === true };
  }

  /* La empresa decide en su ficha si cada equipo puede elegir claro u oscuro. */
  function empresaPermiteEquipo() {
    var e = window.__laEmpresaEquipo;
    return !(e && e.permitido === false);
  }

  function sistemaOscuro() {
    try { return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches === true; } catch (e) { return false; }
  }

  /* El modo que este equipo pide ahora, o null si manda la empresa. */
  function modoEquipo() {
    var p = preferenciasEquipo();
    if (p.modo === "empresa" || !empresaPermiteEquipo()) return null;
    if (p.modo === "sistema") return sistemaOscuro() ? "oscuro" : "claro";
    return p.modo;
  }

  /*
   * Los colores de la empresa llevados a claro u oscuro. Se queda la marca (el
   * botón, los enlaces y un toque del botón en el fondo) y cambian el fondo, las
   * tarjetas y el texto. resolverColores corrige después lo justo para que todo
   * se lea. Si ya está en ese modo, no se toca.
   */
  function coloresParaModo(colores, modo) {
    var c = normalizarColores(colores);
    if (!c || (modo !== "claro" && modo !== "oscuro") || modoDe(c.fondo) === modo) return colores;
    if (modo === "oscuro") {
      return {
        fondo: mezclar("#141619", c.boton, 0.06),
        tarjetas: mezclar("#1E2125", c.boton, 0.06),
        texto: "#EEF0F3",
        enlaces: c.enlaces,
        boton: c.boton,
        detalle: mezclar(c.detalle, "#FFFFFF", 0.25)
      };
    }
    return {
      fondo: mezclar("#F7F7F5", c.boton, 0.04),
      tarjetas: "#FFFFFF",
      texto: "#1A1D21",
      enlaces: c.enlaces,
      boton: c.boton,
      detalle: mezclar(c.detalle, "#000000", 0.2)
    };
  }

  function marcarLetra() {
    if (preferenciasEquipo().letraGrande) raiz.setAttribute("data-la-letra", "grande");
    else raiz.removeAttribute("data-la-letra");
  }

  function reaplicarEquipo() {
    marcarLetra();
    if (estado && estado.config) aplicar(estado.config, estado.origen);
    try { window.dispatchEvent(new CustomEvent("la-apariencia:equipo", { detail: preferenciasEquipo() })); } catch (e) {}
  }

  function guardarPreferenciasEquipo(cambios) {
    var p = preferenciasEquipo();
    if (cambios && MODOS_EQUIPO.indexOf(cambios.modo) >= 0) p.modo = cambios.modo;
    if (cambios && typeof cambios.letraGrande === "boolean") p.letraGrande = cambios.letraGrande;
    try { localStorage.setItem(CLAVE_EQUIPO, JSON.stringify(p)); } catch (e) { /* sin almacenamiento: vale para esta visita */ }
    reaplicarEquipo();
    return p;
  }

  /** Aplica una configuracion ya normalizada. `null` devuelve la interfaz base. */
  function aplicar(config, origen) {
    try {
      limpiarVariables();
      if (!config) {
        raiz.removeAttribute("data-la-diseno");
        raiz.removeAttribute("data-la-paleta");
        raiz.removeAttribute("data-la-personalizada");
        raiz.removeAttribute("data-la-origen");
        raiz.removeAttribute("data-la-modo-equipo");
        estado = { config: null, origen: "base" };
      } else {
        raiz.setAttribute("data-la-diseno", config.diseno);
        if (config.paleta) raiz.setAttribute("data-la-paleta", config.paleta);
        else raiz.removeAttribute("data-la-paleta");
        if (config.colores) raiz.setAttribute("data-la-personalizada", "");
        else raiz.removeAttribute("data-la-personalizada");
        /* Una paleta de biblioteca se resuelve igual que una propia, para que
           los enlaces y los bordes funcionales alcancen su contraste minimo.
           Los bloques de la hoja de estilos quedan como reserva sin JS. */
        var colores = config.colores || (config.paleta ? coloresDePaleta(config.paleta) : null);
        /* AP-4C: el modo de este equipo. Durante una prueba se ve tal cual. */
        var objetivo = origen === "prueba" ? null : modoEquipo();
        var base = colores || coloresDe(config);
        if (objetivo && modoDe(normalizarHex(base.fondo) || "#FFFFFF") !== objetivo) {
          colores = coloresParaModo(base, objetivo);
          raiz.setAttribute("data-la-modo-equipo", objetivo);
        } else {
          raiz.removeAttribute("data-la-modo-equipo");
        }
        if (colores) aplicarColores(colores);
        raiz.setAttribute("data-la-origen", origen || "empresa");
        estado = { config: config, origen: origen || "empresa" };
      }
      marcarLetra();
      fijarBarra(estado.config, colores);
      /* APAR-4 (A25): el color del papel sigue a lo guardado; una prueba no lo cambia. */
      if (!config || estado.origen === "base") fijarPapel(null);
      else if (estado.origen !== "prueba") fijarPapel(config);
      pintarAviso();
      emitir();
      return true;
    } catch (error) {
      /* Nunca dejar la suite sin interfaz por un fallo de apariencia. */
      try {
        limpiarVariables();
        raiz.removeAttribute("data-la-diseno");
        raiz.removeAttribute("data-la-paleta");
        raiz.removeAttribute("data-la-personalizada");
        raiz.removeAttribute("data-la-origen");
      } catch (e) {}
      estado = { config: null, origen: "base" };
      fijarBarra(null);
      return false;
    }
  }

  function emitir() {
    try {
      window.dispatchEvent(new CustomEvent("la-apariencia:cambio", {
        detail: { diseno: estado.config ? estado.config.diseno : null, origen: estado.origen }
      }));
    } catch (e) {}
  }

  /* -------------------------------------------------------------- contexto */

  function empresaActiva() {
    return window.__empresaActivaIdParaContexto || "";
  }

  function usuarioActivo() {
    return window.__usuarioActivoNombre || "";
  }

  function contextoApariencia() {
    return JSON.stringify([empresaActiva(), window.__laUsuarioAparienciaId || usuarioActivo()]);
  }

  function claveSesion() {
    return CLAVE_PRUEBA + ":" + contextoApariencia();
  }

  function claveBiblioteca() {
    return CLAVE_BIBLIOTECA + ":" + contextoApariencia();
  }

  /* ------------------------------------------------------------ almacenaje */

  /* Estado del contrato de servidor, para que el editor pueda decirlo claro. */
  var servidor = { disponible: null, puedeAplicar: null, motivo: "" };

  /* AP-4B (AP-77): el botón «Apariencia» solo para quien puede cambiarla. Sin
     servidor (todo en este equipo) o sin respuesta todavía, se puede. La página
     lo marca para que la hoja y el marco escondan el botón. */
  function puedeCambiar() { return servidor.puedeAplicar !== false; }
  var permisoMarcado = null;
  function marcarPermiso() {
    var valor = puedeCambiar() ? "si" : "no";
    if (document.documentElement) document.documentElement.setAttribute("data-la-apariencia-cambia", valor);
    if (valor === permisoMarcado) return;
    permisoMarcado = valor;
    try { window.dispatchEvent(new CustomEvent("la-apariencia:permiso", { detail: { puedeCambiar: valor === "si" } })); } catch (e) { /* sin eventos */ }
  }

  function clienteNube() {
    return window.__nubeActiva ? (window.__nubeCliente || null) : null;
  }

  /**
   * El contrato de servidor todavia no esta desplegado en este entorno.
   * Postgres responde 42883 y PostgREST responde PGRST202 cuando la funcion
   * no esta en su cache de esquema; ambos significan lo mismo aqui.
   */
  function contratoAusente(error) {
    if (!error) return false;
    var codigo = String(error.code || "");
    var texto = String(error.message || "");
    return codigo === "42883" || codigo === "PGRST202" ||
      /does not exist|could not find the function/i.test(texto);
  }

  function desdeRpc(datos) {
    if (!datos || datos.ok !== true || datos.existe !== true) return null;
    return normalizarConfig({
      diseno: datos.diseno,
      paleta: datos.paleta,
      colores: datos.colores,
      revision: datos.revision,
      actualizadoPor: datos.actualizado_por || "",
      actualizadoEn: datos.actualizado_en || "",
      anterior: datos.anterior || null
    });
  }

  /**
   * Lee la apariencia de la empresa. Prefiere el contrato de servidor
   * (abc_apariencia_leer). Si todavia no esta desplegado, cae a la copia de
   * este navegador y lo deja anotado: una configuracion local NO llega a los
   * demas locales ni a las demas sesiones.
   */
  async function leerEmpresa() {
    try { return await leerEmpresaDelServidor(); } finally { marcarPermiso(); }
  }

  async function leerEmpresaDelServidor() {
    var contexto = contextoApariencia();
    var empresa = empresaActiva();
    var sb = clienteNube();
    if (sb && empresa) {
      try {
        var r = await sb.rpc("abc_apariencia_leer", { p_empresa_id: empresa });
        if (contexto !== contextoApariencia()) return null;
        if (!r.error) {
          servidor = { disponible: true, puedeAplicar: !!(r.data && r.data.puede_aplicar), motivo: "" };
          var leida = desdeRpc(r.data);
          guardarCopia(empresa, leida);
          return leida;
        }
        /* 42883: la funcion no existe todavia en este entorno. */
        servidor = {
          disponible: false,
          puedeAplicar: null,
          motivo: contratoAusente(r.error)
            ? "contrato-no-desplegado"
            : (r.error.code || "error") + ": " + (r.error.message || "")
        };
        /* APAR-5 (A15): sin respuesta útil del servidor, la última confirmada. */
        if (servidor.motivo !== "contrato-no-desplegado" && !/apariencia_no_autorizada/.test(r.error.message || "")) {
          var copiaError = leerCopia(empresa);
          if (copiaError) return copiaError;
        }
      } catch (error) {
        if (contexto !== contextoApariencia()) return null;
        servidor = { disponible: false, puedeAplicar: null, motivo: "sin-respuesta" };
        var copia = leerCopia(empresa);
        if (copia) return copia;
      }
    }
    try {
      if (!window.storage || typeof window.storage.get !== "function") return null;
      var fila = await window.storage.get(CLAVE);
      if (contexto !== contextoApariencia()) return null;
      var bruto = fila && fila.value;
      if (typeof bruto === "string") bruto = JSON.parse(bruto);
      return normalizarConfig(bruto);
    } catch (error) {
      return null;
    }
  }

  /**
   * Guarda la apariencia de la empresa contra la revision leida.
   * Devuelve {ok:true, config} o {ok:false, motivo, actual} si otra sesion
   * publico antes. No inventa fecha ni actor: usa los del contexto y deja
   * que el servidor fije la suya cuando el contrato lo permita.
   */
  function traducirErrorRpc(error) {
    var texto = (error && (error.message || "")) + " " + (error && error.details || "");
    if (/apariencia_no_autorizada/.test(texto)) return { ok: false, motivo: "sin-permiso", servidor: true };
    if (/apariencia_revision_obsoleta/.test(texto)) {
      var m = texto.match(/revision_vigente=(\d+)/);
      return { ok: false, motivo: "revision-obsoleta", servidor: true, revisionVigente: m ? Number(m[1]) : null };
    }
    if (/apariencia_diseno_no_registrado|apariencia_colores_invalidos/.test(texto)) {
      return { ok: false, motivo: "configuracion-invalida", servidor: true };
    }
    if (/apariencia_sin_revision_anterior/.test(texto)) return { ok: false, motivo: "sin-revision-anterior", servidor: true };
    return { ok: false, motivo: "no-guardado", servidor: true, detalle: texto.trim() };
  }

  async function guardarEmpresa(entrada, revisionLeida) {
    var config = normalizarConfig(entrada);
    if (!config) return { ok: false, motivo: "configuracion-invalida" };

    var contexto = contextoApariencia();
    var empresa = empresaActiva();
    var sb = clienteNube();
    if (sb && empresa && servidor.motivo !== "contrato-no-desplegado") {
      var r = await sb.rpc("abc_apariencia_guardar", {
        p_empresa_id: empresa,
        p_revision_leida: revisionLeida == null ? null : Number(revisionLeida),
        p_diseno: config.diseno,
        p_paleta: config.paleta,
        p_colores: config.colores
      });
      if (contexto !== contextoApariencia()) return { ok: false, motivo: "contexto-cambiado" };
      if (!r.error) {
        servidor.disponible = true;
        var guardadoServidor = desdeRpc(r.data);
        guardarCopia(empresa, guardadoServidor);
        aplicar(guardadoServidor, "empresa");
        return { ok: true, config: guardadoServidor, servidor: true };
      }
      if (!contratoAusente(r.error)) {
        var fallo = traducirErrorRpc(r.error);
        if (fallo.motivo === "revision-obsoleta") fallo.actual = await leerEmpresa();
        return fallo;
      }
      servidor = { disponible: false, puedeAplicar: null, motivo: "contrato-no-desplegado" };
    }

    var actual = await leerEmpresa();
    if (contexto !== contextoApariencia()) return { ok: false, motivo: "contexto-cambiado" };
    if (actual && actual.revision !== revisionLeida) {
      return { ok: false, motivo: "revision-obsoleta", actual: actual };
    }
    var siguiente = {
      diseno: config.diseno,
      paleta: config.paleta,
      colores: config.colores,
      revision: (actual ? actual.revision : 0) + 1,
      actualizadoPor: usuarioActivo(),
      actualizadoEn: new Date().toISOString(),
      anterior: actual ? {
        diseno: actual.diseno, paleta: actual.paleta, colores: actual.colores,
        revision: actual.revision, actualizadoPor: actual.actualizadoPor,
        actualizadoEn: actual.actualizadoEn
      } : null
    };
    try {
      await window.storage.set(CLAVE, JSON.stringify(siguiente));
    } catch (error) {
      return { ok: false, motivo: "no-guardado" };
    }
    if (contexto !== contextoApariencia()) return { ok: false, motivo: "contexto-cambiado" };
    var guardado = normalizarConfig(siguiente);
    aplicar(guardado, "empresa");
    /* `soloLocal` avisa de que el cambio NO ha salido de este navegador. */
    return { ok: true, config: guardado, servidor: false, soloLocal: true };
  }

  /** Restaurar crea una revision nueva a partir de la anterior y conserva el historial. */
  /* ------------------------------------------------- delegacion por cargo */
  /* Solo el propietario administra quien mas puede aplicar la apariencia. Si
     el contrato de delegacion no esta desplegado, la seccion no se ofrece en
     vez de fingir que existe. */

  async function llamarDelegacion(rpc, parametros) {
    var sb = clienteNube();
    if (!sb || !empresaActiva()) return { ok: false, motivo: "sin-conexion" };
    var r = await sb.rpc(rpc, Object.assign({ p_empresa_id: empresaActiva() }, parametros || {}));
    if (!r.error) {
      return { ok: true, delegaciones: (r.data && r.data.delegaciones) || [], cargos: (r.data && r.data.cargos) || [] };
    }
    if (contratoAusente(r.error)) return { ok: false, motivo: "contrato-no-desplegado" };
    var texto = (r.error.message || "") + " " + (r.error.details || "");
    if (/apariencia_no_autorizada/.test(texto)) return { ok: false, motivo: "sin-permiso", servidor: true };
    if (/apariencia_rol_inexistente/.test(texto)) return { ok: false, motivo: "cargo-inexistente", servidor: true };
    if (/apariencia_rol_no_delegable/.test(texto)) return { ok: false, motivo: "cargo-no-delegable", servidor: true };
    if (/apariencia_rol_requerido/.test(texto)) return { ok: false, motivo: "cargo-requerido", servidor: true };
    return { ok: false, motivo: "error", detalle: texto.trim(), servidor: true };
  }

  function listarDelegaciones() { return llamarDelegacion("abc_apariencia_listar_delegaciones"); }
  function delegar(rol) { return llamarDelegacion("abc_apariencia_delegar", { p_rol: rol }); }
  function retirarDelegacion(rol) { return llamarDelegacion("abc_apariencia_retirar_delegacion", { p_rol: rol }); }

  /* APAR-5 (A19): los últimos 10 cambios de la empresa. Solo lee; volver a uno
     antiguo es guardarlo otra vez con guardarEmpresa, contra la revisión vigente. */
  async function leerHistorial() {
    var sb = clienteNube();
    var empresa = empresaActiva();
    if (!sb || !empresa) return { ok: false, motivo: "sin-conexion" };
    var contexto = contextoApariencia();
    var r;
    try {
      r = await sb.rpc("abc_apariencia_historial", { p_empresa_id: empresa });
    } catch (error) {
      return { ok: false, motivo: "sin-respuesta" };
    }
    if (contexto !== contextoApariencia()) return { ok: false, motivo: "contexto-cambiado" };
    if (r.error) {
      if (contratoAusente(r.error)) return { ok: false, motivo: "contrato-no-desplegado" };
      if (/apariencia_no_autorizada/.test((r.error.message || "") + " " + (r.error.details || ""))) return { ok: false, motivo: "sin-permiso" };
      return { ok: false, motivo: "error" };
    }
    var lista = (r.data && Array.isArray(r.data.revisiones)) ? r.data.revisiones : [];
    return {
      ok: true,
      revisiones: lista.filter(function (x) { return x && esDisenoRegistrado(x.diseno); }).map(function (x) {
        return {
          revision: Number(x.revision),
          diseno: x.diseno,
          paleta: typeof x.paleta === "string" && paletaPorId(x.paleta) ? x.paleta : null,
          colores: normalizarColores(x.colores),
          accion: x.accion === "RESTAURAR" ? "RESTAURAR" : "APLICAR",
          creadoEn: typeof x.creado_en === "string" ? x.creado_en : "",
          actorNombre: typeof x.actor_nombre === "string" ? x.actor_nombre : "",
          vigente: x.vigente === true
        };
      })
    };
  }

  async function restaurarAnterior(revisionLeida) {
    var contexto = contextoApariencia();
    var empresa = empresaActiva();
    var actual = null;
    if (revisionLeida === undefined) {
      actual = await leerEmpresa();
      revisionLeida = actual ? actual.revision : null;
    }
    if (contexto !== contextoApariencia()) return { ok: false, motivo: "contexto-cambiado" };
    var sb = clienteNube();
    if (sb && empresa && servidor.motivo !== "contrato-no-desplegado") {
      var r = await sb.rpc("abc_apariencia_restaurar", {
        p_empresa_id: empresa,
        p_revision_leida: revisionLeida
      });
      if (contexto !== contextoApariencia()) return { ok: false, motivo: "contexto-cambiado" };
      if (!r.error) {
        var restaurado = desdeRpc(r.data);
        guardarCopia(empresa, restaurado);
        aplicar(restaurado, "empresa");
        return { ok: true, config: restaurado, servidor: true };
      }
      return traducirErrorRpc(r.error);
    }
    if (!actual) actual = await leerEmpresa();
    if (contexto !== contextoApariencia()) return { ok: false, motivo: "contexto-cambiado" };
    if (actual && actual.revision !== revisionLeida) {
      return { ok: false, motivo: "revision-obsoleta", actual: actual };
    }
    if (!actual || !actual.anterior) return { ok: false, motivo: "sin-revision-anterior" };
    return guardarEmpresa(actual.anterior, actual.revision);
  }

  /* ---------------------------------------------------- prueba del usuario */

  function leerPrueba() {
    try {
      var bruto = sessionStorage.getItem(claveSesion());
      return bruto ? normalizarConfig(JSON.parse(bruto)) : null;
    } catch (error) { return null; }
  }

  function iniciarPrueba(entrada) {
    var config = normalizarConfig(entrada);
    if (!config) return false;
    try { sessionStorage.setItem(claveSesion(), JSON.stringify(config)); } catch (e) {}
    return aplicar(config, "prueba");
  }

  async function salirPrueba() {
    var contexto = contextoApariencia();
    try { sessionStorage.removeItem(claveSesion()); } catch (e) {}
    var empresa = await leerEmpresa();
    if (contexto !== contextoApariencia()) return false;
    return aplicar(empresa, empresa ? "empresa" : "base");
  }

  /* La prueba desaparece al cambiar de empresa o de persona, y al cerrar la pestaña. */
  function limpiarPruebasDelNavegador() {
    try {
      for (var i = sessionStorage.length - 1; i >= 0; i--) {
        var k = sessionStorage.key(i);
        if (k && k.indexOf(CLAVE_PRUEBA) === 0) sessionStorage.removeItem(k);
      }
    } catch (e) {}
  }

  /* --------------------------------------------------- biblioteca personal */

  function leerBiblioteca() {
    try {
      var bruto = localStorage.getItem(claveBiblioteca());
      var lista = bruto ? JSON.parse(bruto) : [];
      return Array.isArray(lista) ? lista.filter(function (p) { return p && normalizarColores(p); }) : [];
    } catch (error) { return []; }
  }

  function guardarEnBiblioteca(nombre, colores) {
    var limpio = normalizarColores(colores);
    if (!limpio || !nombre) return { ok: false, motivo: "paleta-invalida" };
    var lista = leerBiblioteca();
    var existente = lista.findIndex(function (p) { return p.nombre === nombre; });
    var entrada = Object.assign({ nombre: String(nombre).slice(0, 60) }, limpio);
    if (existente >= 0) lista[existente] = entrada; else lista.push(entrada);
    try {
      localStorage.setItem(claveBiblioteca(), JSON.stringify(lista));
    } catch (error) { return { ok: false, motivo: "no-guardado" }; }
    return { ok: true, reemplazada: existente >= 0, lista: lista };
  }

  /* APAR-3 (A30): una paleta guardada se puede borrar. */
  function borrarDeBiblioteca(nombre) {
    var lista = leerBiblioteca();
    var resto = lista.filter(function (p) { return p.nombre !== nombre; });
    if (resto.length === lista.length) return { ok: false, motivo: "no-existe" };
    try {
      localStorage.setItem(claveBiblioteca(), JSON.stringify(resto));
    } catch (error) { return { ok: false, motivo: "no-guardado" }; }
    return { ok: true, lista: resto };
  }

  /**
   * Importa cinco o seis codigos HEX. Con cinco se conserva el valor actual
   * del sexto campo, como exige la especificacion.
   */
  function importarHex(texto, actuales) {
    var encontrados = String(texto || "").match(/#?[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [];
    var hex = encontrados.map(normalizarHex).filter(Boolean);
    if (hex.length < 5 || hex.length > 6) {
      return { ok: false, motivo: "cantidad-invalida", encontrados: hex.length };
    }
    var base = normalizarColores(actuales) || coloresDe(estado.config) || coloresDe({ diseno: "oliva" });
    var salida = {};
    CAMPOS.forEach(function (campo, i) {
      salida[campo.id] = hex[i] || base[campo.id];
    });
    return { ok: true, colores: salida, conservadoSexto: hex.length === 5 };
  }

  /* APAR-2 (A06): los colores de cada diseño, fijos. Antes se leían del CSS ya
     aplicado, y si la empresa tenía una paleta puesta, sus colores tapaban los
     del diseño: «Colores originales» devolvía los de la paleta. Deben coincidir
     con los bloques html[data-la-diseno="…"] de la-apariencia.css; lo vigila
     tests/rediseno/apar2-ventana-honesta-runtime.mjs. */
  var COLORES_DISENO = {
    oliva:  { fondo: "#F7F2E8", tarjetas: "#FFFDF8", texto: "#1B2420", enlaces: "#7A5718", boton: "#123B2D", detalle: "#8F8470" },
    claro:  { fondo: "#F6F8FC", tarjetas: "#FFFFFF", texto: "#17263B", enlaces: "#244EBC", boton: "#213760", detalle: "#728198" },
    pulso:  { fondo: "#0B121B", tarjetas: "#131F2D", texto: "#EFF7FF", enlaces: "#78E2EE", boton: "#78E2EE", detalle: "#7790A8" },
    patio:  { fondo: "#FFF7ED", tarjetas: "#FFFCF7", texto: "#37261E", enlaces: "#963C2E", boton: "#55362B", detalle: "#927366" },
    rumbo:  { fondo: "#F6F3FC", tarjetas: "#FEFDFF", texto: "#261D38", enlaces: "#5838A7", boton: "#34234F", detalle: "#837494" },
    sello:  { fondo: "#F6F4EE", tarjetas: "#FFFFFF", texto: "#1B211E", enlaces: "#846622", boton: "#14432F", detalle: "#858E85" },
    orbita: { fondo: "#17191C", tarjetas: "#202328", texto: "#F1F3F6", enlaces: "#FF8E7D", boton: "#FF4B32", detalle: "#737D88" },
    ascua:  { fondo: "#FFF7ED", tarjetas: "#FFFCF8", texto: "#341514", enlaces: "#9C3425", boton: "#7F1D1D", detalle: "#A87969" },
    pase:   { fondo: "#F3F3EC", tarjetas: "#FFFFFF", texto: "#19221D", enlaces: "#27533B", boton: "#15251E", detalle: "#7F8E81" }
  };

  /* Colores de una configuracion: los propios, los de su paleta o los de su diseño. */
  function coloresDe(config) {
    if (config && config.colores) return config.colores;
    if (config && config.paleta) {
      var p = paletaPorId(config.paleta);
      if (p) return { fondo: p.fondo, tarjetas: p.tarjetas, texto: p.texto, enlaces: p.enlaces, boton: p.boton, detalle: p.detalle };
    }
    var id = config && Object.prototype.hasOwnProperty.call(COLORES_DISENO, config.diseno) ? config.diseno : "orbita";
    return Object.assign({}, COLORES_DISENO[id]);
  }

  /* ------------------------------------------------------------- aviso UI */

  var aviso = null;

  /* APAR-3 (A26): una sola línea, «Estás probando · Usar en toda la empresa ·
     Salir». Antes solo dejaba editar o salir: para guardar había que volver a
     abrir la ventana. */
  function pintarAviso() {
    try {
      if (estado.origen !== "prueba") {
        if (aviso && aviso.parentNode) aviso.parentNode.removeChild(aviso);
        aviso = null;
        return;
      }
      if (aviso) return;
      aviso = document.createElement("div");
      aviso.className = "la-apariencia-aviso";
      aviso.setAttribute("role", "status");
      var texto = document.createElement("span");
      texto.textContent = "Estás probando";
      var usar = document.createElement("button");
      usar.type = "button";
      usar.textContent = "Usar en toda la empresa";
      /* Un cargo que solo puede mirar no ve el botón: le diría que no al pulsarlo. */
      if (servidor.puedeAplicar === false) usar.hidden = true;
      usar.addEventListener("click", function () { usarPrueba(usar, texto); });
      var salir = document.createElement("button");
      salir.type = "button";
      salir.className = "secundario";
      salir.textContent = "Salir";
      salir.setAttribute("aria-label", "Salir de la prueba");
      salir.addEventListener("click", function () { salirPrueba(); });
      aviso.appendChild(texto);
      aviso.appendChild(usar);
      aviso.appendChild(salir);
      document.body.prepend(aviso);
    } catch (e) {}
  }

  async function usarPrueba(boton, texto) {
    var prueba = leerPrueba();
    if (!prueba) return;
    var contexto = contextoApariencia();
    boton.disabled = true;
    var actual = await leerEmpresa();
    if (contexto !== contextoApariencia()) return;
    var r = await guardarEmpresa(prueba, actual ? actual.revision : null);
    boton.disabled = false;
    if (r.ok) {
      try { sessionStorage.removeItem(claveSesion()); } catch (e) {}
      pintarAviso();
      return;
    }
    texto.textContent = r.motivo === "sin-permiso"
      ? "Solo el propietario puede usarla en toda la empresa"
      : r.motivo === "revision-obsoleta"
        ? "Otra persona acaba de cambiarla. Pulsa otra vez"
        : "No se ha guardado. Inténtalo otra vez";
  }

  /* ------------------------------------------------------------- arranque */

  var contextoVigilado = contextoApariencia();

  async function resolver() {
    var contexto = contextoApariencia();
    var prueba = leerPrueba();
    if (prueba) {
      var aplicada = aplicar(prueba, "prueba");
      /* APAR-4 (A25): durante la prueba, los documentos siguen con lo guardado. */
      leerEmpresa().then(function (guardada) {
        if (contexto === contextoApariencia()) fijarPapel(guardada);
      }, function () {});
      return aplicada;
    }
    /* APAR-5 (A15): mientras contesta el servidor, la última confirmada en este
       equipo para esta empresa. Así no se ve un instante la de fábrica. */
    var copia = leerCopia(empresaActiva());
    if (copia && claveVista(copia) !== claveVista(estado.origen === "empresa" ? estado.config : null)) aplicar(copia, "empresa");
    var empresa = await leerEmpresa();
    if (contexto !== contextoApariencia()) return false;
    /* Órbita es el marco visual base de la suite. Antes, la ausencia de una
       configuración por empresa llamaba a aplicar(null) y eliminaba
       data-la-diseno, devolviendo las pantallas al CSS histórico aunque
       index.html ya hubiera fijado Órbita antes del primer render. Una
       configuración explícita sigue teniendo precedencia; solo el fallback
       sin empresa usa ahora el diseño base registrado. */
    return aplicar(empresa || { diseno: "orbita" }, empresa ? "empresa" : "base");
  }

  function cambiaDeEmpresa(anterior, actual) {
    try {
      var a = JSON.parse(anterior)[0], b = JSON.parse(actual)[0];
      return Boolean(a) && Boolean(b) && a !== b;
    } catch (e) { return true; }
  }

  function vigilarContexto() {
    setInterval(function () {
      var actual = contextoApariencia();
      if (actual === contextoVigilado) return;
      var anterior = contextoVigilado;
      contextoVigilado = actual;
      /* APAR-3 (A26): la prueba solo se quita al pasar de una empresa a otra.
         Al recargar, el programa arranca sin empresa y la pone después; ese
         paso no es un cambio de empresa y antes borraba la prueba. */
      if (cambiaDeEmpresa(anterior, actual)) limpiarPruebasDelNavegador();
      servidor = { disponible: null, puedeAplicar: null, motivo: "" };
      marcarPermiso();
      /* APAR-5 (A15): la copia de la nueva empresa, si este equipo la tiene. */
      var copiaNueva = leerCopia(empresaActiva());
      aplicar(copiaNueva || { diseno: "orbita" }, copiaNueva ? "empresa" : "base");
      window.dispatchEvent(new CustomEvent("la-apariencia:contexto-cambiado"));
      resolver();
    }, 1500);
    /* APAR-3 (A26): ya no se borra al salir de la página, para que la prueba
       aguante una recarga. Sigue sin salir de esta pestaña (se guarda solo en
       la sesión del navegador) y se borra al cambiar de empresa o de persona. */
  }

  /* ------------------------------------------- otros equipos (A14) */
  /* APAR-5 (A14): si alguien cambia la apariencia en otro equipo, este la vuelve
     a leer al regresar a la ventana del programa y cada 30 segundos mientras se
     ve (menos de un minuto en total). No cambia nada mientras hay un cobro en
     marcha (la caja lo marca en window.__laCobroEnCurso), mientras la ventana de
     apariencia está abierta ni durante una prueba: lo deja pendiente y lo pone
     en cuanto se puede, sin esperar otra vuelta. */
  var CADA_MS = 30000;
  var vigia = { ultima: 0, ultimoAviso: 0, pendiente: false, enCurso: null };

  function bloqueoActual() {
    if (window.__laCobroEnCurso === true) return "cobro";
    if (document.querySelector(".la-ed")) return "ventana-abierta";
    return "";
  }

  async function revisarCambios() {
    if (!clienteNube() || !empresaActiva()) return { cambiado: false, motivo: "sin-servidor" };
    if (servidor.motivo === "contrato-no-desplegado") return { cambiado: false, motivo: "contrato-no-desplegado" };
    if (bloqueoActual()) { vigia.pendiente = true; return { cambiado: false, motivo: bloqueoActual() }; }
    if (vigia.enCurso) return vigia.enCurso;
    vigia.enCurso = (async function () {
      vigia.ultima = Date.now();
      vigia.pendiente = false;
      var contexto = contextoApariencia();
      var leida = await leerEmpresa();
      if (contexto !== contextoApariencia()) return { cambiado: false, motivo: "contexto-cambiado" };
      if (servidor.disponible !== true) return { cambiado: false, motivo: "sin-respuesta" };
      if (estado.origen === "prueba") { fijarPapel(leida); return { cambiado: false, motivo: "prueba" }; }
      if (bloqueoActual()) { vigia.pendiente = true; return { cambiado: false, motivo: bloqueoActual() }; }
      if (claveVista(leida) === claveVista(estado.origen === "empresa" ? estado.config : null)) return { cambiado: false, motivo: "igual" };
      aplicar(leida || { diseno: "orbita" }, leida ? "empresa" : "base");
      return { cambiado: true, motivo: "" };
    })();
    try { return await vigia.enCurso; } finally { vigia.enCurso = null; }
  }

  function seVe() { return document.visibilityState !== "hidden"; }

  function alVolver() {
    if (!seVe()) return;
    /* Varios avisos seguidos (foco y visibilidad a la vez) cuentan como uno. */
    if (Date.now() - vigia.ultimoAviso < 3000) return;
    vigia.ultimoAviso = Date.now();
    revisarCambios();
  }

  function vigilarCambios() {
    vigia.ultima = Date.now();
    setInterval(function () {
      if (!seVe()) return;
      if (vigia.pendiente && !bloqueoActual()) { revisarCambios(); return; }
      if (Date.now() - vigia.ultima >= CADA_MS) revisarCambios();
    }, 5000);
    window.addEventListener("focus", alVolver);
    document.addEventListener("visibilitychange", alVolver);
  }

  window.__laApariencia = true;
  window.LAApariencia = {
    DISENOS: DISENOS,
    PALETAS: PALETAS,
    CAMPOS: CAMPOS,
    estado: function () { return { diseno: estado.config ? estado.config.diseno : null, origen: estado.origen, config: estado.config }; },
    contexto: contextoApariencia,
    aplicar: function (config, origen) { return aplicar(normalizarConfig(config), origen || "empresa"); },
    resolver: resolver,
    leerEmpresa: leerEmpresa,
    estadoServidor: function () { return { disponible: servidor.disponible, puedeAplicar: servidor.puedeAplicar, motivo: servidor.motivo }; },
    guardarEmpresa: guardarEmpresa,
    restaurarAnterior: restaurarAnterior,
    leerHistorial: leerHistorial,
    revisarCambios: revisarCambios,
    listarDelegaciones: listarDelegaciones,
    delegar: delegar,
    retirarDelegacion: retirarDelegacion,
    iniciarPrueba: iniciarPrueba,
    salirPrueba: salirPrueba,
    enPrueba: function () { return estado.origen === "prueba"; },
    leerBiblioteca: leerBiblioteca,
    guardarEnBiblioteca: guardarEnBiblioteca,
    borrarDeBiblioteca: borrarDeBiblioteca,
    importarHex: importarHex,
    coloresDe: coloresDe,
    coloresDePaleta: coloresDePaleta,
    resolverColores: resolverColores,
    tokensDe: tokensDe,
    tokensDeColores: tokensDeColores,
    ajustarContraste: ajustarContraste,
    revisarContraste: revisarContraste,
    parecidosAlRojoDeError: parecidosAlRojoDeError,
    preferenciasEquipo: preferenciasEquipo,
    guardarPreferenciasEquipo: guardarPreferenciasEquipo,
    coloresParaModo: coloresParaModo,
    modoEquipo: modoEquipo,
    empresaPermiteEquipo: empresaPermiteEquipo,
    puedeCambiar: puedeCambiar,
    contraste: contraste,
    tintaSobre: tintaSobre,
    colorParaPapel: colorParaPapel,
    encajarLogo: encajarLogo,
    esLogoClaro: esLogoClaro,
    normalizarHex: normalizarHex
  };

  /* AP-4C: la letra grande de este equipo, desde el primer momento. Y se vuelve a
     poner si la empresa cambia el permiso o el equipo pasa de claro a oscuro. */
  marcarLetra();
  window.addEventListener("la:empresa-equipo", reaplicarEquipo);
  try {
    var sistema = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    var alCambiarSistema = function () { if (preferenciasEquipo().modo === "sistema") reaplicarEquipo(); };
    if (sistema && typeof sistema.addEventListener === "function") sistema.addEventListener("change", alCambiarSistema);
    else if (sistema && typeof sistema.addListener === "function") sistema.addListener(alCambiarSistema);
  } catch (e) { /* navegador sin preferencias de color */ }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { resolver(); vigilarContexto(); vigilarCambios(); });
  } else {
    resolver();
    vigilarContexto();
    vigilarCambios();
  }
})();

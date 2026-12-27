/*
 * L&A Suite · marco común Órbita
 *
 * Esta capa no duplica la lógica de navegación ni de permisos. Observa el
 * contenedor React que ya existe y le da una única composición visual:
 * cabecera, barra lateral, contenido y navegación móvil. Los controles
 * existentes siguen siendo los que reciben el clic; aquí solo se les ofrece
 * un punto de entrada común.
 */
(function () {
  /* AP-4B (AP-77): «Apariencia» solo para quien puede cambiarla. Sin respuesta del
     servidor todavía, o sin servidor, se puede. */
  function puedeCambiarAparienciaAP4B() {
    var m = window.LAApariencia;
    return !(m && typeof m.puedeCambiar === "function" && m.puedeCambiar() === false);
  }
  "use strict";
  if (window.__laOrbitaShell) return;
  window.__laOrbitaShell = true;

  var root = null;
  var marco = null;
  var cabecera = null;
  var dialogo = null;
  var contextoBoton = null;
  var perfilMenu = null;
  var observador = null;
  var prepararPendiente = false;
  var ultimoContexto = "";

  function h(tag, props, children) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (key) {
      var value = props[key];
      if (key === "texto") node.textContent = value;
      else if (key.indexOf("on") === 0 && typeof value === "function") node.addEventListener(key.slice(2), value);
      else if (value != null) node.setAttribute(key, value);
    });
    (children || []).forEach(function (child) { if (child) node.appendChild(child); });
    return node;
  }

  function textoVisible(node) { return String(node && node.textContent || "").replace(/\s+/g, " ").trim(); }

  /* APAR-4 (A12): la cabecera enseña la marca del negocio, su logo sobre un
     recuadro blanco o, sin logo, su nombre, y debajo «Con L&A Suite». Sin
     empresa (pantalla de entrada) sigue el logo de L&A Suite. El programa
     publica la marca en window.__laMarcaNegocio y avisa con «la:marca-negocio». */
  function pintarMarcaNegocio(contenedor) {
    if (!contenedor) return;
    var datos = window.__laMarcaNegocio;
    var hijo;
    if (datos && (datos.nombre || datos.logo)) {
      hijo = h("span", { class: "la-marca-negocio la-marca-negocio-cabecera", "data-la-marca-negocio": "cabecera" }, [
        datos.logo
          ? h("span", { class: "la-marca-negocio-logo" }, [h("img", { src: datos.logo, alt: "Logo de " + (datos.nombre || "la empresa") })])
          : h("span", { class: "la-marca-negocio-nombre", texto: datos.nombre }),
        h("span", { class: "la-marca-negocio-con", texto: "Con L&A Suite" })
      ]);
    } else {
      hijo = h("img", { class: "la-orbita-brand-logo", src: "./la-suite-logo.svg", alt: "L&A Suite", width: "128", height: "94" });
    }
    while (contenedor.firstChild) contenedor.removeChild(contenedor.firstChild);
    contenedor.appendChild(hijo);
  }
  window.addEventListener("la:marca-negocio", function () {
    Array.prototype.forEach.call(document.querySelectorAll(".la-orbita-brand"), pintarMarcaNegocio);
  });

  function iconoCabecera(path) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "22");
    svg.setAttribute("height", "22");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    var trazo = document.createElementNS("http://www.w3.org/2000/svg", "path");
    trazo.setAttribute("d", path);
    svg.appendChild(trazo);
    return svg;
  }

  function textoSiCambia(node, value) {
    if (!node || node.textContent === value) return;
    node.textContent = value;
  }

  function nombreDisenoActivo() {
    var id = document.documentElement.getAttribute("data-la-diseno") || "orbita";
    var nombres = {
      oliva: "Oliva",
      claro: "Claro",
      pulso: "Pulso",
      patio: "Patio",
      rumbo: "Rumbo",
      sello: "Sello",
      orbita: "Órbita",
      ascua: "Ascua",
      pase: "Pase"
    };
    return nombres[id] || "Órbita";
  }

  function activarBotonOriginal(clon, original) {
    clon.addEventListener("click", function () { original.click(); });
    clon.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); original.click(); }
    });
  }

  function botonesNavegacion() {
    if (!marco) return [];
    return Array.prototype.slice.call(marco.querySelectorAll("[data-la-orbita-nav-item]"));
  }

  function marcarBarraInferior(bottom) {
    if (!bottom) return;
    Array.prototype.forEach.call(bottom.querySelectorAll(":scope > button, :scope > a"), function (button) {
      button.setAttribute("data-la-orbita-nav-item", "");
      button.classList.add("la-orbita-bottom-item");
      /* AP-1A (AP-10): qué pestaña está encendida lo dice la pantalla (aria-current según la pantalla abierta, también «Más»).
         El marco ya no lo toca: al pulsar dejaba encendida la anterior y se peleaba con la pantalla. */
    });
  }

  function sincronizarBarraInferior(bottom, ruta) {
    /* AP-1A (AP-10): antes adivinaba la pestaña por el texto y la ruta, y si no la reconocía dejaba encendida la anterior.
       La pantalla ya marca la suya (y «Más» cuando la pantalla no está en la barra); aquí no hay nada que hacer. */
    return { bottom: bottom, ruta: ruta };
  }


  function contextoActual() {
    var selector = selectorsContexto()[0];
    if (selector && selector.options && selector.selectedIndex >= 0) {
      var seleccionado = textoVisible(selector.options[selector.selectedIndex]);
      if (seleccionado) return seleccionado;
    }
    var sidebar = marco && marco.querySelector(".la-orbita-sidebar");
    if (!sidebar) return ultimoContexto || "Selecciona empresa y local";
    var candidato = Array.prototype.slice.call(sidebar.querySelectorAll("div,span"))
      .map(textoVisible)
      .find(function (texto) { return /^Local\s+/i.test(texto) && texto.length < 180; });
    return candidato || ultimoContexto || "Selecciona empresa y local";
  }

  function selectorsContexto() {
    var superficie = root || document;
    var fuenteMarcada = superficie.querySelector("[data-la-orbita-context-source] select");
    if (fuenteMarcada) return [fuenteMarcada];
    return Array.prototype.slice.call(superficie.querySelectorAll("select")).filter(function (select) {
      var options = Array.prototype.slice.call(select.options || []).map(function (option) { return textoVisible(option); });
      var texto = options.join(" ").toLowerCase();
      /* El resto de formularios también usa <select>. Solo el selector de
         contexto tiene una opción «Todos los locales» y opciones de locales. */
      return options.some(function (label) { return /todos los locales/i.test(label); }) &&
        texto.length > 0;
    });
  }

  function cerrarContexto() {
    var menu = document.getElementById("la-orbita-context-menu");
    if (menu) menu.remove();
    if (contextoBoton) contextoBoton.setAttribute("aria-expanded", "false");
  }

  function abrirPanelParaContexto() {
    var destino = botonesNavegacion().find(function (button) {
      return /panel general|inicio|dashboard/i.test(textoVisible(button));
    });
    if (!destino) return false;
    destino.click();
    window.setTimeout(function () {
      if (contextoBoton && !document.getElementById("la-orbita-context-menu")) abrirContexto();
    }, 350);
    return true;
  }

  function abrirContexto() {
    var selects = selectorsContexto();
    var menu = document.getElementById("la-orbita-context-menu");
    if (menu) { cerrarContexto(); return; }
    menu = h("div", { id: "la-orbita-context-menu", class: "la-orbita-context-menu", role: "menu" });
    if (!selects.length) {
      menu.appendChild(h("p", { class: "la-orbita-context-empty", texto: "Esta pantalla no expone el selector operativo. Ábrelo desde el Panel general sin perder tu sesión." }));
      var irAlPanel = h("button", { type: "button", role: "menuitem", texto: "Abrir Panel general" });
      irAlPanel.addEventListener("click", function () { cerrarContexto(); abrirPanelParaContexto(); });
      menu.appendChild(irAlPanel);
    } else {
      var select = selects[0];
      Array.prototype.slice.call(select.options).forEach(function (option) {
        var button = h("button", { type: "button", role: "menuitemradio", "aria-checked": String(option.value === select.value), texto: option.textContent });
        button.addEventListener("click", function () {
          var setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
          setter.call(select, option.value);
          select.dispatchEvent(new Event("change", { bubbles: true }));
          cerrarContexto();
          actualizarCabecera();
        });
        menu.appendChild(button);
      });
    }
    cabecera.appendChild(menu);
    if (contextoBoton) contextoBoton.setAttribute("aria-expanded", "true");
  }

  var PALABRAS_APARIENCIA = "apariencia colores logo imagen tema diseño marca estilo";
  /* «diseno» y «diseño» encuentran lo mismo. */
  function sinTildes(texto) {
    return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
  }

  function abrirBusqueda() {
    if (dialogo && dialogo.isConnected) { dialogo.querySelector("input")?.focus(); return; }
    dialogo = h("dialog", { class: "la-orbita-search-dialog", "aria-labelledby": "la-orbita-search-title" });
    var cerrar = h("button", { type: "button", class: "la-orbita-dialog-close", "aria-label": "Cerrar buscador", texto: "×" });
    cerrar.addEventListener("click", function () { dialogo.close(); });
    var input = h("input", { type: "search", class: "la-orbita-search-input", placeholder: "Busca una pantalla, módulo o tarea", autocomplete: "off", "aria-label": "Buscar en la suite" });
    var lista = h("div", { class: "la-orbita-search-list", role: "listbox" });
    var vistos = new Set();
    var puenteEspacios = window.__laNavegacionEspacios;
    var items = puenteEspacios && typeof puenteEspacios.listar === "function" ? puenteEspacios.listar().map(function (item) {
      return { id: item.id, label: item.label + " · " + item.modulo, palabras: item.palabras || "", navegar: function () { return puenteEspacios.navegar(item.id); } };
    }).filter(function (item) {
      if (!item.label || vistos.has(item.label)) return false;
      vistos.add(item.label);
      return true;
    }) : botonesNavegacion().map(function (button) {
      return { label: textoVisible(button), button: button };
    }).filter(function (item) {
      if (!item.label || vistos.has(item.label)) return false;
      vistos.add(item.label);
      return true;
    });
    /* APAR-3 (A08): la ventana de apariencia no es una pantalla del menú en
       todos los diseños, así que el buscador la añade siempre, con las
       palabras con las que la gente la busca. */
    if (typeof window.LAApariencia?.abrirEditor === "function" && puedeCambiarAparienciaAP4B() && !items.some(function (item) { return item.id === "apariencia_empresa"; })) {
      items.push({ id: "apariencia_empresa", label: "Apariencia de la empresa · Organización", palabras: PALABRAS_APARIENCIA, navegar: function () { window.LAApariencia.abrirEditor(); return true; } });
    }
    function render() {
      var consulta = sinTildes(input.value.trim());
      lista.replaceChildren();
      var encontrados = items.filter(function (item) { return !consulta || sinTildes(item.label + " " + (item.palabras || "")).includes(consulta); });
      encontrados.slice(0, 24).forEach(function (item) {
        var option = h("button", { type: "button", role: "option", class: "la-orbita-search-option", texto: item.label });
        option.addEventListener("click", function () { var aceptada = item.navegar ? item.navegar() : (item.button.click(), true); if (aceptada !== false) dialogo.close(); });
        lista.appendChild(option);
      });
      if (!encontrados.length) lista.appendChild(h("p", { class: "la-orbita-context-empty", texto: "No hay pantallas que coincidan." }));
    }
    input.addEventListener("input", render);
    var cab = h("div", { class: "la-orbita-dialog-head" }, [h("h2", { id: "la-orbita-search-title", texto: "Buscar en L&A Suite" }), cerrar]);
    dialogo.append(cab, input, lista);
    dialogo.addEventListener("close", function () { dialogo.remove(); dialogo = null; });
    document.body.appendChild(dialogo);
    render();
    dialogo.showModal();
    input.focus();
  }

  function marcarNavegacion(sidebar) {
    if (!sidebar) return;
    var grupos = sidebar.querySelectorAll(":scope > div:not(:first-child) button");
    Array.prototype.forEach.call(grupos, function (button) {
      if (button.closest(".la-orbita-shell-tools")) return;
      button.setAttribute("data-la-orbita-nav-item", "");
      Array.prototype.forEach.call(button.querySelectorAll("span"), function (span) { span.classList.add("la-shell-label"); });
      if (!button.dataset.laOrbitaRouteBound) {
        button.dataset.laOrbitaRouteBound = "1";
        button.addEventListener("click", function () {
          Array.prototype.forEach.call(sidebar.querySelectorAll("[data-la-orbita-nav-item]"), function (item) {
            item.removeAttribute("aria-current");
          });
          button.setAttribute("aria-current", "page");
          sincronizarSidebarCompacto(sidebar, button);
          marcarSuperficie(marco && marco.querySelector(":scope > main"), sidebar);
          sincronizarBarraInferior(marco && marco.querySelector(":scope > [data-la-barra-inferior]"), marco && marco.getAttribute("data-la-orbita-route"));
        });
      }
    });
  }

  /* La maqueta no solo nombra las áreas: las agrupa en dos momentos de
     trabajo. Añadimos esas etiquetas al lateral existente sin mover sus
     botones ni crear una segunda navegación. */
  function marcarZonasSidebar(sidebar) {
    if (!sidebar || sidebar.querySelector("[data-la-orbita-zone-label]")) return;
    var secciones = Array.prototype.filter.call(sidebar.children, function (nodo) {
      return nodo && nodo.nodeType === 1 && !nodo.classList.contains("la-orbita-zone-label");
    });
    var tituloDe = function (seccion) {
      var titulo = seccion.querySelector(":scope > .la-orbita-sidebar-title, :scope > div");
      return textoVisible(titulo);
    };
    var insertar = function (antesDe, clave, texto) {
      if (!antesDe) return;
      var etiqueta = h("div", { class: "la-orbita-zone-label", "data-la-orbita-zone-label": clave, texto: texto });
      sidebar.insertBefore(etiqueta, antesDe);
    };
    // 23/11/2026: la maqueta pone "Equipo" y "Calidad" en la zona de gestión
    // (junto a Informes, Organización y Sistema), no en la de operación. El
    // orden real de las secciones para Órbita es Servicio, Caja y fiscalidad,
    // Compras, Inventario, Equipo, Calidad, Informes, Organización, Sistema
    // (agruparNavegacionRediseno), así que la expresión que buscaba el inicio
    // de "Administración" solo en "informes|organización|sistema" encontraba
    // primero "Informes" y dejaba Equipo y Calidad colgando de "Operación".
    //
    // 25/11/2026, tres correcciones comprobadas contra la maqueta
    // (orbitaNav en LA-Suite-rediseno/dist/orbita.js):
    // - La expresión anterior no estaba anclada y «fiscalidad» contiene
    //   «calidad»: la segunda zona empezaba en «Caja y fiscalidad». Ahora se
    //   compara el título entero.
    // - La maqueta llama a la segunda zona «Gestión», no «Administración».
    // - Inicio pertenece a «Operación»: la etiqueta va encima de Inicio (la
    //   sección sin título cuyo primer botón es el Panel general) y, si el
    //   rol no tiene Inicio, encima de Servicio como antes.
    var esInicio = function (seccion) {
      return !tituloDe(seccion) && /^(panel general|inicio)\b/i.test(textoVisible(seccion.querySelector(":scope > button")));
    };
    var operacion = secciones.find(esInicio) ||
      secciones.find(function (seccion) { return /^servicio$/i.test(tituloDe(seccion)); });
    var gestion = secciones.find(function (seccion) { return /^(equipo|calidad|informes|organizaci[oó]n|sistema)$/i.test(tituloDe(seccion)); });
    insertar(operacion, "operacion", "Operación");
    insertar(gestion, "gestion", "Gestión");
  }

  /* La maqueta de Órbita muestra una navegación de primer nivel corta y
     legible. El producto histórico, en cambio, expone todas sus pantallas
     hijas en el lateral. No sustituimos esos botones ni sus handlers: los
     agrupamos visualmente y el detalle de cada área se abre desde la fila
     de pestañas sobre el contenido (PestanasAreaOrbita, fuente.js), de
     modo que ninguna ruta ni permiso desaparece. */
  /* 25/11/2026: el área marcada sale solo del botón que el programa pinta
     como activo (fondo rgba 0.12, el mismo «tab === id» de React). Antes
     también contaba el aria-current que esta misma función había puesto en
     la pasada anterior, así que el área previa nunca se desmarcaba (dos
     áreas marcadas a la vez) y rutaActiva podía leer la ruta equivocada.
     Justo al pulsar, React aún no ha repintado: ese instante se resuelve con
     el botón pulsado; el observador vuelve a sincronizar tras el repintado. */
  function sincronizarSidebarCompacto(sidebar, botonPulsado) {
    if (!sidebar || !sidebar.classList.contains("la-orbita-sidebar-compacta")) return;
    var secciones = Array.prototype.filter.call(sidebar.children, function (nodo) {
      return nodo && nodo.nodeType === 1 &&
        !nodo.hasAttribute("data-la-orbita-zone-label");
    });
    Array.prototype.forEach.call(secciones, function (seccion) {
      var botones = Array.prototype.slice.call(seccion.querySelectorAll(":scope > button"));
      if (!botones.length) return;
      var resumen = seccion.querySelector(":scope > [data-la-orbita-sidebar-summary]");
      if (!resumen) return;
      var hayActivo = botonPulsado ? botones.indexOf(botonPulsado) >= 0 : botones.some(function (button) {
        return /rgba\(255, 255, 255, 0\.12\)/i.test(String(button.getAttribute("style") || ""));
      });
      if (hayActivo) resumen.setAttribute("aria-current", "page");
      else resumen.removeAttribute("aria-current");
    });
  }

  function compactarSidebar(sidebar) {
    if (!sidebar) return;
    sidebar.dataset.laOrbitaCompacto = "1";
    sidebar.classList.add("la-orbita-sidebar-compacta");

    var tituloDe = function (seccion) {
      var titulo = seccion.querySelector(":scope > div:first-child");
      return textoVisible(titulo);
    };
    var secciones = Array.prototype.filter.call(sidebar.children, function (nodo) {
      return nodo && nodo.nodeType === 1 &&
        !nodo.hasAttribute("data-la-orbita-zone-label");
    });
    var grupos = [
      { match: /^servicio$/i, label: "Servicio", destino: /tpv/i },
      { match: /caja y fiscalidad/i, label: "Caja y fiscalidad", destino: /arqueo/i },
      /* Destino de cada área = el de la maqueta (LA.menu); si el rol no
         puede abrirlo, el primer botón del área, que ya sigue el orden de
         las pestañas (AREAS_ORBITA en fuente.js). Pedidos puede llevar
         el contador de pendientes pegado al texto («Pedidos2»). */
      { match: /^compras$/i, label: "Compras", destino: /^pedidos(\d|\s|$)/i },
      { match: /^inventario$/i, label: "Inventario", destino: /resumen de almac[eé]n/i },
      { match: /^equipo$/i, label: "Equipo", destino: /^personal$/i },
      { match: /^calidad$/i, label: "Calidad", destino: /control sanitario/i },
      { match: /^informes$/i, label: "Informes", destino: /^resultados$/i },
      { match: /^organizaci[oó]n$/i, label: "Organización", destino: /^configuraci[oó]n$/i },
      { match: /^sistema$/i, label: "Sistema", destino: /^auditor[ií]a$/i }
    ];

    var utility = secciones.find(function (seccion) {
      return /panel general/i.test(textoVisible(seccion.querySelector(":scope > button:first-of-type")));
    });
    if (utility) {
      utility.classList.add("la-orbita-sidebar-section", "la-orbita-sidebar-utility");
      Array.prototype.forEach.call(utility.querySelectorAll(":scope > button"), function (button, index) {
        button.classList.toggle("la-orbita-sidebar-detail", index > 0);
      });
      var resumenInicio = utility.querySelector(":scope > button:first-of-type");
      if (resumenInicio) {
        resumenInicio.classList.add("la-orbita-sidebar-summary");
        resumenInicio.setAttribute("data-la-orbita-sidebar-summary", "");
        resumenInicio.dataset.laOrbitaSummaryLabel = "Inicio";
        resumenInicio.dataset.laOrbitaOriginalLabel = resumenInicio.dataset.laOrbitaOriginalLabel || textoVisible(resumenInicio);
        var inicioTexto = resumenInicio.querySelector(".la-shell-label") || resumenInicio.querySelector("span:last-of-type");
        if (inicioTexto) inicioTexto.textContent = "Inicio";
        resumenInicio.setAttribute("title", "Inicio");
      }
    }

    grupos.forEach(function (grupo) {
      var seccion = secciones.find(function (candidato) { return grupo.match.test(tituloDe(candidato)); });
      if (!seccion) return;
      seccion.classList.add("la-orbita-sidebar-section");
      var titulo = seccion.querySelector(":scope > div:first-child");
      if (titulo) {
        titulo.classList.add("la-orbita-sidebar-title");
        titulo.setAttribute("data-la-orbita-sidebar-title", grupo.label);
      }
      var botones = Array.prototype.slice.call(seccion.querySelectorAll(":scope > button"));
      /* El botón resumen ya se renombró con el área en una pasada anterior:
         se compara con su texto original para no perder el destino. */
      var resumen = botones.find(function (button) { return grupo.destino.test(button.dataset.laOrbitaOriginalLabel || textoVisible(button)); }) || botones[0];
      botones.forEach(function (button) {
        button.classList.add("la-orbita-sidebar-detail");
        button.removeAttribute("data-la-orbita-sidebar-summary");
      });
      if (!resumen) return;
      resumen.classList.remove("la-orbita-sidebar-detail");
      resumen.classList.add("la-orbita-sidebar-summary");
      resumen.setAttribute("data-la-orbita-sidebar-summary", "");
      resumen.dataset.laOrbitaSummaryLabel = grupo.label;
      resumen.dataset.laOrbitaOriginalLabel = resumen.dataset.laOrbitaOriginalLabel || textoVisible(resumen);
      var texto = resumen.querySelector(".la-shell-label") || resumen.querySelector("span:last-of-type");
      if (texto) texto.textContent = grupo.label;
      resumen.setAttribute("title", grupo.label);
    });

    /* 25/11/2026: sin «Más módulos». Las pantallas de cada área se abren
       desde la fila de pestañas que el programa pinta sobre el contenido
       (PestanasAreaOrbita, fuente.js), igual que en la maqueta. */
    sincronizarSidebarCompacto(sidebar);
  }

  function crearSidebarParaClaro(legacy) {
    if (!legacy || marco.querySelector(".la-orbita-sidebar")) return marco.querySelector(".la-orbita-sidebar");
    var sidebar = h("aside", { class: "la-orbita-sidebar", "aria-label": "Navegación principal", "data-la-orbita-sidebar-claro": "" });
    var marca = legacy.querySelector(".la-claro-marca");
    if (marca) sidebar.appendChild(marca.cloneNode(true));
    var areas = legacy.querySelectorAll(".la-claro-area");
    Array.prototype.forEach.call(areas, function (area) {
      var titulo = area.querySelector(":scope > button");
      var section = h("section", { class: "la-orbita-sidebar-group" });
      if (titulo) section.appendChild(h("div", { class: "la-orbita-sidebar-title la-shell-label", texto: textoVisible(titulo) }));
      Array.prototype.forEach.call(area.querySelectorAll(".la-claro-destinos > button"), function (original) {
        var clone = original.cloneNode(true);
        clone.removeAttribute("aria-current");
        clone.removeAttribute("style");
        clone.setAttribute("data-la-orbita-nav-item", "");
        clone.className = "la-orbita-sidebar-item";
        Array.prototype.forEach.call(clone.querySelectorAll("span"), function (span) { span.classList.add("la-shell-label"); });
        activarBotonOriginal(clone, original);
        section.appendChild(clone);
      });
      if (section.querySelector("[data-la-orbita-nav-item]")) sidebar.appendChild(section);
    });
    marco.appendChild(sidebar);
    return sidebar;
  }

  function sincronizarSidebarClaro(legacy, sidebar) {
    if (!legacy || !sidebar) return;
    var originales = Array.prototype.slice.call(legacy.querySelectorAll(".la-claro-destinos > button"));
    var porTexto = new Map(originales.map(function (button) { return [textoVisible(button), button]; }));
    Array.prototype.forEach.call(sidebar.querySelectorAll("[data-la-orbita-nav-item]"), function (clone) {
      var original = porTexto.get(textoVisible(clone));
      if (original) {
        if (original.getAttribute("aria-current") === "page") clone.setAttribute("aria-current", "page");
        else clone.removeAttribute("aria-current");
      }
    });
  }

  function quitarSidebarClaro() {
    var viejo = marco.querySelector(":scope > [data-la-orbita-sidebar-claro]");
    if (viejo && viejo.parentNode) viejo.parentNode.removeChild(viejo);
  }

  function prepararSidebar() {
    var legacy = marco.querySelector(":scope > .la-claro-cabecera");
    if (legacy) {
      legacy.classList.add("la-orbita-legacy-header");
      var sidebarClaro = crearSidebarParaClaro(legacy);
      sincronizarSidebarClaro(legacy, sidebarClaro);
      marcarZonasSidebar(sidebarClaro);
      return sidebarClaro;
    }
    /* APAR-3 (A29): el menú que el marco dibuja para Claro se quita al pasar a
       otro diseño; antes se quedaba y se veían dos menús hasta recargar. */
    quitarSidebarClaro();
    var sidebar = marco.querySelector(":scope > aside");
    if (sidebar) {
      sidebar.classList.add("la-orbita-sidebar");
      marcarNavegacion(sidebar);
      marcarZonasSidebar(sidebar);
      compactarSidebar(sidebar);
    }
    return sidebar;
  }

  function marcarHerramientasLegadas(sidebar) {
    if (!sidebar) return;
    var primerBloque = sidebar.firstElementChild;
    if (!primerBloque) return;
    Array.prototype.forEach.call(primerBloque.querySelectorAll("button"), function (button) {
      var texto = textoVisible(button);
      if (/seguridad|perfil|modo empleado|cerrar sesión|cerrar sesion|claro|oscuro|tema/i.test(texto)) {
        button.classList.add("la-orbita-legacy-tool");
      }
    });
  }

  function slugRuta(texto) {
    return textoVisible({ textContent: texto })
      .toLocaleLowerCase("es")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pantalla";
  }

  /*
   * Los módulos históricos no comparten nombres de clase: unos usan Tailwind,
   * otros clases propias y otros solo roles ARIA. Esta marca es deliberadamente
   * semántica y aditiva. No reemplaza nodos ni escucha sus eventos; únicamente
   * permite que la hoja Órbita aplique la misma escala a todos los módulos,
   * también cuando React vuelve a pintar una pantalla.
   */
  function marcarComponentesOrbita(main) {
    if (!main) return;
    Array.prototype.forEach.call(main.querySelectorAll(
      'button, input, select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="option"]'
    ), function (control) {
      control.classList.add("la-orbita-control");
      /* `:has(> svg:only-child)` también coincide con un botón que tiene un
         SVG y texto, porque los nodos de texto no cuentan como hermanos para
         `:only-child`. Marca de forma explícita solo los controles cuyo texto
         visible está vacío para que la regla de 44×44 no comprima acciones
         como «Nuevo cliente» o «Abrir TPV». */
      if (!textoVisible(control) && control.querySelector(":scope > svg")) {
        control.classList.add("la-orbita-icon-only");
      } else {
        control.classList.remove("la-orbita-icon-only");
      }
      if (control.getAttribute("aria-disabled") === "true" || control.disabled) control.classList.add("la-orbita-control-disabled");
    });
    Array.prototype.forEach.call(main.querySelectorAll('input, select, textarea'), function (field) {
      field.classList.add("la-orbita-field");
    });
    Array.prototype.forEach.call(main.querySelectorAll('[role="tab"]'), function (tab) {
      tab.classList.add("la-orbita-tab");
    });
    Array.prototype.forEach.call(main.querySelectorAll('table'), function (table) {
      table.classList.add("la-orbita-table");
    });
    Array.prototype.forEach.call(main.querySelectorAll('[role="alert"], [role="status"]'), function (state) {
      state.classList.add("la-orbita-state");
    });
    Array.prototype.forEach.call(main.querySelectorAll('[role="dialog"], dialog'), function (dialog) {
      dialog.classList.add("la-orbita-dialog");
    });
    Array.prototype.forEach.call(main.querySelectorAll('.la-ui-card, [data-la-card]'), function (card) {
      card.classList.add("la-orbita-card");
    });
  }

  function rutaActiva(sidebar, main) {
    var activa = sidebar && sidebar.querySelector('[aria-current="page"]');
    var labelNavegacion = textoVisible(activa);
    /* El destino elegido por la navegación manda sobre cualquier subpanel
       incrustado (por ejemplo, Pase dentro de Inicio). */
    if (/panel general|resumen general|inicio|dashboard/i.test(labelNavegacion)) return "inicio";
    if (main && main.querySelector(".tpv-layout")) return "tpv";
    var encabezadoInicial = textoVisible(main && main.querySelector("h1:not(#la-titulo-pantalla), h2"));
    var textoRutaInicial = (labelNavegacion + " | " + encabezadoInicial)
      .toLocaleLowerCase("es")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    /* Traspasos conserva una raíz operativa histórica de Caja, pero pertenece
       al bloque de Inventario. Resolverlo antes de mirar esa clase evita que
       la capa visual de Caja gane por accidente. */
    if (/resumen de almacen|traspasos|reconciliacion|inventario ciego|saldo de almacen|mapa de almacen|etiquetas y catalogo/.test(textoRutaInicial)) return "inventario";
    /* Inicio puede incrustar el panel Pase para dar contexto operativo. La
       raíz del dashboard tiene prioridad: la cola embebida no debe cambiar la
       identidad del módulo ni la navegación activa. */
    if (main && main.querySelector(".la-panel-diseno")) return "inicio";
    if (main && main.querySelector("#la-pase, .la-pase")) return "pase";
    if (main && main.querySelector(".la-operacion-cocina")) return "cocina";
    if (main && main.querySelector(".la-operacion-caja")) return "caja";
    /* Algunas pantallas históricas navegan mediante un handler propio y no
       actualizan aria-current. Su h1/h2 es la fuente visible y estable para
       conservar el anclaje Órbita sin sustituir el componente ni su ruta. */
    var labelEncabezado = textoVisible(main && main.querySelector("h1:not(#la-titulo-pantalla), h2"));
    var label = [labelNavegacion, labelEncabezado].filter(Boolean).join(" | ");
    var conocidas = [
      ["resumen general|panel general|inicio|dashboard", "inicio"],
      ["panel de direccion|direccion", "direccion"],
      ["tpv|venta rapida|venta rápida", "tpv"],
      ["pase", "pase"],
      ["cocina", "cocina"],
      ["caja|arqueo", "caja"],
      ["clientes", "clientes"],
      ["compras|proveedores|pedidos|recepcion|albaranes|facturas", "compras"],
      ["resumen de almac[eé]n|inventario|productos|historial de producto|mermas|caducidad|ajustes|reconciliaci[oó]n|inventario ciego|saldo de almac[eé]n|mapa de almac[eé]n|traspasos|etiquetas y cat[aá]logo", "inventario"],
      ["encargos|devoluciones|descuentos|cortesias|cupones", "tpv"],
      ["\\bpersonal\\b|\\bempleados\\b|\\bcargos\\b|\\bpermisos\\b|\\bturnos\\b|\\bfichajes\\b|registro horario|cuadrante de turnos|coste de personal", "personal"],
      ["configuracion|empresa|locales|terminales|equipos|fiscal", "configuracion"],
      ["plataforma|administracion", "plataforma"],
      ["acceso|login", "acceso"],
      ["auditoria", "auditoria"],
      ["informes|resultados", "informes"]
    ];
    // Las etiquetas visibles pueden llevar tildes (Configuración, Dirección,
    // Administración). Clasificar sobre una copia sin diacríticos evita que
    // una pantalla acabe con un slug duplicado como
    // «configuracion-configuracion» y quede fuera del CSS scoped de Órbita.
    var labelParaCoincidencia = label
      .toLocaleLowerCase("es")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    var coincidencia = conocidas.find(function (entrada) { return new RegExp(entrada[0], "i").test(labelParaCoincidencia); });
    return coincidencia ? coincidencia[1] : (label ? slugRuta(label) : "pantalla");
  }

  /* AP-1B (AP-15): una zona que se desplaza y no tiene nada enfocable (Panel de dirección,
     Estacionalidad, tablas anchas en el móvil) no se podía leer con el teclado. Se le da
     tabindex 0 para que reciba el foco y se desplace con las flechas. Solo mientras haga falta:
     si deja de desplazarse o ya tiene controles, se le quita lo que se le puso. */
  var ENFOCABLE_AP1B = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  function marcarZonasDesplazables(main) {
    if (!main || typeof window.getComputedStyle !== "function") return;
    var zonas = [main].concat(Array.prototype.slice.call(main.querySelectorAll('table, .overflow-x-auto, .overflow-auto, .overflow-y-auto, [data-la-plantilla="tabla"]')));
    zonas.forEach(function (zona) {
      var propia = zona.getAttribute("data-la-desplazable") === "ap1b";
      var estilo = window.getComputedStyle(zona);
      var desplaza = (/(auto|scroll)/.test(estilo.overflowY) && zona.scrollHeight > zona.clientHeight + 1) ||
        (/(auto|scroll)/.test(estilo.overflowX) && zona.scrollWidth > zona.clientWidth + 1);
      var conControles = !!zona.querySelector(ENFOCABLE_AP1B);
      if (desplaza && !conControles) {
        if (propia || zona.hasAttribute("tabindex")) return;
        zona.setAttribute("tabindex", "0");
        zona.setAttribute("data-la-desplazable", "ap1b");
        if (zona.tagName !== "MAIN" && zona.tagName !== "TABLE" && !zona.getAttribute("role")) {
          zona.setAttribute("role", "region");
          zona.setAttribute("aria-label", "Contenido desplazable");
          zona.setAttribute("data-la-desplazable-rol", "ap1b");
        }
      } else if (propia) {
        zona.removeAttribute("tabindex");
        zona.removeAttribute("data-la-desplazable");
        if (zona.getAttribute("data-la-desplazable-rol") === "ap1b") {
          zona.removeAttribute("role");
          zona.removeAttribute("aria-label");
          zona.removeAttribute("data-la-desplazable-rol");
        }
      }
    });
  }

  /* la-tablas-fichas.js y el cambio de ancho tocan las tablas después de esta pasada sin añadir
     nodos (el observador no lo ve). Se vuelve a mirar 400 ms después de la última vez. */
  var temporizadorZonas = null;
  function programarZonasDesplazables() {
    if (temporizadorZonas) window.clearTimeout(temporizadorZonas);
    temporizadorZonas = window.setTimeout(function () {
      temporizadorZonas = null;
      if (marco) marcarZonasDesplazables(marco.querySelector(":scope > main"));
    }, 400);
  }

  function marcarSuperficie(main, sidebar) {
    if (!marco) return;
    var ruta = rutaActiva(sidebar, main);
    marco.setAttribute("data-la-orbita-route", ruta);
    if (main) {
      main.setAttribute("data-la-orbita-route", ruta);
      var superficie = ruta === "inicio" ? "inicio" :
        ruta === "inventario" ? "inventario" :
        ruta === "personal" ? "personal" :
        main.querySelector(".tpv-layout") ? "tpv" :
        main.querySelector(".la-panel-diseno") ? "inicio" :
        main.querySelector("#la-pase, .la-pase") ? "pase" :
        main.querySelector(".la-operacion-cocina") ? "cocina" :
        main.querySelector(".la-operacion-caja") ? "caja" : ruta;
      main.setAttribute("data-la-orbita-surface", superficie);
      marco.setAttribute("data-la-orbita-module", superficie);
      main.setAttribute("data-la-orbita-module", superficie);
      marcarComponentesOrbita(main);
      marcarZonasDesplazables(main);
      programarZonasDesplazables();
      /* Los módulos históricos comparten SectionTitle, pero su composición
         queda anidada en raíces distintas. Marcar el primer h2 visible da a
         Órbita un ancla estable para la misma jerarquía en Clientes,
         Inventario, Compras y Organización, sin reemplazar el componente ni
         sus acciones. */
      Array.prototype.forEach.call(main.querySelectorAll(".la-orbita-page-title"), function (tituloViejo) {
        tituloViejo.classList.remove("la-orbita-page-title");
      });
      var titulo = main.querySelector("h2");
      if (titulo && !titulo.closest('[data-la-panel="orbita"]') && !titulo.closest(".la-operacion-cocina, .la-operacion-caja, #la-pase, .la-pase, .tpv-layout")) {
        titulo.classList.add("la-orbita-page-title");
        if (titulo.parentElement) titulo.parentElement.classList.add("la-orbita-page-title-wrap");
      }
    }
  }

  function alternarSidebar(sidebar, toggle) {
    var cerrado = !sidebar.classList.contains("la-orbita-colapsada");
    sidebar.classList.toggle("la-orbita-colapsada", cerrado);
    marco.classList.toggle("la-orbita-sidebar-cerrada", cerrado);
    toggle.setAttribute("aria-expanded", String(!cerrado));
    toggle.textContent = cerrado ? "»" : "«";
    try { localStorage.setItem("la-orbita:sidebar", cerrado ? "cerrado" : "abierto"); } catch (_) {}
  }

  function prepararToggle(sidebar) {
    if (!sidebar || sidebar.querySelector("[data-la-orbita-sidebar-toggle]")) return;
    var toggle = h("button", { type: "button", class: "la-orbita-sidebar-toggle", "data-la-orbita-sidebar-toggle": "", "aria-label": "Contraer navegación", "aria-expanded": "true", texto: "«" });
    toggle.addEventListener("click", function () { alternarSidebar(sidebar, toggle); });
    var marca = sidebar.firstElementChild;
    if (marca) marca.appendChild(toggle); else sidebar.prepend(toggle);
    try {
      if (localStorage.getItem("la-orbita:sidebar") === "cerrado") alternarSidebar(sidebar, toggle);
    } catch (_) {}
  }

  function actualizarCabecera() {
    if (!cabecera) return;
    var contexto = contextoActual();
    ultimoContexto = contexto;
    var texto = cabecera.querySelector("[data-la-orbita-context-label]");
    var partesContexto = String(contexto || "Selecciona empresa y local").split(/\s*[·|/]\s*/).map(function (parte) { return parte.trim(); }).filter(Boolean);
    var selectorLocal = selectorsContexto()[0];
    var localSeleccionado = selectorLocal && selectorLocal.options && selectorLocal.selectedIndex >= 0 ? textoVisible(selectorLocal.options[selectorLocal.selectedIndex]) : "";
    var localContexto = localSeleccionado || partesContexto.find(function (parte) { return /^local\b|^sala\b|^terraza\b/i.test(parte); }) || partesContexto[0] || "Local";
    var empresaContexto = partesContexto.filter(function (parte) { return parte !== localContexto; }).join(" · ") || "Empresa";
    var contextoEmpresa = texto && texto.querySelector("[data-la-orbita-context-empresa]");
    var contextoLocal = texto && texto.querySelector("[data-la-orbita-context-local]");
    if (contextoEmpresa && contextoLocal) {
      textoSiCambia(contextoEmpresa, empresaContexto);
      textoSiCambia(contextoLocal, localContexto);
    } else {
      textoSiCambia(texto, contexto);
    }
    var qa = cabecera.querySelector("[data-la-orbita-qa]");
    if (qa) {
      var esQa = window.__modoPruebasQA === true || /deploy-preview-/i.test(location.hostname);
      /* APAR-2 (A32): en el programa normal no se muestra nada; «Producción» no
         decía nada al propietario y en hostelería se confundía con la cocina. */
      textoSiCambia(qa, "QA");
      qa.hidden = !esQa;
      qa.dataset.qa = esQa ? "qa" : "produccion";
    }
    var avisos = cabecera.querySelector("[data-la-orbita-alertas]");
    if (avisos) {
      var cantidad = marco.querySelectorAll(".la-orbita-alert").length;
      var etiquetaAvisos = cantidad ? "Avisos " + cantidad : "Avisos";
      textoSiCambia(avisos.querySelector(".la-orbita-alerts-label"), etiquetaAvisos);
      avisos.setAttribute("aria-label", etiquetaAvisos);
    }
    var apariencia = cabecera.querySelector("[data-la-orbita-appearance]");
    if (apariencia) apariencia.setAttribute("title", "Cambiar apariencia · " + nombreDisenoActivo());
  }

  function crearCabecera(sidebar) {
    if (marco.querySelector("[data-la-orbita-header]")) return marco.querySelector("[data-la-orbita-header]");
    cabecera = h("header", { class: "la-orbita-header", "data-la-orbita-header": "", role: "banner" });
    var contexto = h("button", { type: "button", class: "la-orbita-context", "aria-haspopup": "menu" });
    contexto.append(
      h("span", { class: "la-orbita-context-company", "data-la-orbita-context-empresa": "", texto: "Empresa" }),
      h("span", { class: "la-orbita-context-local", "data-la-orbita-context-local": "", texto: "Local" })
    );
    contexto.setAttribute("data-la-orbita-context-label", "");
    contexto.setAttribute("aria-expanded", "false");
    contextoBoton = contexto;
    contexto.addEventListener("click", abrirContexto);
    var marca = h("span", { class: "la-orbita-brand" });
    pintarMarcaNegocio(marca);
    var izquierda = h("div", { class: "la-orbita-header-context" }, [contexto]);
    var qa = h("span", { class: "la-orbita-qa", "data-la-orbita-qa": "", texto: "QA" });
    izquierda.appendChild(qa);
    var derecha = h("div", { class: "la-orbita-header-actions" });
    var buscar = h("button", { type: "button", class: "la-orbita-header-button la-orbita-header-search", "aria-label": "Buscar en la suite, Ctrl K", "aria-keyshortcuts": "Control+K" }, [
      iconoCabecera("M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0"),
      h("span", { class: "la-orbita-header-search-label", texto: "Buscar en la suite" }),
      document.createTextNode(" "),
      h("kbd", { class: "la-orbita-header-search-key", "aria-hidden": "true", texto: "Ctrl K" })
    ]);
    buscar.addEventListener("click", abrirBusqueda);
    var alertas = h("button", { type: "button", class: "la-orbita-header-button", "data-la-orbita-alertas": "", "aria-label": "Avisos" }, [
      iconoCabecera("M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4M12 2V1"),
      h("span", { class: "la-orbita-alerts-label", texto: "Avisos" })
    ]);
    alertas.addEventListener("click", function () {
      var aviso = marco.querySelector(".la-orbita-alert");
      if (aviso) aviso.scrollIntoView({ block: "nearest" });
    });
    var perfil = h("button", { type: "button", class: "la-orbita-header-button la-orbita-profile", "aria-label": "AV, perfil", "aria-haspopup": "menu", "aria-expanded": "false", texto: "AV" });
    perfil.addEventListener("click", function () {
      if (perfilMenu && perfilMenu.isConnected) {
        perfilMenu.remove();
        perfilMenu = null;
        perfil.setAttribute("aria-expanded", "false");
        return;
      }
      perfilMenu = h("div", { class: "la-orbita-profile-menu", role: "menu" });
      /* AP-2A (AP-22): en el móvil la cabecera es una sola línea de 56 px y no caben la campana ni Apariencia.
         Pasan aquí, al principio del menú. En tableta y ordenador siguen en la cabecera y este menú no cambia.
         Contrato: tests/rediseno/ap2a-tpv-movil-contract.mjs */
      var cerrarPerfil = function () {
        if (perfilMenu) perfilMenu.remove();
        perfilMenu = null;
        perfil.setAttribute("aria-expanded", "false");
      };
      var esMovil = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 767px)").matches;
      if (esMovil) {
        var cantidadAvisos = marco.querySelectorAll(".la-orbita-alert").length;
        if (cantidadAvisos) {
          var irAvisos = h("button", { type: "button", role: "menuitem", texto: "Avisos " + cantidadAvisos });
          irAvisos.addEventListener("click", function () {
            cerrarPerfil();
            var aviso = marco.querySelector(".la-orbita-alert");
            if (aviso && typeof aviso.scrollIntoView === "function") aviso.scrollIntoView({ block: "nearest" });
          });
          perfilMenu.appendChild(irAvisos);
        }
        if (puedeCambiarAparienciaAP4B()) {
          var irApariencia = h("button", { type: "button", role: "menuitem", texto: "Apariencia" });
          irApariencia.addEventListener("click", function () {
            cerrarPerfil();
            if (typeof window.LAApariencia?.abrirEditor === "function") window.LAApariencia.abrirEditor();
          });
          perfilMenu.appendChild(irApariencia);
        }
      }
      /* AP-4C (AP-79 y AP-80): cada persona elige cómo se ve SU equipo. */
      if (typeof window.LAApariencia?.abrirEquipo === "function") {
        var irEquipo = h("button", { type: "button", role: "menuitem", texto: "Este equipo" });
        irEquipo.addEventListener("click", function () {
          cerrarPerfil();
          window.LAApariencia.abrirEquipo();
        });
        perfilMenu.appendChild(irEquipo);
      }
      [
        { label: "Cuenta y seguridad", pattern: /seguridad|perfil/i },
        { label: "Cambiar tema", pattern: /claro|oscuro|tema/i },
        { label: "Modo empleado", pattern: /modo empleado/i },
        { label: "Cerrar sesión", pattern: /cerrar sesión|cerrar sesion|salir/i }
      ].forEach(function (item) {
        var original = Array.prototype.slice.call((sidebar || marco).querySelectorAll("button")).find(function (button) {
          return item.pattern.test(textoVisible(button)) && !button.closest(".la-orbita-header");
        });
        if (!original) return;
        var action = h("button", { type: "button", role: "menuitem", texto: item.label });
        action.addEventListener("click", function () {
          perfilMenu.remove();
          perfilMenu = null;
          perfil.setAttribute("aria-expanded", "false");
          /* El botón heredado de salida vive dentro del encabezado que el shell
             oculta. Su click abría un modal también oculto y dejaba al usuario
             atrapado en la sesión. La salida del perfil Órbita se ejecuta aquí
             directamente; el botón antiguo queda como respaldo si el cliente
             no está disponible (por ejemplo, durante una hidratación parcial). */
          if (item.label === "Cerrar sesión" && typeof window.getSupabaseClient === "function") {
            Promise.resolve(window.getSupabaseClient()).then(function (cliente) {
              if (!cliente || !cliente.auth || typeof cliente.auth.signOut !== "function") throw new Error("cliente de sesión no disponible");
              return cliente.auth.signOut({ scope: "local" });
            }).then(function () {
              window.location.reload();
            }).catch(function () {
              if (original && typeof original.click === "function") original.click();
            });
          } else if (original && typeof original.click === "function") {
            original.click();
          }
        });
        perfilMenu.appendChild(action);
      });
      if (!perfilMenu.children.length) perfilMenu.appendChild(h("p", { class: "la-orbita-context-empty", texto: "No hay acciones de perfil disponibles para este rol." }));
      cabecera.appendChild(perfilMenu);
      perfil.setAttribute("aria-expanded", "true");
    });
    var apariencia = h("button", { type: "button", class: "la-orbita-header-button la-orbita-appearance", "data-la-orbita-appearance": "", "aria-label": "Apariencia" }, [
      iconoCabecera("M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4c-1-1 0-3 2-3h2a3 3 0 0 0 3-3c0-5-4-8-9-8ZM7 10h.01M10 7h.01M15 7h.01M17 10h.01"),
      h("span", { texto: "Apariencia" })
    ]);
    apariencia.addEventListener("click", function () { if (typeof window.LAApariencia?.abrirEditor === "function") window.LAApariencia.abrirEditor(); });
    derecha.append(alertas, perfil);
    /* La franja «Demostración / Órbita / Índice» pertenecía a la maqueta de
       revisión y no tiene capacidad operativa en el producto real. El marco
       termina en la cabecera funcional: contexto, QA, búsqueda, avisos,
       perfil y Apariencia. */
    var superior = h("div", { class: "la-orbita-header-upper" }, [marca, buscar, derecha]);
    var inferior = h("div", { class: "la-orbita-header-lower" }, [izquierda, apariencia]);
    cabecera.append(superior, inferior);
    marco.appendChild(cabecera);
    actualizarCabecera();
    return cabecera;
  }

  /* Aviso rojo de guardado (24/12/2026): la pantalla le reservaba siempre 56 px aunque midiera más (dos líneas
     en tableta) y el contenido se desplazaba por debajo, tapando los botones de arriba. Se mide cada aviso, se
     apilan uno debajo de otro (--la-alerta-desde) y el CSS deja el contenido justo debajo (--la-alertas-alto).
     Contrato: tests/rediseno/aviso-guardado-sin-espacio-runtime.mjs */
  var observadorAvisos = null;
  function medirAvisos() {
    if (!marco) return;
    if (!observadorAvisos && typeof window.ResizeObserver === "function") {
      observadorAvisos = new window.ResizeObserver(function () { medirAvisos(); });
    }
    var total = 0;
    Array.prototype.forEach.call(marco.querySelectorAll(":scope > .la-orbita-alert"), function (aviso) {
      var caja = aviso.getBoundingClientRect ? aviso.getBoundingClientRect() : null;
      var alto = Math.ceil((caja && caja.height) || 0);
      var desde = total + "px";
      if (aviso.style.getPropertyValue("--la-alerta-desde") !== desde) aviso.style.setProperty("--la-alerta-desde", desde);
      if (observadorAvisos && !aviso.__laAvisoMedido) { aviso.__laAvisoMedido = true; observadorAvisos.observe(aviso); }
      total += alto;
    });
    var valor = total > 0 ? total + "px" : "";
    if (marco.style.getPropertyValue("--la-alertas-alto") !== valor) {
      if (valor) marco.style.setProperty("--la-alertas-alto", valor);
      else marco.style.removeProperty("--la-alertas-alto");
    }
  }

  /* AP-1B (AP-47): la cabecera (buscar, avisos, perfil) se ve arriba, pero estaba al final del
     código y el Tab la alcanzaba después de todo el contenido. Se coloca justo antes de main. Su
     sitio en la rejilla está fijado en el CSS (grid-row/grid-column), así que no se mueve en pantalla. */
  function colocarCabeceraAntesDelContenido(main) {
    if (!main || !cabecera || cabecera.parentNode !== marco) return;
    if (main.compareDocumentPosition(cabecera) & Node.DOCUMENT_POSITION_FOLLOWING) marco.insertBefore(cabecera, main);
  }

  function prepararMarco() {
    /* En modo local el producto no persiste `disenoNavegacion` y el wrapper
       React llega sin data-la-contenedor. Sigue siendo la misma superficie de
       suite (su clase estable es w-full/min-h-[700px]); asumir que el atributo
       existe dejaba el shell antiguo visible en el banco sin sincronización. */
    var encontrado = document.querySelector("#root > [data-la-contenedor]") ||
      document.querySelector('#root > div.w-full.min-h-\\[700px\\]');
    if (!encontrado) return;
    /* Sin cuenta ni sincronización no hay resolución de empresa que escriba
       data-la-diseno. Órbita es el valor inicial del producto; solo se fija
       cuando no existe otro diseño para no pisar una elección posterior. */
    if (!document.documentElement.getAttribute("data-la-diseno")) {
      document.documentElement.setAttribute("data-la-diseno", "orbita");
    }
    if (marco !== encontrado) { marco = encontrado; }
    if (!marco.getAttribute("data-la-contenedor")) marco.setAttribute("data-la-contenedor", "orbita");
    marco.classList.add("la-orbita-shell");
    Array.prototype.forEach.call(marco.children, function (child) {
      if (child.tagName === "STYLE") child.classList.add("la-orbita-runtime-style");
      if (child.tagName === "DIV" && /sticky/.test(String(child.getAttribute("style") || ""))) child.classList.add("la-orbita-alert");
      if (child.classList.contains("md:hidden") && child.querySelector("img")) child.classList.add("la-orbita-legacy-mobile");
    });
    medirAvisos();
    var menuEspacios = marco.querySelector(':scope > [data-la-navegacion="espacios-v1"]');
    if (menuEspacios) quitarSidebarClaro();
    var sidebar = menuEspacios || prepararSidebar();
    if (!sidebar) return;
    if (!menuEspacios) {
      marcarHerramientasLegadas(sidebar);
      prepararToggle(sidebar);
    }
    crearCabecera(sidebar);
    /* El selector original conserva el handler React que usa la cabecera.
       Se retira solo su tarjeta duplicada, y solo si no incluye Empresa. */
    selectorsContexto().forEach(function (select) {
      var tarjeta = select.closest(".no-imprimir");
      if (tarjeta && tarjeta.querySelectorAll("select").length === 1 && /Mostrando (solo|datos consolidados)/i.test(textoVisible(tarjeta))) {
        tarjeta.classList.add("la-orbita-context-duplicate");
      }
    });
    var main = marco.querySelector(":scope > main");
    if (main) main.classList.add("la-orbita-main");
    colocarCabeceraAntesDelContenido(main);
    var bottom = marco.querySelector(":scope > [data-la-barra-inferior]");
    if (bottom) {
      bottom.classList.add("la-orbita-bottom-nav");
      marcarBarraInferior(bottom);
    }
    var rumbo = marco.querySelector(":scope > main .la-rumbo-acceso");
    if (rumbo) rumbo.classList.add("la-orbita-legacy-search");
    marcarSuperficie(main, sidebar);
    if (bottom) sincronizarBarraInferior(bottom, marco.getAttribute("data-la-orbita-route"));
    actualizarCabecera();
  }

  document.addEventListener("keydown", function (event) {
    if (event.defaultPrevented || event.repeat || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
    if (event.target && /input|textarea|select/i.test(event.target.tagName)) return;
    event.preventDefault();
    abrirBusqueda();
  });

  function iniciar() {
    prepararMarco();
    observador = new MutationObserver(function () {
      if (prepararPendiente) return;
      prepararPendiente = true;
      var ejecutar = function () {
        prepararPendiente = false;
        prepararMarco();
      };
      if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(ejecutar);
      else window.setTimeout(ejecutar, 0);
    });
    observador.observe(document.getElementById("root") || document.body, { childList: true, subtree: true });
    window.addEventListener("la-apariencia:contexto-cambiado", actualizarCabecera);
    window.addEventListener("la-apariencia:cambio", actualizarCabecera);
    window.addEventListener("resize", actualizarCabecera);
    window.addEventListener("resize", medirAvisos);
    window.addEventListener("resize", programarZonasDesplazables);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();

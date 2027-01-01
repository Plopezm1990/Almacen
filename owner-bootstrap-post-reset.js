(function () {
  "use strict";

  function esPrefiltroPublico() {
    return !!(window.location && String(window.location.hash || "").indexOf("#/prefiltro/") === 0);
  }

  // La ruta publica de prefiltro no necesita sesion ni bootstrap privado.
  // Liberamos solo la barrera visual de instalacion; el interlock privado
  // permanece cerrado y no se marca la sincronizacion del panel como valida.
  if (esPrefiltroPublico()) {
    document.documentElement.classList.remove("la-installation-checking");
    document.documentElement.classList.remove("la-installation-needs-setup");
    return;
  }

  if (window.__laOwnerBootstrapFlowV1) return;
  window.__laOwnerBootstrapFlowV1 = true;

  var secuencia = 0;
  var supabaseActual = null;
  var usuarioActual = null;
  var ROOT_SETUP_ID = "la-installation-setup-root";

  function htmlSeguro(texto) {
    return String(texto == null ? "" : texto)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function quitarSetup() {
    var anterior = document.getElementById(ROOT_SETUP_ID);
    if (anterior) anterior.remove();
    // Plataforma (D01): si hay un panel o la pantalla de contraseña inicial abiertos, se cierran con el resto.
    if (window.__laPlataforma && typeof window.__laPlataforma.cerrarTodo === "function") window.__laPlataforma.cerrarTodo();
    document.documentElement.classList.remove("la-installation-needs-setup");
  }

  // Plataforma (D01): al pasar del panel a la aplicación (y al revés) o tras elegir la contraseña inicial se recarga
  // la página. El programa que queda cargado por detrás mientras se ve el panel tiene la barrera de sincronización
  // cerrada y, pasados unos segundos, daría avisos falsos de «cambio no guardado»; recargado arranca limpio.
  function recargarPagina() {
    window.location.reload();
  }

  function iniciarComprobacion() {
    document.documentElement.classList.add("la-installation-checking");
    document.documentElement.classList.remove("la-installation-needs-setup");
    if (typeof window.__laOwnerBootstrapReset === "function") window.__laOwnerBootstrapReset();
    window.__instalacionSyncPermitida = false;
  }

  function liberarVistaSinSesion() {
    quitarSetup();
    document.documentElement.classList.remove("la-installation-checking");
  }

  function liberarVistaLista() {
    quitarSetup();
    document.documentElement.classList.remove("la-installation-checking");
  }

  function tokenDe(sesion) {
    return sesion && sesion.access_token ? sesion.access_token : "";
  }

  function generacionLocal() {
    try { return localStorage.getItem("la_suite_installation_generation_v1") || ""; }
    catch (e) { return ""; }
  }

  // M03: este bootstrap se ejecuta en paralelo al componente de sesión. No
  // puede consultar el contexto empresarial ni abrir la barrera de
  // sincronización mientras la sesión siga en AAL1; de lo contrario, el
  // arranque histórico llegaría a las RPC protegidas antes de que el usuario
  // terminase el desafío MFA.
  async function mfaAutorizadaParaAplicacion(supabase, sesion) {
    if (!supabase || !supabase.auth || !supabase.auth.mfa) return false;
    var aal = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.error) throw aal.error;
    var factores = await supabase.auth.mfa.listFactors();
    if (factores && factores.error) throw factores.error;
    var totp = factores && factores.data && Array.isArray(factores.data.totp) ? factores.data.totp : [];
    var phone = factores && factores.data && Array.isArray(factores.data.phone) ? factores.data.phone : [];
    var hayFactorVerificado = totp.concat(phone).some(function (factor) {
      return factor && factor.status === "verified";
    });
    // Quien tiene un factor inscrito completa su desafio siempre: se lo puso
    // porque quiere que se le pida.
    if (hayFactorVerificado) return aal && aal.data && aal.data.currentLevel === "aal2";
    // Sin factor inscrito, desde el 15/11/2026 solo se bloquea si el servidor
    // lo exige para esta persona. Por defecto no se exige a nadie.
    return !(await mfaExigidaPorElServidorBootstrap(sesion));
  }

  // Si el servidor todavia no tiene la politica -cliente desplegado antes que
  // la migracion- se mantiene la conducta de M-03 y se sigue exigiendo. Fallar
  // hacia "no se exige" dejaria sin proteccion, durante esa ventana, justo a
  // quien hoy la tiene.
  async function mfaExigidaPorElServidorBootstrap(sesion) {
    try {
      var r = await rpcP4("mfa_politica_leer", sesion, {});
      return !!(r && r.exigida_para_mi);
    } catch (e) {
      var m = String(e && e.message ? e.message : e || "");
      if (/could not find the function|PGRST202|HTTP 404/i.test(m)) return true;
      throw e;
    }
  }

  async function rpcP4(nombre, sesion, cuerpo) {
    if (typeof window.__laOwnerBootstrapRpc !== "function") {
      throw new Error("Canal seguro de bootstrap no disponible");
    }
    return window.__laOwnerBootstrapRpc(nombre, tokenDe(sesion), cuerpo || {});
  }

  async function sembrarContextoUi(sesion) {
    var contexto = await rpcP4("obtener_contexto_instalacion_ui", sesion, {});
    if (!contexto || contexto.state !== "ready") {
      throw new Error("El servidor no confirmó el contexto de empresa/local");
    }
    if (!contexto.generation || contexto.generation !== generacionLocal()) {
      throw new Error("La generación del contexto empresa/local no coincide");
    }
    if (typeof window.__laOwnerBootstrapSeedUiContext !== "function") {
      throw new Error("Semilla segura del contexto empresa/local no disponible");
    }
    window.__laOwnerBootstrapSeedUiContext(contexto, sesion.user.id);
    return contexto;
  }

  function crearMarco(titulo, descripcion, etiqueta) {
    quitarSetup();
    document.documentElement.classList.remove("la-installation-checking");
    document.documentElement.classList.add("la-installation-needs-setup");

    var root = document.createElement("div");
    root.id = ROOT_SETUP_ID;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.style.cssText = "position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:var(--la-space-5,20px);background:radial-gradient(circle at 50% 20%,var(--c-chrome,#15171B) 0%,var(--c-bg,#17191C) 48%,#08090B 100%);font-family:var(--la-font,'Inter','Segoe UI',system-ui,sans-serif);color:var(--c-ink,#F1F3F6)";

    var tarjeta = document.createElement("div");
    tarjeta.style.cssText = "box-sizing:border-box;width:min(100%,520px);background:var(--c-surface,#202329);color:var(--c-ink,#F1F3F6);border:1px solid var(--c-divider,#343941);border-radius:var(--la-radius-xl,16px);padding:var(--la-space-6,24px);box-shadow:var(--la-shadow-2,0 24px 70px rgba(0,0,0,.38))";
    tarjeta.innerHTML =
      '<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--c-accent,#FF6A4F);font-weight:700">' + (etiqueta || "L&amp;A Suite") + '</div>' +
      '<h1 style="margin:8px 0 8px;font-size:25px;line-height:1.15;color:var(--c-ink,#F1F3F6)">' + htmlSeguro(titulo) + '</h1>' +
      '<p style="margin:0 0 18px;color:var(--c-ink-soft,#929DA7);font-size:14px;line-height:1.5">' + htmlSeguro(descripcion) + '</p>';
    root.appendChild(tarjeta);
    document.body.appendChild(root);
    var cargando = document.getElementById("cargando");
    if (cargando) cargando.remove();
    return tarjeta;
  }

  // QAF: sin red, el navegador da «Failed to fetch» (o «NetworkError…», «Load failed»). Eso no es un problema
  // de la instalación: se dice que no hay conexión, que no se ha perdido nada y se ofrece volver a intentarlo.
  function esErrorDeRed(e) {
    var texto = String((e && (e.message || e.name)) || e || "");
    return /Failed to fetch|NetworkError|Load failed|Network request failed|AuthRetryableFetchError|fetch failed/i.test(texto) ||
      !!(e && e.name === "AuthRetryableFetchError");
  }

  function mostrarBloqueoPorError(e, porDefecto) {
    if (esErrorDeRed(e)) {
      mostrarBloqueo("Revisa la conexión a internet de este equipo y vuelve a intentarlo. No se ha perdido ningún dato.", true, {
        titulo: "Sin conexión con el servidor",
        descripcion: "El panel se abre cuando el programa puede comprobar tu empresa en el servidor.",
        textoBoton: "Volver a intentarlo",
        sinRed: true
      });
      return;
    }
    mostrarBloqueo(e && e.message ? e.message : porDefecto, true);
  }

  function mostrarBloqueo(mensaje, permitirReintento, opciones) {
    var op = opciones || {};
    var tarjeta = crearMarco(
      op.titulo || "Instalación bloqueada de forma segura",
      op.descripcion || "No se abrirá el panel ni se sincronizarán datos hasta resolver el estado del servidor."
    );
    var aviso = document.createElement("div");
    aviso.style.cssText = "padding:12px 14px;border-radius:var(--la-radius-md,10px);background:var(--c-amber-soft,#2A2112);border:1px solid var(--c-amber,#D9A441);color:var(--c-amber,#F0C36A);font-size:13px;line-height:1.45";
    aviso.textContent = mensaje || "El estado de instalación no es válido.";
    tarjeta.appendChild(aviso);
    // Q25: marca la pantalla sin red para que el segundo factor no ponga otra tarjeta encima.
    if (op.sinRed && tarjeta.parentNode) tarjeta.parentNode.setAttribute("data-la-sin-red", "1");

    if (permitirReintento) {
      var boton = document.createElement("button");
      boton.type = "button";
      boton.textContent = op.textoBoton || "Reintentar comprobación";
      boton.style.cssText = "box-sizing:border-box;margin-top:var(--la-space-4,16px);width:100%;min-height:var(--la-control-height,44px);padding:10px 16px;border:1px solid var(--c-accent-fill,#FF4B32);border-radius:var(--la-radius-md,10px);background:var(--c-accent-fill,#FF4B32);color:var(--c-on-accent,#17191C);font-weight:700;cursor:pointer";
      boton.addEventListener("click", function () {
        // Volver a comprobar aqui solo es posible si llegamos a tener cliente
        // y usuario. Cuando no los hay -- el caso mas habitual, que el
        // programa no se haya descargado entero -- este boton no hacia nada
        // en absoluto: reintentar la comprobacion no vuelve a bajar el
        // archivo que falta. Recargar si.
        if (supabaseActual && usuarioActual) validarSesion(supabaseActual, usuarioActual);
        else window.location.reload();
      });
      tarjeta.appendChild(boton);
    }
  }

  function mostrarNecesitaSetup(supabase, sesion, estado) {
    // Q23: «instalación inicial» solo aquí. Antes salía también en los bloqueos de la primera carga (sin red, por ejemplo).
    var tarjeta = crearMarco(
      "Crea la primera empresa y el primer local",
      "El servidor está vacío y la identidad del Propietario ya está validada. Esta operación crea los tres registros iniciales en una sola transacción.",
      "L&amp;A Suite · instalación inicial"
    );

    var formulario = document.createElement("form");
    formulario.innerHTML =
      '<label style="display:block;margin:12px 0 6px;font-size:13px;font-weight:700;color:var(--c-ink,#F1F3F6)">Nombre de la empresa</label>' +
      '<input name="empresa" autocomplete="organization" maxlength="120" required style="box-sizing:border-box;width:100%;min-height:var(--la-control-height,44px);padding:10px 12px;border-radius:var(--la-radius-md,10px);border:1px solid var(--c-border-control,#4A515B);background:var(--c-bg,#17191C);color:var(--c-ink,#F1F3F6);font:inherit" placeholder="Ej. L&A Hostelería" />' +
      '<label style="display:block;margin:14px 0 6px;font-size:13px;font-weight:700;color:var(--c-ink,#F1F3F6)">Nombre del primer local</label>' +
      '<input name="local" maxlength="120" required style="box-sizing:border-box;width:100%;min-height:var(--la-control-height,44px);padding:10px 12px;border-radius:var(--la-radius-md,10px);border:1px solid var(--c-border-control,#4A515B);background:var(--c-bg,#17191C);color:var(--c-ink,#F1F3F6);font:inherit" placeholder="Ej. Local principal" />' +
      '<div data-error style="display:none;margin-top:12px;padding:10px 12px;border-radius:var(--la-radius-md,10px);background:var(--c-red-soft,#321A1D);color:var(--c-red,#FF7B79);font-size:13px"></div>' +
      '<button type="submit" style="box-sizing:border-box;margin-top:var(--la-space-4,16px);width:100%;min-height:var(--la-control-height,44px);padding:10px 16px;border:1px solid var(--c-accent-fill,#FF4B32);border-radius:var(--la-radius-md,10px);background:var(--c-accent-fill,#FF4B32);color:var(--c-on-accent,#17191C);font-weight:700;cursor:pointer">Crear instalación inicial</button>';
    tarjeta.appendChild(formulario);

    formulario.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      var boton = formulario.querySelector("button[type=submit]");
      var error = formulario.querySelector("[data-error]");
      var empresa = String(formulario.elements.empresa.value || "").trim();
      var local = String(formulario.elements.local.value || "").trim();
      error.style.display = "none";

      if (empresa.length < 2 || local.length < 2) {
        error.textContent = "Indica un nombre válido para la empresa y el local.";
        error.style.display = "block";
        return;
      }

      boton.disabled = true;
      boton.textContent = "Creando…";
      try {
        var actual = await supabase.auth.getSession();
        var sesionActual = actual && actual.data ? actual.data.session : null;
        if (!sesionActual || !sesionActual.user || sesionActual.user.id !== sesion.user.id) {
          throw new Error("La sesión cambió. Vuelve a iniciar sesión.");
        }

        if (typeof window.__prepararSesionPostReset !== "function") {
          throw new Error("No se pudo validar la generación de instalación");
        }
        var preparacion = await window.__prepararSesionPostReset(supabase, sesionActual);
        if (preparacion && preparacion.generacionCambiada) {
          window.location.reload();
          return;
        }

        var resultado = await rpcP4("bootstrap_owner_instalacion", sesionActual, {
          p_empresa_nombre: empresa,
          p_local_nombre: local
        });
        if (!resultado || resultado.state !== "ready") throw new Error("El bootstrap no confirmó estado ready");

        var comprobacion = await rpcP4("obtener_estado_instalacion", sesionActual, {});
        if (!comprobacion || comprobacion.state !== "ready") throw new Error("El servidor no confirmó la instalación creada");
        if (!comprobacion.generation || comprobacion.generation !== generacionLocal()) {
          throw new Error("La generación del servidor cambió durante el bootstrap");
        }

        await sembrarContextoUi(sesionActual);
        if (typeof window.__laOwnerBootstrapSetReady === "function") window.__laOwnerBootstrapSetReady(true);
        window.__instalacionSyncPermitida = true;
        if (window.__instalacionSyncPermitida !== true) throw new Error("La barrera de sincronización no quedó validada");

        window.location.reload();
      } catch (e) {
        if (typeof window.__laOwnerBootstrapSetReady === "function") window.__laOwnerBootstrapSetReady(false);
        error.textContent = e && e.message ? e.message : "No se pudo crear la instalación inicial.";
        error.style.display = "block";
        boton.disabled = false;
        boton.textContent = "Crear instalación inicial";
      }
    });
  }

  async function validarSesion(supabase, sesion) {
    // Plataforma (D01): una renovación de sesión (token nuevo, pestaña que vuelve) no debe reconstruir un panel
    // o una pantalla de contraseña que ya están abiertos con datos a medio rellenar.
    var plat = window.__laPlataforma;
    if (plat && sesion && sesion.user && sesion.user.id &&
        (plat.panelAbierto(sesion.user.id) || plat.cambioAbierto(sesion.user.id))) {
      return;
    }

    var miSecuencia = ++secuencia;
    supabaseActual = supabase;
    usuarioActual = sesion;
    iniciarComprobacion();

    if (!sesion || !sesion.user || !sesion.user.id) {
      usuarioActual = null;
      if (plat && typeof plat.olvidarModoAplicacion === "function") plat.olvidarModoAplicacion();
      liberarVistaSinSesion();
      return;
    }

    try {
      // M03: dejar visible la pantalla MFA, pero sin liberar el bootstrap ni
      // ejecutar ninguna RPC de contexto, hasta que la sesión esté elevada.
      if (!(await mfaAutorizadaParaAplicacion(supabase, sesion))) {
        if (miSecuencia !== secuencia) return;
        liberarVistaSinSesion();
        return;
      }
      if (miSecuencia !== secuencia) return;

      if (typeof window.__prepararSesionPostReset !== "function") {
        throw new Error("Barrera de generación no disponible");
      }

      var preparacion = await window.__prepararSesionPostReset(supabase, sesion);
      if (miSecuencia !== secuencia) return;
      if (preparacion && preparacion.generacionCambiada) {
        window.location.reload();
        return;
      }

      // Plataforma (D01), ANTES de preguntar por la instalación:
      //  1) el dueño de una empresa cliente con contraseña inicial debe elegir la suya;
      //  2) el administrador de la plataforma entra en su panel (aunque no tenga ninguna empresa propia).
      var adminEnAplicacion = false;
      if (plat) {
        if (await plat.sigueDebiendoCambiar(supabase, sesion)) {
          if (miSecuencia !== secuencia) return;
          if (typeof window.__laOwnerBootstrapSetReady === "function") window.__laOwnerBootstrapSetReady(false);
          plat.mostrarCambioContrasena(supabase, sesion, { recargar: recargarPagina });
          return;
        }
        if (miSecuencia !== secuencia) return;
        var estadoPlat = await plat.consultarEstado(sesion);
        if (miSecuencia !== secuencia) return;
        // Lo lee la pantalla de Empresas para no ofrecer «Añadir empresa» cuando las altas las hace el administrador.
        window.__laPlataformaActiva = estadoPlat.plataforma_activa === true;
        if (estadoPlat.es_admin === true && !plat.enModoAplicacion(sesion.user.id)) {
          if (typeof window.__laOwnerBootstrapSetReady === "function") window.__laOwnerBootstrapSetReady(false);
          plat.mostrarPanel(supabase, sesion, estadoPlat, { recargar: recargarPagina });
          return;
        }
        adminEnAplicacion = estadoPlat.es_admin === true;
      }

      var estado = await rpcP4("obtener_estado_instalacion", sesion, {});
      if (miSecuencia !== secuencia) return;
      if (!estado || !estado.state || !estado.generation) throw new Error("Respuesta de instalación incompleta");
      if (estado.generation !== generacionLocal()) throw new Error("Generación de instalación no coincide");

      if (estado.state === "ready") {
        await sembrarContextoUi(sesion);
        if (miSecuencia !== secuencia) return;
        if (typeof window.__laOwnerBootstrapSetReady === "function") window.__laOwnerBootstrapSetReady(true);
        if (window.__instalacionSyncPermitida !== true) throw new Error("Sincronización no validada");
        liberarVistaLista();
        if (adminEnAplicacion) {
          plat.montarAtajo(sesion.user.id, recargarPagina);
        }
        if (typeof window.subirPendientes === "function") await window.subirPendientes();
        return;
      }

      if (estado.state === "needs_setup") {
        if (typeof window.__laOwnerBootstrapSetReady === "function") window.__laOwnerBootstrapSetReady(false);
        mostrarNecesitaSetup(supabase, sesion, estado);
        return;
      }

      if (typeof window.__laOwnerBootstrapSetReady === "function") window.__laOwnerBootstrapSetReady(false);
      mostrarBloqueo("El servidor devolvió un estado empresarial inconsistente. No se ha modificado ningún dato.", true);
    } catch (e) {
      if (miSecuencia !== secuencia) return;
      if (typeof window.__laOwnerBootstrapSetReady === "function") window.__laOwnerBootstrapSetReady(false);
      mostrarBloqueoPorError(e, "No se pudo validar la instalación.");
    }
  }

  async function iniciar() {
    var supabase = null;
    for (var i = 0; i < 160; i++) {
      if (typeof window.getSupabaseClient === "function") {
        try { supabase = await window.getSupabaseClient(); } catch (e) {}
        if (supabase) break;
      }
      await new Promise(function (resolver) { setTimeout(resolver, 25); });
    }

    if (!supabase || !supabase.auth) {
      // `window.getSupabaseClient` la define el propio programa al cargarse, y
      // en ningun otro sitio. Si no esta, no llego a cargarse: no sabemos nada
      // del servidor, asi que no se le echa la culpa.
      if (typeof window.getSupabaseClient !== "function") {
        mostrarBloqueo(
          "No se ha podido descargar el programa entero. Suele ser cosa de la conexión: vuelve a cargar la página.",
          true,
          {
            titulo: "No se ha podido cargar el programa",
            descripcion: "Falta parte del programa, así que el panel no se abre. No se ha perdido ningún dato.",
            textoBoton: "Volver a cargar"
          }
        );
      } else {
        mostrarBloqueo("Cliente Supabase no disponible. La aplicación permanece cerrada para proteger el estado post-reset.", true);
      }
      return;
    }

    supabaseActual = supabase;
    try {
      var actual = await supabase.auth.getSession();
      var sesion = actual && actual.data ? actual.data.session : null;
      await validarSesion(supabase, sesion);

      supabase.auth.onAuthStateChange(function (_evento, nuevaSesion) {
        setTimeout(function () { validarSesion(supabase, nuevaSesion); }, 0);
      });
    } catch (e) {
      mostrarBloqueoPorError(e, "No se pudo comprobar la sesión.");
    }
  }

  iniciar();
})();

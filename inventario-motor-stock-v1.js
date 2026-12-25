// INV-31 (fase 4 del inventario, entrega 2): motor de stock en su propio archivo.
// Contiene, sin cambios de comportamiento, el motor de movimientos (crearMotorStock) y la
// sincronización con el servidor (sincronizarStockPm07) que antes vivían dentro de fuente.js.
// Se carga antes que fuente.js; fuente.js crea una sola instancia con sus ayudantes:
//   window.__inventarioCrearMotorStock({ todayISO, uid, fmt, cantidadConSigno, esMovimientoNuevo, urlFuncionNubeA })
(function (root) {
  'use strict';
  function crear(dependencias) {
    const d = dependencias || {};
    // Mismos nombres que en fuente.js, para que el código del motor sea idéntico.
    const window = d.window || root;
    const todayISO = () => d.todayISO();
    const uid = () => d.uid();
    const fmt = (n) => d.fmt(n);
    const cantidadConSigno = (m) => d.cantidadConSigno(m);
    const esMovimientoNuevo = (m) => d.esMovimientoNuevo(m);
    const urlFuncionNubeA = (nombre) => d.urlFuncionNubeA(nombre);
    const fetch = (...args) => (d.fetch || (typeof root.fetch === 'function' ? root.fetch : globalThis.fetch))(...args);

    function crearMotorStock({ productos, setProductos, movimientos, setMovimientos, registrarAuditoria }) {
      // Share the existing ID/result registry between consumers of the same store.
      const contextos = crearMotorStock.contextos || (crearMotorStock.contextos = new WeakMap());
      let porSetter = contextos.get(setProductos);
      if (!porSetter) contextos.set(setProductos, porSetter = new WeakMap());
      let contexto = porSetter.get(setMovimientos);
      if (!contexto) {
        contexto = { idsConocidos: new Set(), porId: new Map(), snapshotLocal: new Map(), vistos: new WeakSet(), pendiente: null };
        porSetter.set(setMovimientos, contexto);
      }
      const { idsConocidos, porId, snapshotLocal } = contexto;
      for (const m of movimientos) { idsConocidos.add(m.id); porId.set(m.id, m); }
      if (!contexto.vistos.has(productos) && !contexto.pendiente) {
        contexto.vistos.add(productos);
        snapshotLocal.clear();
        for (const p of productos) snapshotLocal.set(p.id, p);
      }
      function productoActual(productoId) {
        if (snapshotLocal.has(productoId)) return snapshotLocal.get(productoId);
        return productos.find((p2) => p2.id === productoId);
      }
      function calcularStockTeorico(productoId, campo = "stock") {
        return movimientos.filter((m2) => m2.productoId === productoId).filter((m2) => m2.origen !== "reconciliacionStock").filter((m2) => {
          if (esMovimientoNuevo(m2)) {
            return !!m2[campo === "stockPisoVenta" ? "afectaStockPisoVenta" : "afectaStockTotal"];
          }
          return campo !== "stockPisoVenta";
        }).reduce((suma, m2) => suma + cantidadConSigno(m2), 0);
      }
      function aplicarMovimientoStock(operacion) {
        const resultado = aplicarLoteMovimientosStock([{ ...operacion, movimientoId: operacion.movimientoId || uid() }]);
        return { ...resultado, movimiento: resultado.movimientos && resultado.movimientos[0] };
      }

      function publicarPendiente() {
        const p = contexto.pendiente;
        if (p.publicando) return { ok: false, codigo: "operacion_en_curso", error: "La operación sigue en curso.", movimientos: [] };
        p.publicando = true;
        try {
          // Retry the prepared absolute values, never recompute/apply the delta.
          if (!p.productosPublicados) {
            setProductos((s) => s.map((producto) => {
              const nuevo = p.simulados.get(producto.id);
              return nuevo ? { ...producto, stock: nuevo.stock, deficitPendiente: nuevo.deficitPendiente, stockPisoVenta: nuevo.stockPisoVenta } : producto;
            }));
            p.productosPublicados = true;
          }
          setMovimientos((s) => [...p.movimientosNuevos].reverse().concat(s.filter((m) => !p.ids.has(m.id))));
          for (const [id, producto] of p.simulados) snapshotLocal.set(id, producto);
          for (const m of p.movimientosNuevos) { idsConocidos.add(m.id); porId.set(m.id, m); }
          contexto.pendiente = null;
          return { ok: true, replayed: false, yaExistia: false, movimientos: p.movimientosNuevos };
        } catch {
          return { ok: false, codigo: "publicacion_pendiente", error: "No se ha confirmado la operación completa. Reintenta la misma intención.", movimientos: [] };
        } finally { p.publicando = false; }
      }

      function aplicarLoteMovimientosStock(operaciones = []) {
        if (!Array.isArray(operaciones) || operaciones.length === 0) {
          return { ok: false, codigo: "lote_vacio", error: "El lote de movimientos está vacío.", movimientos: [] };
        }
        const idsLote = /* @__PURE__ */ new Set();
        const normalizadas = [];
        for (const operacion of operaciones) {
          const id = String(operacion && operacion.movimientoId || "").trim();
          if (!id) return { ok: false, codigo: "movimiento_id_obligatorio", error: "Cada movimiento del lote necesita un identificador determinista.", movimientos: [] };
          if (idsLote.has(id)) return { ok: false, codigo: "movimiento_id_duplicado", error: `El lote repite el movimiento ${id}.`, movimientos: [] };
          idsLote.add(id);
          const cantidadNum = Number(operacion.cantidad);
          if (!Number.isFinite(cantidadNum)) return { ok: false, codigo: "cantidad_no_finita", error: `El movimiento ${id} tiene una cantidad no válida.`, movimientos: [] };
          normalizadas.push({ ...operacion, movimientoId: id, cantidad: cantidadNum });
        }
        function coincideMovimiento(existente, operacion) {
          if (!existente) return false;
          return String(existente.id || "") === operacion.movimientoId &&
            String(existente.productoId || "") === String(operacion.productoId || "") &&
            Number(existente.cantidad) === Number(operacion.cantidad) &&
            String(existente.tipo || "") === String(operacion.tipo || "") &&
            String(existente.operationId || existente.id || "") === String(operacion.operationId || operacion.movimientoId) &&
            String(existente.origen || "") === String(operacion.origen || "") &&
            String(existente.documentoOrigenId || "") === String(operacion.documentoOrigenId || "") &&
            !!existente.afectaStockTotal === (operacion.afectaStockTotal !== false) &&
            !!existente.afectaStockPisoVenta === !!operacion.afectaStockPisoVenta;
        }
        let existentes = 0;
        const movimientosExistentes = [];
        for (const operacion of normalizadas) {
          const id = operacion.movimientoId;
          if (!idsConocidos.has(id)) continue;
          const existente = porId.get(operacion.movimientoId);
          if (!coincideMovimiento(existente, operacion)) {
            return { ok: false, codigo: "conflicto_movimiento_existente", error: `El movimiento ${operacion.movimientoId} ya existe con otro contenido. No se sobrescribe.`, movimientos: [] };
          }
          existentes += 1;
          movimientosExistentes.push(existente);
        }
        if (existentes > 0 && existentes < normalizadas.length) {
          return { ok: false, codigo: "replay_parcial_inconsistente", error: "Se detectó un lote aplicado solo en parte. No se crearán movimientos adicionales hasta reconciliar el estado.", movimientos: movimientosExistentes };
        }
        if (existentes === normalizadas.length) {
          return { ok: true, replayed: true, yaExistia: true, movimientos: normalizadas.map((o) => porId.get(o.movimientoId)) };
        }

        if (contexto.pendiente) {
          const p = contexto.pendiente;
          if (p.movimientosNuevos.length !== normalizadas.length || !normalizadas.every((o) => coincideMovimiento(p.movimientosNuevos.find((m) => m.id === o.movimientoId), o))) {
            return { ok: false, codigo: "operacion_pendiente", error: "Hay una operación sin confirmar. Reinténtala antes de iniciar otra.", movimientos: [] };
          }
          return publicarPendiente();
        }
        const simulados = /* @__PURE__ */ new Map();
        const movimientosNuevos = [];
        const deficitsAuditoria = [];
        const avisosStockBajo = [];
        for (const operacion of normalizadas) {
          const productoBase = simulados.has(operacion.productoId) ? simulados.get(operacion.productoId) : productoActual(operacion.productoId);
          if (!productoBase) return { ok: false, codigo: "producto_no_encontrado", error: "Producto no encontrado.", movimientos: [] };
          const baseEsperada = operacion.camposExtra && operacion.camposExtra.pm12BaseStock;
          const baseActual = productoActual(operacion.productoId);
          if (baseEsperada && ["stock", "stockPisoVenta", "deficitPendiente"].some((campo) => (Number(baseEsperada[campo]) || 0) !== (Number(baseActual[campo]) || 0))) {
            return { ok: false, codigo: "stock_base_obsoleto", error: "El stock cambió desde que se preparó el ajuste. Actualiza el conteo antes de aplicarlo.", movimientos: [] };
          }
          const cantidadNum = operacion.cantidad;
          const afectaStockTotal = operacion.afectaStockTotal !== false;
          const afectaStockPisoVenta = !!operacion.afectaStockPisoVenta;
          const permitirDeficit = !!operacion.permitirDeficit;
          const resultadoCampos = {};
          let deficitGenerado = 0;
          if (afectaStockTotal) {
            const stockActual = Number(productoBase.stock) || 0;
            const deficitActual = Number(productoBase.deficitPendiente) || 0;
            const teoricoAntes = stockActual - deficitActual;
            const teoricoDespues = teoricoAntes + cantidadNum;
            const deficitNuevo = Math.max(0, -teoricoDespues);
            if (deficitNuevo > deficitActual && !permitirDeficit) {
    return { ok: false, codigo: "stock_insuficiente", error: `Stock insuficiente: hay ${Math.max(0, teoricoAntes)}, se piden ${-cantidadNum}.`, movimientos: [] };
            }
            resultadoCampos.stock = Math.max(0, teoricoDespues);
            resultadoCampos.deficitPendiente = deficitNuevo;
            deficitGenerado = Math.max(0, deficitNuevo - deficitActual);
            const minimo = Number(productoBase.stockMinimo) || 0;
            if (minimo > 0 && teoricoAntes >= minimo && teoricoDespues < minimo) {
    avisosStockBajo.push({ producto: productoBase, teoricoDespues });
            }
          }
          if (afectaStockPisoVenta) {
            const pisoActual = Number(productoBase.stockPisoVenta) || 0;
            resultadoCampos.stockPisoVenta = Math.max(0, pisoActual + cantidadNum);
          }
          const movimiento = {
            ...operacion.camposExtra || {},
            id: operacion.movimientoId,
            operationId: operacion.operationId || operacion.movimientoId,
            productoId: operacion.productoId,
            // INV-37: con la empresa, la subida al historial lo acepta (sin ella salía el aviso rojo).
            empresaId: productoBase.empresaId || (operacion.camposExtra && operacion.camposExtra.empresaId) || null,
            localId: productoBase.localId || null,
            cantidad: cantidadNum,
            tipo: operacion.tipo,
            motivo: operacion.motivo || "",
            fecha: todayISO(),
            origen: operacion.origen || "",
            documentoOrigenId: operacion.documentoOrigenId || null,
            usuario: operacion.usuario || "",
            dispositivo: operacion.dispositivo || "",
            stockAnterior: Number(productoBase.stock) || 0,
            stockPosterior: resultadoCampos.stock !== void 0 ? resultadoCampos.stock : Number(productoBase.stock) || 0,
            afectaStockTotal,
            afectaStockPisoVenta,
            revierteMovimientoId: operacion.revierteMovimientoId || null
          };
          const productoDespues = { ...productoBase, ...resultadoCampos };
          simulados.set(operacion.productoId, productoDespues);
          movimientosNuevos.push(movimiento);
          if (deficitGenerado > 0) deficitsAuditoria.push({ producto: productoBase, deficitGenerado, tipo: operacion.tipo, operationId: movimiento.operationId });
        }

        contexto.pendiente = { simulados, movimientosNuevos, ids: idsLote, productosPublicados: false, publicando: false };
        const publicado = publicarPendiente();
        if (!publicado.ok) return publicado;
        if (registrarAuditoria) {
          for (const d of deficitsAuditoria) {
            try { registrarAuditoria("deficit_stock_detectado", `${d.producto.nombre}: ${d.deficitGenerado} sin cobertura (${d.tipo}, operación ${d.operationId})`); } catch {}
          }
        }
        if (typeof window !== "undefined" && window.__nubeActiva) {
          for (const aviso of avisosStockBajo) {
            try { fetch(urlFuncionNubeA("enviar-notificacion"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ titulo: "Stock bajo", cuerpo: `${aviso.producto.nombre} bajó del mínimo (quedan ${fmt(Math.max(0, aviso.teoricoDespues))}).`, localId: aviso.producto.localId || null, url: "/" })
            }).catch(() => {}); } catch {}
          }
        }
        return { ok: true, replayed: false, yaExistia: false, movimientos: movimientosNuevos };
      }
      function recuperarOperacionStock(operationId, intencion) {
        if (contexto.pendiente && contexto.pendiente.movimientosNuevos.some((m) => m.operationId === operationId)) {
          if (intencion && contexto.pendiente.movimientosNuevos.some((m) => m.pm12Intencion !== intencion)) return { ok: false, codigo: "conflicto_movimiento_existente", error: "La intención cambió mientras la publicación estaba pendiente.", movimientos: [] };
          return publicarPendiente();
        }
        const existentes = [...porId.values()].filter((m) => m.operationId === operationId);
        return existentes.length ? { ok: true, replayed: true, yaExistia: true, movimientos: existentes } : null;
      }
      function registrarProductoSnapshot(producto) {
        if (producto?.id) snapshotLocal.set(producto.id, producto);
      }
      return { aplicarMovimientoStock, aplicarLoteMovimientosStock, recuperarOperacionStock, calcularStockTeorico, registrarProductoSnapshot, obtenerProductoActual: productoActual };
    }

    async function sincronizarStockPm07({ setProductos, setMovimientos, empresaId = null, localActivoId = null, esContextoVigente = () => true }) {
      // Prueba en QA-A2 (24/12/2026): se pedían 2.000 movimientos del local, pero el servidor (Supabase) entrega
      // como mucho 1.000 filas por petición; QA-A1 tiene 1.588 y llegaban 1.000. Pedir 2.000 de verdad doblaría la
      // relectura que se hace tras cada venta. Se pide lo que llega y se dice si la descarga se ha cortado, para
      // que el aviso de consumo (INV-17) salte cuando toca. Va dentro de la función porque varias pruebas la
      // ejecutan sola; el motor lo publica igual abajo. Contrato: tests/inventario/inv17b-tope-lectura-movimientos-runtime.mjs
      const TOPE_LECTURA_MOVIMIENTOS = 1e3;
      function fechaHoraLocalINV20(valor, zona = "Europe/Madrid") {
        if (!valor) return null;
        const d2 = new Date(String(valor).trim().replace(" ", "T"));
        if (Number.isNaN(d2.getTime())) return null;
        const p2 = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d2).map((x3) => [x3.type, x3.value]));
        return { fecha: `${p2.year}-${p2.month}-${p2.day}`, hora: `${p2.hour}:${p2.minute}` };
      }
      if (typeof window === "undefined" || !window.__nubeActiva || typeof window.getSupabaseClient !== "function") return { ok: false, offline: true };
      const supabase = await window.getSupabaseClient();
      let qStock = supabase.from("stock_estado").select("empresa_id,local_id,producto_id,almacen,piso,total,minimo,bajo_minimo,fraccionable,precision_cantidad,local_operable");
      let qMov = supabase.from("movimientos_stock").select("id,operation_id,tipo,empresa_id,local_id,producto_id,delta_almacen,delta_piso,delta_total,cantidad,movimiento_original_id,datos,actor_user_id,created_at").order("created_at", { ascending: false }).limit(TOPE_LECTURA_MOVIMIENTOS);
      if (empresaId) {
        qStock = qStock.eq("empresa_id", empresaId);
        qMov = qMov.eq("empresa_id", empresaId);
      }
      if (localActivoId) {
        qStock = qStock.eq("local_id", localActivoId);
        qMov = qMov.eq("local_id", localActivoId);
      }
      const [rStock, rMov] = await Promise.all([qStock, qMov]);
      if (rStock.error) throw rStock.error;
      if (rMov.error) throw rMov.error;
      if (!esContextoVigente()) return { ok: false, obsoleto: true };
      const stocks = Array.isArray(rStock.data) ? rStock.data : [];
      const movs = Array.isArray(rMov.data) ? rMov.data : [];
      // H-52 (verificacion en QA, 28-29/11/2026): varias llamadas (cobro en efectivo, venta rapida) no pasan `empresaId`, y las consultas que enlazan cada movimiento con su ticket, su cobro y su venta
      // fiscal filtraban por `empresa_id = null` y no devolvian nada: la venta salia sin medio de pago, sin agrupar con su ticket y con totales de mas hasta recargar. Todos los movimientos de un local
      // son de una misma empresa, asi que, si no nos la dan, se toma de ellos.
      const empresaTicketId = empresaId || movs.find((m4) => m4?.empresa_id)?.empresa_id || null;
      if (typeof setProductos === "function") {
        setProductos((prev) => (prev || []).map((prod) => {
          const exacto = stocks.find((x3) => x3.producto_id === prod.id && x3.local_id === prod.localId);
          const activo = !exacto && localActivoId ? stocks.find((x3) => x3.producto_id === prod.id && x3.local_id === localActivoId) : null;
          const st2 = exacto || activo;
          if (!st2) return prod;
          return { ...prod, stock: Number(st2.total) || 0, stockPisoVenta: Number(st2.piso) || 0, stockMinimo: Number(st2.minimo) || 0, fraccionable: st2.fraccionable === true, precisionCantidad: Number(st2.precision_cantidad) || 0, _pm07BajoMinimo: !!st2.bajo_minimo, _pm07Servidor: true, _pm07LocalOperable: st2.local_operable !== false };
        }));
      }
      // INV-13 (paso 5d): solo identificadores de línea de pedido (uuid). El traspaso entre espacios guarda
      // linea_id = '0' (su número de línea) y, si va en la lista, Postgres rechaza la consulta entera y
      // ninguna venta encuentra su cuenta, su cobro ni su ticket.
      const lineaIds = [...new Set(movs.map((m4) => m4?.datos?.linea_id || m4?.datos?.lineaId).filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ""))))];
      const lineasEconomicas = [];
      for (let i33 = 0; i33 < lineaIds.length; i33 += 200) {
        const lote = lineaIds.slice(i33, i33 + 200);
        const rLineas = await supabase.from("pedido_lineas").select("id,pedido_id,precio_unitario,base,impuestos,total,snapshot_comercial").in("id", lote);
        if (rLineas.error) {
          console.warn("No se pudo recuperar el snapshot comercial de las ventas históricas:", rLineas.error);
          break;
        }
        if (Array.isArray(rLineas.data)) lineasEconomicas.push(...rLineas.data);
      }
      const lineaEconomicaPorId = new Map(lineasEconomicas.map((linea) => [String(linea.id), linea]));
      const pedidosTicketPorId = new Map();
      const cuentasTicket = new Set();
      if (lineasEconomicas.length > 0) {
        const pedidoIds = [...new Set(lineasEconomicas.map((linea) => linea.pedido_id || linea.pedidoId).filter(Boolean))];
        if (pedidoIds.length > 0 && empresaTicketId) {
          const rPedidos = await supabase.from("pedidos_tpv").select("id,cuenta_id").eq("empresa_id", empresaTicketId).eq("local_id", localActivoId).in("id", pedidoIds);
          if (rPedidos.error) {
            console.warn("No se pudo recuperar la cuenta de las ventas históricas:", rPedidos.error);
          } else {
            (rPedidos.data || []).forEach((pedido) => {
              pedidosTicketPorId.set(String(pedido.id), pedido);
              if (pedido.cuenta_id) cuentasTicket.add(String(pedido.cuenta_id));
            });
          }
        }
      }
      const checkoutsTicketPorCuenta = new Map();
      const checkoutIdsTicket = [];
      if (cuentasTicket.size > 0) {
        const rCheckouts = await supabase.from("checkouts").select("id,cuenta_id,estado,completed_at").eq("empresa_id", empresaTicketId).eq("local_id", localActivoId).eq("estado", "COMPLETADO").in("cuenta_id", [...cuentasTicket]).order("completed_at", { ascending: false });
        if (rCheckouts.error) {
          console.warn("No se pudo recuperar el checkout de las ventas históricas:", rCheckouts.error);
        } else {
          (rCheckouts.data || []).forEach((checkout) => {
            const cuentaId = String(checkout.cuenta_id || "");
            if (!cuentaId || checkoutsTicketPorCuenta.has(cuentaId)) return;
            checkoutsTicketPorCuenta.set(cuentaId, checkout);
            checkoutIdsTicket.push(checkout.id);
          });
        }
      }
      const pagosTicketPorCheckout = new Map();
      if (checkoutIdsTicket.length > 0) {
        const rPagos = await supabase.from("pagos").select("checkout_id,medio,estado,importe_objetivo,importe_recibido,cambio_entregado,created_at").eq("empresa_id", empresaTicketId).eq("local_id", localActivoId).in("checkout_id", checkoutIdsTicket).order("created_at", { ascending: false });
        if (rPagos.error) {
          console.warn("No se pudo recuperar el pago de las ventas históricas:", rPagos.error);
        } else {
          (rPagos.data || []).forEach((pago) => {
            const checkoutId = String(pago.checkout_id || "");
            if (!checkoutId) return;
            const lista = pagosTicketPorCheckout.get(checkoutId) || [];
            lista.push(pago);
            pagosTicketPorCheckout.set(checkoutId, lista);
          });
        }
      }
      const ventaFiscalPorCheckout = new Map();
      if (checkoutIdsTicket.length > 0) {
        const rCheckoutVentas = await supabase.from("checkout_ventas").select("checkout_id,venta_fiscal_id,importe_objetivo").eq("empresa_id", empresaTicketId).eq("local_id", localActivoId).in("checkout_id", checkoutIdsTicket);
        if (rCheckoutVentas.error) {
          console.warn("No se pudo recuperar la venta fiscal histórica:", rCheckoutVentas.error);
        } else {
          (rCheckoutVentas.data || []).forEach((fila) => {
            if (fila.checkout_id && !ventaFiscalPorCheckout.has(String(fila.checkout_id))) ventaFiscalPorCheckout.set(String(fila.checkout_id), fila);
          });
        }
      }
      const humanizarMedioPagoTicket = (medio) => {
        const valor = String(medio || "").toUpperCase();
        if (valor === "EFECTIVO") return "Efectivo";
        if (valor === "TARJETA") return "Tarjeta";
        if (valor === "TRANSFERENCIA") return "Transferencia";
        if (["ONLINE", "PAGO_ONLINE", "PAGO ONLINE", "ONLINE_PAYMENT"].includes(valor)) return "Online";
        if (valor === "OTRO") return "Otro";
        return medio || null;
      };
      const datosTicketHistorico = (datos) => {
        const lineaId = datos?.linea_id || datos?.lineaId || null;
        const linea = lineaId ? lineaEconomicaPorId.get(String(lineaId)) : null;
        const pedido = (linea?.pedido_id || linea?.pedidoId) ? pedidosTicketPorId.get(String(linea.pedido_id || linea.pedidoId)) : null;
        // Los movimientos de consumo de A02/F3 conservan el pedido en el payload
        // aunque el snapshot comercial de la línea no esté disponible todavía.
        // Resolver primero por línea y después por pedido evita que el historial
        // caiga en operation_id y muestre una referencia distinta a la del ticket
        // rápido, que usa guardada.cuentaId como identificador canónico.
        const pedidoDirectoId = datos?.pedido_id || datos?.pedidoId || null;
        const pedidoDirecto = pedidoDirectoId ? pedidosTicketPorId.get(String(pedidoDirectoId)) : null;
        const cuentaId = pedido?.cuenta_id || pedidoDirecto?.cuenta_id || datos?.cuenta_id || datos?.cuentaId || null;
        const checkout = cuentaId ? checkoutsTicketPorCuenta.get(String(cuentaId)) : null;
        const checkoutId = checkout?.id || null;
        const pagos = checkoutId ? pagosTicketPorCheckout.get(String(checkoutId)) || [] : [];
        const confirmados = pagos.filter((pago) => ["CONFIRMADO", "REEMBOLSADO"].includes(String(pago.estado || "").toUpperCase()));
        const pagosValidos = confirmados;
        const medios = [...new Set(pagosValidos.map((pago) => String(pago.medio || "").toUpperCase()).filter(Boolean))];
        const pagoEfectivo = pagosValidos.find((pago) => String(pago.medio || "").toUpperCase() === "EFECTIVO") || null;
        const ventaFiscal = checkoutId ? ventaFiscalPorCheckout.get(String(checkoutId)) : null;
        const detallePago = medios.length > 1 ? pagosValidos.reduce((acc, pago) => {
          const medio = String(pago.medio || "").toUpperCase();
          if (medio === "EFECTIVO") acc.efectivo += Number(pago.importe_objetivo) || 0;
          if (medio === "TARJETA") acc.tarjeta += Number(pago.importe_objetivo) || 0;
          if (medio === "TRANSFERENCIA") acc.transferencia += Number(pago.importe_objetivo) || 0;
          if (["ONLINE", "PAGO_ONLINE", "PAGO ONLINE", "ONLINE_PAYMENT"].includes(medio)) acc.online += Number(pago.importe_objetivo) || 0;
          if (medio === "OTRO") acc.otro += Number(pago.importe_objetivo) || 0;
          return acc;
        }, { efectivo: 0, tarjeta: 0, transferencia: 0, online: 0, otro: 0 }) : datos?.detallePago || null;
        const pagoEstado = confirmados.length ? "CONFIRMADO" : pagos.length ? "PENDIENTE" : datos?.medioPago ? "DERIVADO" : "SIN_DATOS";
        return {
          cuentaId,
          checkoutId,
          ventaFiscalId: ventaFiscal?.venta_fiscal_id || null,
          medioPago: pagoEstado === "PENDIENTE" ? null : datos?.medioPago || (medios.length > 1 ? "Mixto" : humanizarMedioPagoTicket(medios[0])) || null,
          detallePago: pagoEstado === "PENDIENTE" ? null : detallePago,
          pagoEstado,
          importeEntregado: datos?.importeEntregado ?? datos?.entregado ?? pagoEfectivo?.importe_recibido ?? null,
          cambioEntregado: datos?.cambioEntregado ?? datos?.cambio ?? pagoEfectivo?.cambio_entregado ?? null,
          importeVenta: ventaFiscal?.importe_objetivo ?? null
        };
      };
      if (typeof setMovimientos === "function") {
        const server = movs.map((m4) => {
          const d2 = m4.datos && typeof m4.datos === "object" ? m4.datos : {};
          const movimientoPM12 = m4;
          const datosPM12 = movimientoPM12.datos || {};
          if (movimientoPM12.tipo === "INVENTARIO_PM12" || datosPM12.origen === "cancelarConteo") {
            return { ...(datosPM12.camposExtra || {}), ...datosPM12, id: datosPM12.movimientoId, operationId: movimientoPM12.operation_id, productoId: movimientoPM12.producto_id, localId: movimientoPM12.local_id, empresaId: movimientoPM12.empresa_id, cantidad: Number(datosPM12.cantidad), _pm07Servidor: true, fecha: fechaHoraLocalINV20(movimientoPM12.created_at)?.fecha || todayISO() };
          }
          const lineaEconomica = d2.linea_id ? lineaEconomicaPorId.get(String(d2.linea_id)) : null;
          const precioEnDatos = d2.ingresoUnitario !== void 0 && d2.ingresoUnitario !== null ? Number(d2.ingresoUnitario) : Number(lineaEconomica?.precio_unitario);
          const baseLinea = d2.baseLinea !== void 0 && d2.baseLinea !== null ? Number(d2.baseLinea) : Number(lineaEconomica?.base);
          const impuestosLinea = d2.impuestosLinea !== void 0 && d2.impuestosLinea !== null ? Number(d2.impuestosLinea) : Number(lineaEconomica?.impuestos);
          const impuestoPctSnapshot = Number(lineaEconomica?.snapshot_comercial?.impuesto_pct);
          const ivaEnDatos = d2.ivaVentaAplicado !== void 0 && d2.ivaVentaAplicado !== null ? Number(d2.ivaVentaAplicado) : Number.isFinite(impuestoPctSnapshot) ? impuestoPctSnapshot : Number.isFinite(baseLinea) && baseLinea !== 0 ? impuestosLinea / baseLinea * 100 : 0;
          const importeLinea = d2.importeLinea !== void 0 && d2.importeLinea !== null ? Number(d2.importeLinea) : Number(lineaEconomica?.total);
          const delta = Number(m4.delta_total) || 0;
          // INV-13 (paso 4): en una venta con receta, el plato deja su venta con todo a cero (bajan sus
          // ingredientes). Cuenta como venta de su cantidad para tickets, resultados y caja, sin mover su stock.
          const ventaConReceta = d2.conReceta === true && (m4.tipo === "VENTA" || m4.tipo === "REVERSO");
          const cantidadMovimiento = ventaConReceta ? (m4.tipo === "VENTA" ? -1 : 1) * (Number(m4.cantidad) || 0) : delta;
          const creado = String(m4.created_at || "");
          const localINV20 = fechaHoraLocalINV20(creado);
          const ticketHistorico = datosTicketHistorico(d2);
          const datosEnriquecidos = {
            ...d2,
            ...(ticketHistorico.cuentaId ? { cuentaId: ticketHistorico.cuentaId } : {}),
            ...(ticketHistorico.checkoutId ? { checkoutId: ticketHistorico.checkoutId } : {}),
            ...(ticketHistorico.ventaFiscalId ? { ventaFiscalId: ticketHistorico.ventaFiscalId, ventaId: ticketHistorico.ventaFiscalId } : ticketHistorico.cuentaId ? { cuentaId: ticketHistorico.cuentaId, ventaId: ticketHistorico.cuentaId } : {}),
            ...(ticketHistorico.medioPago ? { medioPago: ticketHistorico.medioPago } : {}),
            ...(ticketHistorico.detallePago ? { detallePago: ticketHistorico.detallePago } : {}),
            ...(ticketHistorico.pagoEstado ? { pagoEstado: ticketHistorico.pagoEstado } : {}),
            ...(ticketHistorico.pagoEstado === "PENDIENTE" ? { medioPago: null, detallePago: null } : {}),
            ...(ticketHistorico.importeEntregado != null ? { importeEntregado: Number(ticketHistorico.importeEntregado) } : {}),
            ...(ticketHistorico.cambioEntregado != null ? { cambioEntregado: Number(ticketHistorico.cambioEntregado) } : {}),
            ...(ticketHistorico.importeVenta != null ? { importeVenta: Number(ticketHistorico.importeVenta) } : {})
          };
          return {
            id: m4.tipo === "SALIDA_MANUAL" ? d2.movimientoId || `pm07-${m4.id}` : `pm07-${m4.id}`,
            operationId: m4.operation_id,
            ventaId: datosEnriquecidos.ventaId || (m4.tipo === "VENTA" ? m4.operation_id : datosEnriquecidos.anulaVentaId || null),
            anulaVentaId: d2.anulaVentaId || null,
            productoId: m4.producto_id,
            localId: m4.local_id,
            empresaId: m4.empresa_id,
            cantidad: cantidadMovimiento,
            cantidadFisica: Number(m4.cantidad) || Math.abs(delta),
            tipo: m4.tipo === "SALIDA_MANUAL" ? d2.tipoAplicacion : m4.tipo,
            motivo: (m4.tipo === "SALIDA_MANUAL" ? d2.referencia : null) || d2.motivo || m4.tipo,
            referencia: d2.referencia || "PM-07",
            actorNombre: d2.actorNombre || null,
            aprobadoPor: d2.aprobadoPor || null,
            costoUnitario: Number(d2.costoUnitario) || 0,
            ingresoUnitario: Number.isFinite(precioEnDatos) ? precioEnDatos : 0,
            ivaVentaAplicado: Number.isFinite(ivaEnDatos) ? ivaEnDatos : 0,
            medioPago: datosEnriquecidos.medioPago || null,
            detallePago: datosEnriquecidos.detallePago || null,
            pagoEstado: datosEnriquecidos.pagoEstado || null,
            cuentaId: datosEnriquecidos.cuentaId || null,
            checkoutId: datosEnriquecidos.checkoutId || null,
            ventaFiscalId: datosEnriquecidos.ventaFiscalId || null,
            importeEntregado: datosEnriquecidos.importeEntregado ?? null,
            cambioEntregado: datosEnriquecidos.cambioEntregado ?? null,
            reembolso: d2.reembolso !== void 0 && d2.reembolso !== null ? Number(d2.reembolso) || 0 : null,
            medioReembolso: d2.medioReembolso || null,
            datos: lineaEconomica ? { ...datosEnriquecidos, ingresoUnitario: Number.isFinite(precioEnDatos) ? precioEnDatos : 0, ivaVentaAplicado: Number.isFinite(ivaEnDatos) ? ivaEnDatos : 0, baseLinea: Number.isFinite(baseLinea) ? baseLinea : 0, impuestosLinea: Number.isFinite(impuestosLinea) ? impuestosLinea : 0, importeLinea: Number.isFinite(importeLinea) ? importeLinea : 0 } : datosEnriquecidos,
            fecha: d2.fechaOperacion || localINV20?.fecha || todayISO(),
            hora: localINV20?.hora || (/* @__PURE__ */ new Date()).toTimeString().slice(0, 5),
            creadoEn: creado || null,
            afectaStockTotal: delta !== 0,
            afectaStockPisoVenta: Number(m4.delta_piso) !== 0,
            movimientoOriginalId: m4.movimiento_original_id || null,
            ...(ventaConReceta ? { ventaConReceta: true } : {}),
            _pm07Servidor: true
          };
        });
        const idsServidor = new Set(server.map((movimiento) => movimiento.id));
        // INV-10b: el alta con stock inicial deja un movimiento provisional en la pantalla (origen
        // addProducto) y otro definitivo en el servidor (SALDO_INICIAL, del alta o de la apertura).
        // Cuando llega el del servidor, el provisional sobra: si se queda, el Kardex lo cuenta dos veces.
        const conSaldoInicialServidor = new Set(server.filter((movimiento) => movimiento.tipo === "SALDO_INICIAL").map((movimiento) => `${movimiento.localId}|${movimiento.productoId}`));
        const operacionesServidor = new Set(server.map((movimiento) => String(movimiento.operationId || "")).filter(Boolean));
        setMovimientos((prev) => [...server, ...(prev || []).filter((m4) => {
          const mismoContexto = (!empresaId || m4.empresaId === empresaId) && (!localActivoId || m4.localId === localActivoId);
          if (mismoContexto && !m4._pm07Servidor && m4.origen === "addProducto" && conSaldoInicialServidor.has(`${m4.localId}|${m4.productoId}`)) return false;
          // INV-37: lo mismo con la entrada de un albarán o pedido: el provisional (procesarRecepcion) sobra
          // cuando el servidor ya tiene su recepción con el mismo operation_id. Las versiones anteriores lo
          // guardaban sin empresa: basta con que sea del local activo (el servidor solo trae los de esta empresa).
          const mismoLocalRecepcion = (!localActivoId || m4.localId === localActivoId) && (!empresaId || !m4.empresaId || m4.empresaId === empresaId);
          if (mismoLocalRecepcion && !m4._pm07Servidor && m4.origen === "procesarRecepcion" && operacionesServidor.has(String(m4.operationId || ""))) return false;
          return !mismoContexto || (!m4._pm07Servidor && !idsServidor.has(m4.id));
        })]);
      }
      return { ok: true, stocks: stocks.length, movimientos: movs.length, movimientosCortados: movs.length >= TOPE_LECTURA_MOVIMIENTOS };
    }

    // El mismo tope que usa sincronizarStockPm07 por dentro (la prueba inv17b comprueba que coinciden).
    return { crearMotorStock, sincronizarStockPm07, TOPE_LECTURA_MOVIMIENTOS: 1e3 };
  }
  root.__inventarioCrearMotorStock = crear;
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  function crear(obtenerCliente) {
    async function ejecutar(nombre, args) {
      try {
        var cliente = await obtenerCliente();
        if (!cliente || typeof cliente.rpc !== 'function') throw new Error('motor_atomico_no_disponible');
        var r = await cliente.rpc(nombre, args);
        if (r.error) throw r.error;
        if (!r.data || r.data.ok !== true || !r.data.conteo) throw new Error('respuesta_atomica_invalida');
        return r.data;
      } catch (e) {
        return { ok: false, codigo: e && e.message || 'confirmacion_atomica_pendiente', error: 'No se confirmó la operación completa. Conserva el conteo y reintenta; se recuperará la misma intención.', ajustados: 0, traspasados: [] };
      }
    }
    function intencion(conteo) {
      var copia = {};
      Object.keys(conteo).sort().forEach(function (key) {
        if (!/^(ajustes|cancel|reversos|_pm12)/.test(key)) copia[key] = conteo[key];
      });
      return copia;
    }
    function esEspacial(conteo, bases) {
      return conteo && conteo.modeloStock === 'ESPACIOS' &&
        Array.isArray(conteo.espaciosIds) && conteo.espaciosIds.length > 0 &&
        Array.isArray(bases) && bases.length > 0 &&
        bases.every(function (base) { return base && base.productoId && base.espacioId; });
    }
    return {
      aplicar: function (conteo, plan, bases, permiso, operationId) {
        var documento = intencion(conteo);
        if (esEspacial(conteo, bases)) {
          documento.modeloStock = 'ESPACIOS';
          documento.espaciosIds = Array.from(new Set(conteo.espaciosIds.map(String)));
          documento.items = (conteo.items || []).map(function (item) {
            var base = bases.find(function (candidate) { return candidate.productoId === item.productoId && candidate.espacioId === item.espacioId; });
            return base ? Object.assign({}, item, {
              espacioId: base.espacioId,
              conteo: base.conteo,
              cantidadBase: base.cantidadBase,
              revisionBase: base.revisionBase || null
            }) : item;
          });
          return ejecutar('pm12_confirmar_ajuste_stock_espacios', {
            p_operation_id: operationId,
            p_empresa_id: permiso.empresaId,
            p_local_id: permiso.localId,
            p_intencion: documento,
            p_bases: bases.map(function (base) {
              return {
                productoId: base.productoId,
                espacioId: base.espacioId,
                conteo: base.conteo,
                cantidadBase: base.cantidadBase,
                revisionBase: base.revisionBase || null
              };
            })
          });
        }
        documento.items = (conteo.items || []).map(function (item) {
          var base = bases.find(function (b) { return b.productoId === item.productoId; });
          return base ? Object.assign({}, item, { conteo: base.conteo }) : item;
        });
        return ejecutar('pm12_confirmar_ajuste_stock', { p_operation_id: operationId, p_empresa_id: permiso.empresaId, p_local_id: permiso.localId,
          p_intencion: Object.assign(documento, { ajustesPendientesRevision: conteo.ajustesPendientesRevision === true }), p_plan: plan, p_bases: bases });
      },
      cancelar: function (conteo, cancelacion, permiso) {
        var noAplicado = !conteo || (conteo.ajustesAplicados !== true && !conteo.ajustesOperationId);
        if (noAplicado) {
          return ejecutar('pm12_cancelar_conteo', {
            p_empresa_id: permiso.empresaId,
            p_local_id: permiso.localId,
            p_conteo_id: conteo && conteo.id,
            p_cancelacion: cancelacion
          });
        }
        if (conteo && conteo.modeloStock === 'ESPACIOS' && Array.isArray(conteo.espaciosIds) && conteo.espaciosIds.length > 0) {
          return ejecutar('pm12_cancelar_conteo_stock_espacios', {
            p_empresa_id: permiso.empresaId,
            p_local_id: permiso.localId,
            p_conteo: intencion(conteo),
            p_cancelacion: cancelacion
          });
        }
        return ejecutar('pm12_cancelar_conteo_stock', { p_empresa_id: permiso.empresaId, p_local_id: permiso.localId, p_conteo: conteo, p_cancelacion: cancelacion });
      }
    };
  }
  root.__pm12StockAtomico = crear(function () {
    if (typeof root.getSupabaseClient !== 'function') throw new Error('motor_atomico_no_disponible');
    return root.getSupabaseClient();
  });
  root.__pm12CrearStockAtomico = crear;
})(typeof window !== 'undefined' ? window : globalThis);

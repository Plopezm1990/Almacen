import fs from 'node:fs';
import vm from 'node:vm';
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs'; // INV-31: el motor de stock vive en su propio archivo

const source = fuenteConMotorINV31(fs.readFileSync('fuente.js','utf8'));
const migration = fs.readFileSync('supabase/migrations/20260905105500_pm09_conciliacion_caja.sql','utf8');

function check(name, ok) {
  console.log(`PM09_P10_${name}=${ok ? 1 : 0}`);
  if (!ok) process.exitCode = 1;
}

check('HELPER_REVERSO_UNICO', (source.match(/function esReversoVentaCajaPM09\(/g)||[]).length === 1);
check('HELPER_RESUMEN_UNICO', (source.match(/function resumenMediosVentaCajaPM09\(/g)||[]).length === 1);
check('CAJA_SEPARA_VENTAS_Y_REVERSOS', source.includes('resumenVentasCaja.ventas.Efectivo') && source.includes('resumenVentasCaja.reversos.Efectivo'));
check('CAJA_DEVOLUCION_NO_DUPLICA', source.includes('DEVOLUCION_CLIENTE no entra aquí porque su reembolso'));
check('CAJA_SNAPSHOT_PM09', source.includes('pm09Caja: {') && source.includes('efectivoOtros') && source.includes('efectivoReversosCliente'));
check('CAJA_LOCAL_APLICA_REVERSO', source.includes('efectivoBase + ajustesVentaEfectivo + efectos'));
check('CAJA_ESPERADO_UI_CONCILIADO', source.includes('efectivoBase + ajustesVentaEfectivo + netoCaja'));
check('CAJA_UI_MUESTRA_TRES_COMPONENTES', source.includes('anulaciones venta ${eurAP3A(ajustesVentaEfectivo)}'));
check('CAJA_ONLINE_SEPARADO', source.includes('Online: 0') && source.includes('clasificarMedioPagoPM09') && source.includes('PAGO_ONLINE'));
check('CAJA_MIXTO_CONSERVA_TODOS_MEDIOS', source.includes('detallePago.online') && source.includes('detallePago.otro'));
check('CAJA_PENDIENTE_NO_CONFIRMADO', source.includes('pagoEstado === "PENDIENTE"') && source.includes('const pagosValidos = confirmados'));
check('CAJA_ALCANCE_SESION_EXPLICITO', source.includes('ventasFueraSesion') && source.includes('data-arqueo-conciliacion-alcance'));
check('CAJA_UI_ESTADOS_HONESTOS', source.includes('Comprobado: —') && source.includes('Diferencia: —') && source.includes('Estado: ${alcanceMedios'));

// Los movimientos sincronizados sin sesión siguen apareciendo en el resumen
// informativo del día cuando llega el esperado del servidor.
const inicioResumen = source.indexOf('function resumenMediosVentaCajaPM09(');
const finResumen = source.indexOf('function escaparHtmlResguardoPM08(', inicioResumen);
const resumenReal = vm.runInNewContext(`${source.slice(inicioResumen, finResumen)}; resumenMediosVentaCajaPM09`, {
  clasificarMedioPagoPM09: (medio) => medio === 'Tarjeta' ? 'Tarjeta' : null,
  redondearDineroPM08: (importe) => Math.round((importe + Number.EPSILON) * 100) / 100,
  esVenta: (mov) => mov.tipo === 'VENTA',
  esReversoVentaCajaPM09: () => false
});
const movimientosSinSesion = [
  { tipo: 'VENTA', fecha: '2026-12-11', medioPago: 'Tarjeta', cantidad: 1, ingresoUnitario: .99, ivaVentaAplicado: 0 },
  { tipo: 'VENTA', fecha: '2026-12-11', medioPago: 'Tarjeta', cantidad: 1, ingresoUnitario: .99, ivaVentaAplicado: 0 }
];
const resumenDia = resumenReal(movimientosSinSesion, '2026-12-11');
const resumenSesion = resumenReal(movimientosSinSesion, '2026-12-11', 'sesion-a2');
check('CAJA_TARJETA_DIA_VISIBLE_CON_SESION', resumenDia.neto.Tarjeta === 1.98 && resumenSesion.neto.Tarjeta === 0 && resumenSesion.ventasSinSesion === 2
  && source.includes('const resumenVentasCajaDia = sessionIdServidor ? resumenMediosVentaCajaPM09(movimientos, fecha) : resumenVentasCaja;')
  && source.includes('(resumenVentasCajaDia.neto[k] || 0) + (porMedioOtrosDia[k] || 0)'));

check('SQL_HELPER_SERVIDOR', migration.includes('private.pm09_resumen_caja_ventas'));
check('SQL_FECHA_UTC_EXPLICITA', migration.includes("timezone('UTC',m.created_at)::date=p_fecha"));
check('SQL_SOLO_VENTA_REVERSO', migration.includes("m.tipo in ('VENTA','REVERSO')"));
check('SQL_MIXTO_EFECTIVO', migration.includes("medio='MIXTO' then mixto_efectivo"));
check('SQL_MIXTO_TARJETA', migration.includes("medio='MIXTO' then mixto_tarjeta"));
check('SQL_PM09_RECALCULA_VENTAS', migration.includes('v_ventas_efectivo :=') && migration.includes('v_base := private.pm08_validar_dinero(v_ventas_efectivo+v_efectivo_otros'));
check('SQL_REVERSO_RESTA_ESPERADO', migration.includes('v_base+v_reversos_efectivo+v_efectos'));
check('SQL_COMPAT_PM08', migration.includes('Compatibilidad estricta con PM08'));
check('SQL_DEVOLUCION_NO_DUPLICA', migration.includes('sus reembolsos ya viven en caja_operaciones'));

// Modelo numérico del contrato de Caja.
function bruto(q, net, iva) { return Math.round((Math.abs(q)*Math.abs(net)*(1+iva/100)+Number.EPSILON)*100)/100; }
function resumenModelo(movs) {
  const ventas={Efectivo:0,Tarjeta:0,Transferencia:0,Online:0,Otro:0};
  const reversos={Efectivo:0,Tarjeta:0,Transferencia:0,Online:0,Otro:0};
  for (const m of movs) {
    if (!['VENTA','REVERSO'].includes(m.tipo)) continue;
    const dest=m.tipo==='VENTA'?ventas:reversos;
    const sign=m.tipo==='VENTA'?1:-1;
    if (m.medioPago==='Mixto') {
      dest.Efectivo += sign*(m.detallePago?.efectivo||0);
      dest.Tarjeta += sign*(m.detallePago?.tarjeta||0);
      dest.Transferencia += sign*(m.detallePago?.transferencia||0);
      dest.Online += sign*(m.detallePago?.online||0);
      dest.Otro += sign*(m.detallePago?.otro||0);
    } else {
      dest[m.medioPago] += sign*bruto(m.cantidad,m.ingresoUnitario,m.ivaVentaAplicado);
    }
  }
  return {ventas,reversos};
}
const movs=[
  {tipo:'VENTA',cantidad:2,ingresoUnitario:5.4545454545,ivaVentaAplicado:10,medioPago:'Efectivo'},
  {tipo:'REVERSO',cantidad:2,ingresoUnitario:-5.4545454545,ivaVentaAplicado:10,medioPago:'Efectivo'},
  {tipo:'VENTA',cantidad:1,ingresoUnitario:5.4545454545,ivaVentaAplicado:10,medioPago:'Tarjeta'},
  {tipo:'VENTA',cantidad:1,ingresoUnitario:5.4545454545,ivaVentaAplicado:10,medioPago:'Transferencia'},
  {tipo:'VENTA',cantidad:1,ingresoUnitario:5.4545454545,ivaVentaAplicado:10,medioPago:'Online'},
  {tipo:'VENTA',cantidad:2,ingresoUnitario:5.4545454545,ivaVentaAplicado:10,medioPago:'Mixto',detallePago:{efectivo:5,tarjeta:7,transferencia:2,online:3,otro:1}},
  {tipo:'DEVOLUCION_CLIENTE',cantidad:1,ingresoUnitario:-5.4545454545,ivaVentaAplicado:10,medioPago:'Efectivo'}
];
const r=resumenModelo(movs);
check('MODELO_VENTAS_EFECTIVO_17', Math.abs(r.ventas.Efectivo-17)<1e-9);
check('MODELO_REVERSO_EFECTIVO_M12', Math.abs(r.reversos.Efectivo+12)<1e-9);
check('MODELO_TARJETA_13', Math.abs(r.ventas.Tarjeta-13)<1e-9);
check('MODELO_TRANSFERENCIA_8', Math.abs(r.ventas.Transferencia-8)<1e-9);
check('MODELO_ONLINE_9', Math.abs(r.ventas.Online-9)<1e-9);
check('MODELO_OTRO_1', Math.abs(r.ventas.Otro-1)<1e-9);
const efectivoOtros=0;
const efectosCaja=-3; // reembolso efectivo -4 + entrada 2 - retirada 1
const esperado=Math.round((r.ventas.Efectivo+efectivoOtros+r.reversos.Efectivo+efectosCaja+Number.EPSILON)*100)/100;
check('MODELO_ESPERADO_2', Math.abs(esperado-2)<1e-9);

if (process.exitCode) throw new Error('PM09_P10_CAJA_CONTRACT_FAIL');
console.log('PM09_P10_CAJA_CONTRACT_OK=1');

# Clasificación de diferencias QA<->producción y generador del SQL por bloques.
import json,re,subprocess,sys,collections
D='/tmp/claude-0/s/355538038446/scratchpad/igual/'
OUT=sys.argv[1] if len(sys.argv)>1 else D+'bloques/'
P=json.load(open(D+'prod_cat.json'));Q=json.load(open(D+'qa_cat.json'))
PF={f['sig']:f['def'] for f in json.load(open(D+'prod_funcs.json'))}
QF={f['sig']:f['def'] for f in json.load(open(D+'qa_funcs.json'))}
DIF=json.load(open(D+'dif_prod_qa.json'))
FA={'P':{x['sig']:x['acl'] for x in P['func_acl']},'Q':{x['sig']:x['acl'] for x in Q['func_acl']}}
def s(sig): return sig if sig.split('(')[0].count('.') else 'public.'+sig
def base(sig): return sig.split('(')[0].split('.')[-1]

# ---------- herramientas de QA: se quedan sólo en QA ----------
def es_herramienta_qa(sig):
    n=base(sig)
    return (n.startswith('abc_qa_') or n.startswith('abc_simular_') or n.endswith('_qa') or n=='qa_ping'
            or n in ('obtener_contexto_operativo_p1_qa_anterior','pm05_scope_almacen_kv'))
# ---------- funciones que existen en los dos y difieren: quién gana ----------
GANA_QA=['abc_cerrar_cuenta_pagada','abc_completar_venta_rapida','abc_confirmar_cierre_provisional',
 'abc_ensayar_cierre_sesion_caja','abc_finalizar_cierre_sesion_caja','abc_iniciar_cobro','abc_enviar_pedido',
 'abc_asignar_producto_estacion','abc_c05_guard_documento','abc_a10_procesar_transiciones_linea',
 'abc_calcular_linea_tpv','pm06_total_factura']
GANA_PROD=['obtener_estado_instalacion','registrar_encargo','registrar_venta_stock','registrar_venta_stock_carrito',
 'trasladar_stock_entre_locales','trasladar_stock_interno','revertir_venta_stock','registrar_entrada_stock',
 'la_rol','la_tiene_empresa','la_tiene_local','pm07_validar_cantidad','pm08_bloquear_operation_id','pm08_validar_dinero',
 'pm08_validar_operation_id','g1_claim_operation_id','pm14_total_encargo','registrar_pago_encargo','revertir_pago_encargo',
 'registrar_auditoria','abc_c07d_estado_cuenta','rls_auto_enable','registrar_devolucion_venta_pm09']
FUSION=['abc_catalogo_guardar_productos','abc_reabrir_cierre_provisional']
LEGADO_PROD=['anular_venta_tpv','descontar_stock','descontar_stock_carrito']  # sólo ejecutables por postgres
def fusion(sig):
    d=QF[sig]
    if base(sig)=='abc_catalogo_guardar_productos':
        a="update public.almacen_kv set value=v_kv_nuevo, updated_at=now() where key='productos';"
        assert d.count(a)==1; d=d.replace(a,"update public.almacen_kv set value=v_kv_nuevo, updated_at=now() where key='productos' and empresa_id=p_empresa_id;")
    if base(sig)=='abc_reabrir_cierre_provisional':
        a="private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CAJA_OPERAR')"
        assert d.count(a)==1; d=d.replace(a,"private.abc_tiene_capacidad(p_empresa_id,p_local_id,'ABC_CIERRE_REABRIR')")
    return d

F=DIF['funciones']
distintas=F['distintas']; comentarios=F['solo_comentarios']
cls=collections.OrderedDict()
for sig in distintas:
    n=base(sig)
    if n in FUSION: cls[sig]='FUSION'
    elif n in GANA_QA: cls[sig]='QA'
    elif n in GANA_PROD: cls[sig]='PROD'
    else: raise SystemExit('sin clasificar '+sig)
for sig in F['solo_qa']: cls[sig]='SOLO_QA_HERRAMIENTA' if es_herramienta_qa(sig) else 'SOLO_QA_A_PROD'
for sig in F['solo_prod']: cls[sig]='LEGADO_RETIRAR' if base(sig) in LEGADO_PROD else 'SOLO_PROD_A_QA'
for sig in comentarios: cls[sig]='COMENTARIOS'

def acl_func(sig,acl):
    out=[f"revoke all on function {s(sig)} from public, anon, authenticated, service_role;"]
    for it in re.findall(r'([^,{}=]*)=([A-Za-z*]*)/',acl or ''):
        r,p=it
        if 'X' in p and r not in ('postgres',''): out.append(f"grant execute on function {s(sig)} to {r};")
        if 'X' in p and r=='': out.append(f"grant execute on function {s(sig)} to public;")
    return out
PRIV={'r':'select','a':'insert','w':'update','d':'delete','D':'truncate','x':'references','t':'trigger','m':'maintain'}
def acl_rel(name,acl,kind='table'):
    out=[f"revoke all on {name} from anon, authenticated, service_role;"]
    for r,p in re.findall(r'([^,{}=]*)=([A-Za-z*]*)/',acl or ''):
        if r in ('postgres',''): continue
        ps=[PRIV[c] for c in p if c in PRIV]
        if ps: out.append(f"grant {', '.join(ps)} on {name} to {r};")
    return out
def inter_acl(a,b):
    pa=dict(re.findall(r'([^,{}=]*)=([A-Za-z*]*)/',a or '')); pb=dict(re.findall(r'([^,{}=]*)=([A-Za-z*]*)/',b or ''))
    r={k:''.join(c for c in pa[k] if c in pb[k]) for k in pa if k in pb}
    return '{'+','.join(f"{k}={v}/postgres" for k,v in r.items() if v)+'}'
def tab(C,n): return {t['schema']+'.'+t['name']:t for t in C['tables']}[n]
def pol(C):return {f"{x['schema']}.{x['table']}.{x['name']}":x for x in C['policies']}
def pol_sql(k,x):
    sc,tb=x['schema'],x['table']
    r=f"create policy \"{x['name']}\" on {sc}.{tb} as {x['permissive'].lower()} for {x['cmd'].lower()} to {', '.join(x['roles'])}"
    if x['qual']: r+=f" using ({x['qual']})"
    if x['check']: r+=f" with check ({x['check']})"
    return f"drop policy if exists \"{x['name']}\" on {sc}.{tb};\n"+r+";"
def trg(C): return {x['table']+'.'+x['name']:x for x in C['triggers']}
def dump_tablas(db,tablas):
    a=['pg_dump','-h','/tmp','-p','54329','-U','postgres','-s','--no-owner','-d',db]
    for t in tablas: a+=['-t',t]
    o=subprocess.run(a,capture_output=True,text=True,check=True).stdout
    o='\n'.join(l for l in o.splitlines() if not l.startswith('\\') and not l.startswith('SELECT pg_catalog.set_config'))
    return o
def funcs(sigs,src):
    out=[]
    for sig in sigs:
        d=fusion(sig) if cls.get(sig)=='FUSION' else (QF if src=='Q' else PF)[sig]
        out.append(d.rstrip()+';\n'); out+=acl_func(sig,FA[src].get(sig) or FA['Q'].get(sig)); out.append('')
    return out
HDR=lambda t,dest:[f"-- {t}",f"-- Destino: {dest}. Generado desde las definiciones vivas (no editar a mano).",
 "-- Ensayado en copias locales; NO se ha aplicado ni en QA ni en producción.","begin;","set local check_function_bodies = off;",""]

NONE_ACL='{=X/postgres,postgres=X/postgres}'
def inter_f(sig):
    a=FA['P'].get(sig) or NONE_ACL; b=FA['Q'].get(sig) or NONE_ACL
    pa=dict(re.findall(r'([^,{}=]*)=([A-Za-z*]*)/',a)); pb=dict(re.findall(r'([^,{}=]*)=([A-Za-z*]*)/',b))
    return '{'+','.join(f"{k}=X/postgres" for k in pa if k in pb and 'X' in pa[k] and 'X' in pb[k])+'}'
def cols_add(tabla,col):
    c=[x for x in tab(Q,tabla)['cols'] if x['n']==col][0]
    r=f"alter table {tabla} add column if not exists {col} {c['t']}"
    if c['id']=='a': r+=" generated always as identity"
    elif c['id']=='d': r+=" generated by default as identity"
    if c['def']: r+=f" default {c['def']}"
    if c['nn']: r+=" not null"
    return r+";"
def con(C,tabla,n):
    c=[x for x in tab(C,tabla)['cons'] if x['n']==n][0]
    return f"alter table {tabla} add constraint {n} {c['def']};"
def idx_def(C,tabla,n):
    return [i for i in tab(C,tabla)['idx'] if re.search(r'INDEX '+re.escape(n)+' ON',i)][0]+';'
def trg_sql(C,k):
    x=trg(C)[k]; return f"drop trigger if exists {x['name']} on {x['table']};\n{x['def']};"
def emit(nombre,titulo,destino,pre,fsigs,src,post,desc):
    L=[f"-- {titulo}",f"-- Destino: {destino}.",*[f"-- {d}" for d in desc],
       "-- Generado desde las definiciones vivas de QA y producción (2026-12-12). Ensayado sólo en copias locales:",
       "-- NO se ha aplicado ni en QA ni en producción. Aplicar sólo con autorización expresa.",
       "begin;","set local check_function_bodies = off;",""]
    L+=pre+([""] if pre else [])
    for sig in fsigs:
        d=fusion(sig) if cls.get(sig)=='FUSION' else (QF if src=='Q' else PF)[sig]
        L.append(d.rstrip()+';'); 
        if cls.get(sig)!='COMENTARIOS': L+=acl_func(sig,inter_f(sig) if sig in FA['P'] and sig in FA['Q'] else (FA[src].get(sig)))
        L.append('')
    L+=post+["","commit;",""]
    open(OUT+nombre+'.sql','w').write('\n'.join(L))
    return nombre
import os; os.makedirs(OUT,exist_ok=True)
SQ=F['solo_qa']; QAF=lambda *ns:[x for x in SQ if base(x) in ns]
TPV_NUEVAS=QAF('abc_a10_producto_requiere_preparacion','abc_a10_requiere_preparacion','abc_a10_validar_rutas_envio','abc_puede_leer_caja','abc_c04_guard_movimiento_post_conteo','abc_obtener_conteo_cierre','abc_confirmar_cierre_provisional_v2','abc_tarifa_horario_vigente','abc_b10_payload_sin_datos_tarjeta')
PQ=pol(Q);PP=pol(P);TQ0={t['schema']+'.'+t['name']:t for t in Q['tables']}
bl=[]
# B1 ---------------------------------------------------------------
pre=[cols_add('public.abc_c05_documentos_emitidos','session_id'),
     cols_add('public.catalogo_tpv_productos','requiere_preparacion'),
     cols_add('public.abc_c11_conciliaciones_documentales','revision'),
     "alter table public.catalogo_tpv_tarifa_precios alter column precio_unitario type numeric(24,8);"]
post=[con(Q,'public.abc_c05_documentos_emitidos','abc_c05_documento_session_fk'),
      "alter table public.pagos drop constraint abc_pago_medio;", con(Q,'public.pagos','abc_pago_medio'),
      *[con(Q,t,n) for t,n in [('public.abc_eventos','abc_b10_evento_payload_sin_tarjeta_ck'),('public.efectos_pendientes','abc_b10_efecto_payload_sin_tarjeta_ck'),('public.pago_intentos','abc_b10_pago_intento_snapshot_sin_tarjeta_ck'),('public.reembolsos','abc_b10_reembolso_snapshot_sin_tarjeta_ck')]],
      idx_def(Q,'public.abc_c05_documentos_emitidos','abc_c05_documento_session_idx'),
      idx_def(Q,'public.abc_c11_conciliaciones_documentales','abc_c11_conciliacion_documento_revision_idx'),
      idx_def(Q,'public.abc_c11_conciliaciones_documentales','abc_c11_conciliacion_revision_uq'),
      idx_def(Q,'public.catalogo_tpv_productos','abc_catalogo_preparacion_idx'),
      trg_sql(Q,'public.caja_operaciones.abc_f5_c04_guard_movimiento_post_conteo'),
      *[pol_sql(k,PQ[k]) for k in ['public.arqueos_caja.pm08_arqueos_select','public.arqueos_caja_anulaciones.pm08_arqueos_anulaciones_select','public.caja_cierres.abc_caja_cierre_select','public.caja_conteos.abc_caja_conteo_select','public.caja_operaciones.pm08_caja_select']]]
b1f=TPV_NUEVAS+[x for x in distintas if cls[x] in('QA','FUSION')]
bl.append(emit('B1_tpv_caja_a_produccion','B1 · TPV y caja (de QA a producción)','producción',pre,b1f,'Q',post,
  ['Arreglos F5 de caja, F1-06 (venta rápida sin cocina), BIZUM, cocina a10c, conteo de cierre, tarifas por horario,',
   'bloqueo de datos de tarjeta (b10) y lectura de caja por capacidad. Incluye 2 fusiones (catálogo y reabrir cierre).']))
# B2 ---------------------------------------------------------------
TABLAS_NUEVAS=['private.abc_b07_cuentas_comerciales','private.abc_b07_proveedores','public.abc_b07_eventos_proveedor','public.abc_b09_operaciones','public.abc_b09_liquidaciones','public.abc_b09_liquidacion_lineas','public.abc_b09_disputas','public.abc_fiscal_qr_documentos','public.abc_vales_regalo','public.pm12_conteo_cierres']
b2f=[x for x in SQ if cls[x]=='SOLO_QA_A_PROD' and x not in TPV_NUEVAS]
pre=[cols_add('public.empresas','tipo_negocio'),"","-- tablas nuevas (volcado de la estructura de QA)",dump_tablas('qa_copia',TABLAS_NUEVAS)]
post=[con(Q,'public.empresas','abc_empresa_tipo_negocio'),
      con(Q,'public.auditoria_registro','auditoria_registro_actor_user_id_fkey').replace(';',' not valid;'),
      'alter table public.auditoria_registro validate constraint auditoria_registro_actor_user_id_fkey;',
      con(Q,'public.perfiles','pm11_perfiles_empleado_no_vacio'),con(Q,'public.perfiles','pm11_perfiles_empleado_fk'),
      idx_def(Q,'public.perfiles','pm11_perfiles_empleado_unico'),
      idx_def(Q,'public.catalogo_tpv_grupos_opciones','abc_grupo_opciones_nombre_uq'),
      idx_def(Q,'public.catalogo_tpv_opciones','abc_opcion_nombre_uq'),
      idx_def(Q,'public.almacen_kv','almacen_kv_empresa_local_idx'),
      idx_def(Q,'public.auditoria_registro','auditoria_empresa_local_idx'),
      idx_def(Q,'public.auditoria_registro','idx_auditoria_registro_actor_user_id'),
      idx_def(Q,'public.stock_operaciones','pm08_stock_operaciones_ref_reverso'),
      *[trg_sql(Q,k) for k in ['public.membresias_usuario.pm11_membresias_vinculo_guard','public.perfiles.pm11_perfiles_guard_sensible','public.perfiles.pm11_perfiles_vinculo_guard']],
      *[f"drop policy if exists \"{k.split('.',2)[2]}\" on public.prefiltros_candidatos;" for k in PP if k.startswith('public.prefiltros_candidatos.prefiltros - ')],
      pol_sql('x',PQ['public.prefiltros_candidatos.prefiltros_candidatos_select_gestion']),
      pol_sql('x',PQ['public.membresias_usuario.membresia_propia_select']),
      "drop policy if exists pm11_empleados_select_gestion on public.empleados;",
      pol_sql('x',PQ['public.empleados.pm13_empleados_select_consulta'])]
for t in TABLAS_NUEVAS: post+=acl_rel(t,TQ0[t]['acl'])
bl.append(emit('B2_funciones_nuevas_a_produccion','B2 · Funciones nuevas (de QA a producción)','producción',pre,b2f,'Q',post,
  ['Proveedores de pago (b07), liquidaciones y disputas (b09), vales regalo, QR fiscal, ticket por correo,',
   'grupos de opciones, tipo de negocio, plano de sala, conteo de cierres (pm12) y vínculos de empleados (pm11).']))
# B3 ---------------------------------------------------------------
b3f=[x for x in distintas if cls[x] in ('PROD','FUSION')]+[x for x in F['solo_prod'] if cls[x]=='SOLO_PROD_A_QA']
pre=["-- movimientos_stock.id: de secuencia a identidad, como en producción",
 "alter table public.movimientos_stock alter column id drop default;",
 "drop sequence if exists public.movimientos_stock_id_seq;",
 "do $$ declare v bigint; begin select coalesce(max(id),0)+1 into v from public.movimientos_stock;",
 "  execute format('alter table public.movimientos_stock alter column id add generated by default as identity (start with %s)',v); end $$;"]
post=[*[con(P,t,n).replace(';',' not valid;') for t,n in [('public.movimientos_stock','movimientos_stock_actor_user_id_fkey'),('public.stock_operaciones','stock_operaciones_actor_user_id_fkey')]],
 *[f"alter table {t} validate constraint {n};" for t,n in [('public.movimientos_stock','movimientos_stock_actor_user_id_fkey'),('public.stock_operaciones','stock_operaciones_actor_user_id_fkey')]],
 con(P,'public.membresias_usuario','pm12_prod_membresia_empresa'),con(P,'public.membresias_usuario','pm12_prod_membresia_local'),
 "drop index if exists public.membresias_usuario_uniq;", idx_def(P,'public.membresias_usuario','pm12_prod_membresia_scope'),
 *[idx_def(P,t,n) for t,n in [('public.auditoria_registro','idx_auditoria_creado'),('public.fichajes_registro','idx_fichajes_fecha'),('public.locales','idx_locales_empresa_id'),('public.movimientos_registro','idx_movimientos_fecha'),('public.prefiltro_limites','prefiltro_limites_actualizado_en_idx'),('public.suscripciones_push','suscripciones_push_local_id_idx')]],
 "grant usage on schema public to anon;"]
bl.append(emit('B3_base_reforzada_a_qa','B3 · Funciones base reforzadas (de producción a QA)','QA',pre,b3f,'P',post,
  ['Producción tiene versiones más seguras de las funciones base (permisos, stock, encargos, auditoría):',
   'QA las recibe. También claves ajenas a auth.users, índices y la identidad de movimientos_stock.']))
# B4 ---------------------------------------------------------------
post=["alter index public.pm07_mov_stock_scope rename to pm12_prod_mov_stock_scope;",
 "alter index public.pm07_un_reverso_por_movimiento rename to pm12_prod_un_reverso_por_movimiento;",
 "alter index public.idx_suscripciones_push_user_id rename to suscripciones_push_user_id_idx;",
 "alter table public.prefiltro_limites rename constraint prefiltro_limites_clave_check to prefiltro_limites_clave_formato;",
 "alter table public.prefiltro_limites rename constraint prefiltro_limites_intentos_check to prefiltro_limites_intentos_positivos;",
 "alter policy pm07_movimientos_select on public.movimientos_stock rename to pm12_prod_movimientos_select;",
 "alter policy pm07_operaciones_select on public.stock_operaciones rename to pm12_prod_operaciones_select;",
 "alter policy pm07_stock_select on public.stock_ubicacion rename to pm12_prod_stock_select;"]
bl.append(emit('B4_nombres_en_qa','B4 · Mismos objetos con distinto nombre (se renombran en QA)','QA',[],[],'Q',post,['Sólo cambia el nombre; producción no se toca.']))
# B5 ---------------------------------------------------------------
TQ={t['schema']+'.'+t['name']:t for t in Q['tables']};TP={t['schema']+'.'+t['name']:t for t in P['tables']}
post=[]
for t,_,_ in DIF['permisos_tabla_distintos']:
    acl=TQ[t]['acl'] if t in('public.prefiltros_candidatos','public.membresias_usuario') else inter_acl(TP[t]['acl'],TQ[t]['acl'])
    post+=acl_rel(t,acl)
vP=[v for v in P['views'] if v['name']=='stock_estado'][0]; vQ=[v for v in Q['views'] if v['name']=='stock_estado'][0]
post+=acl_rel('public.stock_estado',inter_acl(vP['acl'],vQ['acl']))
post+=['','-- permisos de funciones que difieren: se deja la intersección (en la práctica, se quita service_role donde producción no lo tiene)']
for sig in DIF['permisos_funcion']['distintos']:
    post+=acl_func(sig,inter_f(sig))
bl.append(emit('B5_permisos_tablas_ambos','B5 · Permisos de tablas (en los dos)','QA y producción',[],[],'Q',post,
  ['Regla: cada rol se queda sólo con los permisos que tiene en los dos entornos (lo más restrictivo),',
   'salvo prefiltros_candidatos y membresias_usuario, que siguen a QA porque van con B2 (pm11).']))
# B6 ---------------------------------------------------------------
bl.append(emit('B6_comentarios_a_produccion','B6 · Sólo comentarios (opcional, de QA a producción)','producción',[],comentarios,'Q',[],
  ['110 funciones con el mismo código y distintos comentarios. No cambia ningún comportamiento.']))
# B7 ---------------------------------------------------------------
post=[f"drop function if exists {s(x)};" for x in F['solo_prod'] if cls[x]=='LEGADO_RETIRAR']
bl.append(emit('B7_retirar_legado_produccion','B7 · Retirar funciones antiguas sin uso (opcional, producción)','producción',[],[],'P',post,
  ['anular_venta_tpv, descontar_stock y descontar_stock_carrito: sólo puede ejecutarlas postgres, no están en el repo','ni las usa la app.']))
json.dump(cls,open(D+'clasificacion_funciones.json','w'),indent=1,ensure_ascii=False)
print(bl, collections.Counter(cls.values()))

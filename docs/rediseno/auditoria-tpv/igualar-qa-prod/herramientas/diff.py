import json,re,collections
D='/tmp/claude-0/s/355538038446/scratchpad/igual/'
import sys
A,B=sys.argv[1],sys.argv[2]
P=json.load(open(D+A+'_cat.json')); Q=json.load(open(D+B+'_cat.json'))
def norm(s): return re.sub(r'\s+','',re.sub(r'--[^\n]*','',s or ''))
out=collections.OrderedDict()
def cmp(name, keyf, valf, a, b):
    A={keyf(x):valf(x) for x in (a or [])}; B={keyf(x):valf(x) for x in (b or [])}
    r={'solo_prod':sorted(set(A)-set(B)),'solo_qa':sorted(set(B)-set(A)),'distintos':sorted(k for k in set(A)&set(B) if A[k]!=B[k])}
    out[name]=r
cmp('extensiones',lambda x:x['name'],lambda x:(x['version'],x['schema']),P['extensions'],Q['extensions'])
cmp('enums',lambda x:x['schema']+'.'+x['name'],lambda x:x['labels'],P['enums'],Q['enums'])
cmp('compuestos',lambda x:x['schema']+'.'+x['name'],lambda x:x['cols'],P['composites'],Q['composites'])
cmp('dominios',lambda x:x['schema']+'.'+x['name'],lambda x:x,P['domains'],Q['domains'])
cmp('secuencias',lambda x:x['schema']+'.'+x['name'],lambda x:(x['type'],x['inc'],x['owned']),P['sequences'],Q['sequences'])
cmp('tablas',lambda x:x['schema']+'.'+x['name'],lambda x:1,P['tables'],Q['tables'])
T=lambda c:{t['schema']+'.'+t['name']:t for t in c['tables']}
PT,QT=T(P),T(Q)
cols=[];cons=[];idx=[];rls=[];acl=[]
for k in sorted(set(PT)&set(QT)):
    a,b=PT[k],QT[k]
    ca={c['n']:(c['t'],c['nn'],c['def'],c['id'],c['gen']) for c in a['cols']}; cb={c['n']:(c['t'],c['nn'],c['def'],c['id'],c['gen']) for c in b['cols']}
    for n in sorted(set(ca)|set(cb)):
        if ca.get(n)!=cb.get(n): cols.append((k,n,ca.get(n),cb.get(n)))
    ka={x['n']:x['def'] for x in a['cons'] or []}; kb={x['n']:x['def'] for x in b['cons'] or []}
    for n in sorted(set(ka)|set(kb)):
        if ka.get(n)!=kb.get(n): cons.append((k,n,ka.get(n),kb.get(n)))
    ia=set(a['idx'] or []); ib=set(b['idx'] or [])
    for i in sorted(ia^ib): idx.append((k,'prod' if i in ia else 'qa',i))
    if (a['rls'],a['force_rls'])!=(b['rls'],b['force_rls']): rls.append((k,a['rls'],b['rls']))
    if a['acl']!=b['acl']: acl.append((k,a['acl'],b['acl']))
out['columnas_distintas']=cols; out['restricciones_distintas']=cons; out['indices_distintos']=idx; out['rls_distinto']=rls; out['permisos_tabla_distintos']=acl
cmp('vistas',lambda x:x['schema']+'.'+x['name'],lambda x:(norm(x['def']),x['acl']),P['views'],Q['views'])
cmp('disparadores',lambda x:x['table']+'.'+x['name'],lambda x:(x['def'],x['enabled']),P['triggers'],Q['triggers'])
cmp('politicas',lambda x:x['schema']+'.'+x['table']+'.'+x['name'],lambda x:(x['permissive'],x['roles'],x['cmd'],norm(x['qual']),norm(x['check'])),P['policies'],Q['policies'])
cmp('permisos_funcion',lambda x:x['sig'],lambda x:(x['acl'],x['owner']),P['func_acl'],Q['func_acl'])
cmp('permisos_esquema',lambda x:x['name'],lambda x:x,P['schema_acl'],Q['schema_acl'])
cmp('permisos_por_defecto',lambda x:(x['role'],x['schema'],x['type']),lambda x:x['acl'],P['default_acl'],Q['default_acl'])
pf={f['sig']:f for f in json.load(open(D+A+'_funcs.json'))}; qf={f['sig']:f for f in json.load(open(D+B+'_funcs.json'))}
out['funciones']={'solo_prod':sorted(set(pf)-set(qf)),'solo_qa':sorted(set(qf)-set(pf)),'distintas':sorted(k for k in set(pf)&set(qf) if norm(pf[k]['def'])!=norm(qf[k]['def'])),'solo_comentarios':sorted(k for k in set(pf)&set(qf) if pf[k]['def']!=qf[k]['def'] and norm(pf[k]['def'])==norm(qf[k]['def'])),'texto_exacto_distinto':sorted(k for k in set(pf)&set(qf) if pf[k]['def']!=qf[k]['def'])}
json.dump(out,open(D+'dif_'+A+'_'+B+'.json','w'),ensure_ascii=False,indent=1,default=str)
for k,v in out.items():
    if isinstance(v,dict): print(k, {a:len(b) for a,b in v.items()})
    else: print(k,len(v))

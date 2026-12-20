import json,sys,re,hashlib
src,dst=sys.argv[1],sys.argv[2]
outer=json.load(open(src))['result']
m=re.search(r'<untrusted-data-[0-9a-f-]+>\n(.*)\n</untrusted-data-',outer,re.S)
rows=json.loads(m.group(1))
val=list(rows[0].values())[0]
json.dump(val,open(dst,'w'),ensure_ascii=False)
if isinstance(val,list):
    bad=[r['sig'] for r in val if hashlib.md5(r['def'].encode()).hexdigest()!=r['md5']]
    print(dst,len(val),'md5 mal:',len(bad))
else: print(dst,list(val))

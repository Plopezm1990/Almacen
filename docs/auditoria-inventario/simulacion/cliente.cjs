// Extrae de fuente.js las funciones reales pedidas y todas sus dependencias de nivel superior.
const fs=require('fs'),vm=require('vm');const acorn=require(process.env.ACORN||'acorn');
const src=fs.readFileSync(require('path').join(__dirname,'../../../fuente.js'),'utf8');
const ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'module',allowReturnOutsideFunction:true});
let body=ast.body; 
const decl=new Map();
const LIN=src.split('\n').slice(0,100900).join('\n').length;function reg(list){for(const n of list){if(n.start<LIN)continue;if(n.type==='FunctionDeclaration'||n.type==='ClassDeclaration')decl.set(n.id.name,n);
 else if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.type==='Identifier')decl.set(d.id.name,n);}}
reg(body); for(const n of body){let f=n.expression&&n.expression.callee; if(f&&f.body&&f.body.body)reg(f.body.body)}
function ids(node,out){if(!node||typeof node!=='object')return;if(Array.isArray(node)){node.forEach(x=>ids(x,out));return}
 if(node.type==='Identifier'){out.add(node.name);return}
 for(const k in node){if(k==='start'||k==='end'||k==='type')continue;
  if(k==='property'&&node.type==='MemberExpression'&&!node.computed)continue;
  if(k==='key'&&node.type==='Property'&&!node.computed)continue; const v=node[k];if(v&&typeof v==='object')ids(v,out)}}
exports.extraer=function(raices,stubs={},globales={}){const usados=new Set(),cola=[...raices];
 while(cola.length){const n=cola.pop();if(n in stubs)continue;const d=decl.get(n);if(!d||usados.has(d))continue;usados.add(d);const s=new Set();ids(d,s);for(const x of s)if(decl.has(x)&&x!=='import_react4'&&!(x in stubs))cola.push(x)}
 const code=[...usados].sort((a,b)=>a.start-b.start).map(d=>src.slice(d.start,d.end)).join('\n');
 const ctx=vm.createContext({btoa,atob,performance,structuredClone,console,setTimeout,clearTimeout,Date,crypto:globalThis.crypto,Intl,URL,TextEncoder,localStorage:{getItem(){return null},setItem(){},removeItem(){}},navigator:{onLine:true},import_react4:{},...stubs,...globales});
 vm.runInContext(code+'\n;globalThis.__x={'+raices.join(',')+'}',ctx,{filename:'fuente-extraida.js'});
 return {...ctx.__x,ctx,lineas:code.split('\n').length}};

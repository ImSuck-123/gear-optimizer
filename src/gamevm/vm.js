/* global BigInt */
const ZERO=BigInt(0),ONE=BigInt(1);
// IL interpreter for NGU Idle game formulas
function makeVM(ir,tables){
  const CTRL=new Set(Object.keys(tables));
  const inst={}; let root=null;
  const isPtr=v=>v&&((typeof v==='object'&&v.__pptr)||(typeof v==='string'&&v.startsWith('<obj')));
  function wrap(raw,cls){return {__c:cls,raw:raw||{},cache:{}}}
  function controller(cls){
    if(!inst[cls]){inst[cls]=wrap(Object.assign({},tables[cls]),cls)}
    return inst[cls];
  }
  function conv(ty,v,parentCls){
    if(typeof ty==='string'){
      switch(ty){
        case 'bool':return v?ONE:ZERO;
        case 'i1':case 'i2':case 'i4':case 'i8':case 'u1':case 'u2':case 'u4':case 'u8':case 'char':
          if(v&&typeof v==='object')v=v.value__; return BigInt(Math.trunc(Number(v)||0));
        case 'f4':return Math.fround(Number(v)||0);
        case 'f8':return Number(v)||0;
        case 'string':return v;
        default:break;
      }
      throw new Error('type '+ty);
    }
    switch(ty[0]){
      case 'enum':return BigInt(v&&typeof v==='object'?(v.value__||0):(v||0));
      case 'cls':{
        const n=ty[1];
        if(n==='Character')return root;
        if(isPtr(v)||v===undefined||v===null){ if(CTRL.has(n))return controller(n); return wrap({},n)}
        return wrap(v,n);
      }
      default:break;
      case 'arr':return {list:1,arr:Array.isArray(v)?v:[],et:ty[1]};
      case 'gen':{
        if(ty[1]==='List`1'){return {list:1,arr:Array.isArray(v)?v:[],et:ty[2][0]}}
        if(ty[1]==='Dictionary`2')return {dict:1,cache:new Map(),kt:ty[2][0],vt:ty[2][1]};
        throw new Error('gen '+ty[1]);
      }
    }
    throw new Error('ty '+JSON.stringify(ty));
  }
  function ldfld(o,f,ty){
    if(o===null||o===undefined)throw new Error('null ref ldfld '+f);
    if(f in o.cache)return o.cache[f];
    let v=o.raw[f];
    if(v===undefined)v=o.raw['<'+f+'>k__BackingField'];
    if(f==='character'&&ty[0]==='cls'&&ty[1]==='Character'){return o.cache[f]=root}
    let r=conv(ty,v);
    if(ty[0]==='gen'&&ty[1]==='Dictionary`2')r.owner=o;
    return o.cache[f]=r;
  }
  const M=ir;
  function call(id,args){
    const m=M[id]; if(!m)throw new Error('no method '+id);
    const loc=new Array(m.locals.length).fill(ZERO).map((_,i)=>{const t=m.locals[i];return (t==='f4'||t==='f8')?0:ZERO});
    const code=m.code; const st=[]; let pc=0;
    const num=x=>typeof x==='bigint'?Number(x):x;
    while(true){
      const [op,a]=code[pc++];
      switch(op){
        case 'nop':break;
        case 'ldarg':st.push(args[a]);break;
        case 'starg':args[a]=st.pop();break;
        case 'ldloc':st.push(loc[a]);break;
        case 'stloc':loc[a]=st.pop();break;
        case 'ldc.i4':case 'ldc.i4.s':st.push(BigInt(a));break;
        case 'ldc.i8':st.push(BigInt(a));break;
        case 'ldc.r4':st.push(Math.fround(a));break;
        case 'ldc.r8':st.push(a);break;
        case 'ldnull':st.push(null);break;
        case 'dup':st.push(st[st.length-1]);break;
        case 'pop':st.pop();break;
        case 'ldfld':{const o=st.pop();st.push(ldfld(o,a.f,a.ty));break}
        case 'stfld':{const v=st.pop();const o=st.pop();o.cache[a.f]=v;break}
        case 'add':case 'sub':case 'mul':case 'div':case 'rem':{
          let b=st.pop(),x=st.pop();
          if(typeof x==='bigint'&&typeof b==='bigint'){
            st.push(op==='add'?x+b:op==='sub'?x-b:op==='mul'?x*b:op==='div'?x/b:x%b);
          }else{x=num(x);b=num(b);
            st.push(op==='add'?x+b:op==='sub'?x-b:op==='mul'?x*b:op==='div'?x/b:x%b);}
          break}
        case 'and':{const b=st.pop(),x=st.pop();st.push(x&b);break}
        case 'or':{const b=st.pop(),x=st.pop();st.push(x|b);break}
        case 'neg':{const x=st.pop();st.push(-x);break}
        case 'conv.i8':case 'conv.i4':case 'conv.i':{const x=st.pop();
          let r=typeof x==='bigint'?x:BigInt(Math.trunc(Number.isFinite(x)?x:0));
          st.push(op==='conv.i4'?BigInt.asIntN(32,r):r);break}
        case 'conv.r4':st.push(Math.fround(num(st.pop())));break;
        case 'conv.r8':st.push(num(st.pop()));break;
        case 'br':case 'br.s':pc=a;break;
        case 'brfalse.s':case 'brfalse':{const x=st.pop();if(!x)pc=a;break}
        case 'brtrue.s':case 'brtrue':{const x=st.pop();if(x)pc=a;break}
        case 'beq.s':case 'beq':{const b=st.pop(),x=st.pop();if(num(x)===num(b))pc=a;break}
        case 'bne.un.s':case 'bne.un':{const b=st.pop(),x=st.pop();if(num(x)!==num(b))pc=a;break}
        case 'bge.s':case 'bge':{const b=st.pop(),x=st.pop();if(num(x)>=num(b))pc=a;break}
        case 'bgt.s':case 'bgt':{const b=st.pop(),x=st.pop();if(num(x)>num(b))pc=a;break}
        case 'ble.s':case 'ble':{const b=st.pop(),x=st.pop();if(num(x)<=num(b))pc=a;break}
        case 'blt.s':case 'blt':{const b=st.pop(),x=st.pop();if(num(x)<num(b))pc=a;break}
        case 'bge.un.s':case 'bge.un':{const b=st.pop(),x=st.pop();if(!(num(x)<num(b)))pc=a;break}
        case 'bgt.un.s':case 'bgt.un':{const b=st.pop(),x=st.pop();if(!(num(x)<=num(b)))pc=a;break}
        case 'ble.un.s':case 'ble.un':{const b=st.pop(),x=st.pop();if(!(num(x)>num(b)))pc=a;break}
        case 'blt.un.s':case 'blt.un':{const b=st.pop(),x=st.pop();if(!(num(x)>=num(b)))pc=a;break}
        case 'ceq':{const b=st.pop(),x=st.pop();st.push(num(x)===num(b)?ONE:ZERO);break}
        case 'cgt':case 'cgt.un':{const b=st.pop(),x=st.pop();st.push(num(x)>num(b)?ONE:ZERO);break}
        case 'clt':case 'clt.un':{const b=st.pop(),x=st.pop();st.push(num(x)<num(b)?ONE:ZERO);break}
        case 'switch':{const x=Number(st.pop());if(x>=0&&x<a.length)pc=a[x];break}
        case 'ldelem':case 'ldelem.i8':case 'ldelem.i4':case 'ldelem.r4':case 'ldelem.r8':case 'ldelem.u1':case 'ldelem.i1':case 'ldelem.ref':{const i=Number(st.pop()),o=st.pop();st.push(conv(o.et,o.arr[i]));break}
        case 'ret':return m.retvoid?undefined:st.pop();
        case 'call':case 'callvirt':{
          if(a.m!==undefined){
            const n=a.np+(a.hasthis?1:0); const as=st.splice(st.length-n,n);
            const r=call(String(a.m),as); if(!a.retvoid)st.push(r); break;
          }
          const r=a.r, n=r.np+(r.hasthis?1:0); const as=st.splice(st.length-n,n);
          const res=native(r,as); if(!r.retvoid)st.push(res); break;
        }
        default:throw new Error('op '+op+' in '+m.cls+'.'+m.name);
      }
    }
  }
  function native(r,as){
    const n=r.name,c=r.cls;
    if(n==='get_Item'){
      const o=as[0];
      if(o.list){const i=Number(as[1]);const v=o.arr[i];
        if(v===undefined&&i>=o.arr.length&&false)throw new Error('oob');
        return conv(o.et,v)}
      if(o.dict){const k=as[1];const key=String(k);
        if(!o.cache.has(key)){
          const ow=o.owner;
          const sb=call(IDS.specBonus,[ow,k]); o.cache.set(key,call(IDS.getBonusFactor,[ow,sb,k]));}
        return o.cache.get(key)}
    }
    if(c==='Convert'&&n==='ToInt64'){const x=as[0];return typeof x==='bigint'?x:BigInt(Math.trunc(Number.isFinite(x)?x:0))}
    if(c==='Single'&&n==='IsNaN')return Number.isNaN(as[0])?ONE:ZERO;
    if(c==='Single'&&n==='IsInfinity')return (as[0]===Infinity||as[0]===-Infinity)?ONE:ZERO;
    if(n==='get_Count'&&as[0].list)return BigInt(as[0].arr.length);
    if(c==='Mathf'||c==='Math'){
      const x=Number(as[0]);
      switch(n){
        case 'Pow':return c==='Math'?Math.pow(x,Number(as[1])):Math.fround(Math.pow(x,Number(as[1])));
        case 'Floor':return Math.floor(x);
        case 'CeilToInt':return BigInt(Math.ceil(x));
        case 'FloorToInt':return BigInt(Math.floor(x));
        case 'Min':return typeof as[0]==='bigint'?(as[0]<as[1]?as[0]:as[1]):Math.min(x,Number(as[1]));
        case 'Log10':return Math.fround(Math.log10(x));
        case 'Log':return as.length>1?Math.log(x)/Math.log(Number(as[1])):Math.log(x);
        case 'Sqrt':return Math.fround(Math.sqrt(x));
        case 'Max':return typeof as[0]==='bigint'?(as[0]>as[1]?as[0]:as[1]):Math.max(x,Number(as[1]));
        default:break;
      }
    }
    throw new Error('native '+c+'.'+n);
  }
  const IDS={};
  for(const [id,m] of Object.entries(M)){ if(m.cls==='InventoryController'&&(m.name==='specBonus'||m.name==='getBonusFactor'))IDS[m.name]=id}
  return {
    setRoot(raw){root=wrap(raw,'Character');for(const k in inst)delete inst[k];return root},
    controller,call,
    find(cls,name,np){for(const [id,m] of Object.entries(M))if(m.cls===cls&&m.name===name&&(np===undefined||m.np===np))return id;throw new Error('nf '+cls+name)},
    root:()=>root,
  };
}
export default makeVM;

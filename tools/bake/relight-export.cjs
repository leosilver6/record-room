const OUT=process.argv[3];
const {chromium}=require('playwright'),fs=require('fs');const {spawn}=require('child_process');
(async()=>{const sv=spawn('python3',['-m','http.server','4199','-d',process.argv[2]],{stdio:'ignore'});await new Promise(r=>setTimeout(r,800));
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({viewport:{width:430,height:860}});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://127.0.0.1:4199/?bake=export',{timeout:200000}).catch(e=>console.log(e.message));await p.waitForFunction(()=>document.body.classList.contains('ready')&&window.__rrBake,null,{timeout:300000});
const info=JSON.parse(fs.readFileSync(__dirname+'/../../public/bake/bake.json'));
const r=await p.evaluate(async info=>{const d=window.__rrDev,B=window.__rrBake,T=d.THREE,S=new Set(info.static);const snap=B.snapshot(d.scene,d.R);snap.forEach((s,i)=>{if(!S.has(i))s.moved=true});
for(const r of d.R)if(r.face)r.mesh.visible=false; /* the two face-out sleeves come and go: their shadows are drawn live */ const x=await B.run(d,snap);const all=B.roomMeshes(d.scene,d.R);
const vis=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true};
const rest=[],leaves={pos:[],uv:[]};all.forEach((o,i)=>{if(S.has(i)||!vis(o))return;const m=[].concat(o.material)[0],g=o.geometry.index?o.geometry.toNonIndexed():o.geometry;const q=g.clone().applyMatrix4(o.matrixWorld);q.computeBoundingBox();
 const leaf=m.alphaTest>0;rest.push({i,type:o.geometry.type,name:o.name,n:g.attributes.position.count,min:q.boundingBox.min.toArray().map(v=>+v.toFixed(1)),max:q.boundingBox.max.toArray().map(v=>+v.toFixed(1)),tr:m.transparent,op:m.opacity,tm:m.transmission,leaf,pos:(m.transparent||m.transmission>0)?null:Array.from(q.attributes.position.array).map(v=>+v.toFixed(3)),uv:leaf?Array.from(q.attributes.uv.array).map(v=>+v.toFixed(4)):null})});
const lt=all.find(o=>[].concat(o.material)[0].alphaTest>0).material.map.image.toDataURL();
let bin='';for(let i=0;i<x.glb.length;i+=32768)bin+=String.fromCharCode.apply(null,x.glb.subarray(i,i+32768));return{meta:x.meta,glb:btoa(bin),rest,lt}},info);
fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(OUT+'/room.glb',Buffer.from(r.glb,'base64'));fs.writeFileSync(OUT+'/meta.json',JSON.stringify(r.meta));fs.writeFileSync(OUT+'/rest.json',JSON.stringify(r.rest));
// still pieces that cast shadows but get no bake; the arm, the sliding bookend and the Polaroids move, so they leave none
fs.writeFileSync(OUT+'/keep.json',JSON.stringify(r.rest.filter(o=>!o.leaf&&o.pos&&!(o.i===5||o.i===6||(o.i>=68&&o.i<=77)||(o.i>=143&&o.i<=145))).map(o=>o.i)));fs.writeFileSync(OUT+'/leaf.png',Buffer.from(r.lt.split(',')[1],'base64'));
console.log(JSON.stringify(r.meta.static)===JSON.stringify(info.static),r.meta.fingerprint,r.meta.keys);for(const o of r.rest)console.log(o.i,o.type,o.name,o.n,o.min+'',o.max+'',o.tr?'T'+o.op:'',o.tm||'',o.leaf?'LEAF':'');
await b.close();sv.kill();})();

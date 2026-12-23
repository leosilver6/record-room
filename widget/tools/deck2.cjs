const L=require('./lib.cjs'),fs=require('fs');(async()=>{const out='dk2';fs.mkdirSync(out,{recursive:true});const ONLY=process.argv.slice(2);
const p=await L.open(600,600);await p.evaluate(()=>{const T=__T;T.lid.visible=false;T.DECOR.traverse(o=>o.visible=false);T.film.uniforms.v.value=0;T.renderer.toneMappingExposure*=1.9;T.sheenMat.opacity=.16;
 window.top_=(cx,cz,half)=>{cam(cx,205,cz,cx,20,cz-.001,2*Math.atan(half/183)*180/Math.PI,[0,0,-1])}});
const all=ONLY.length?ONLY:await p.evaluate(()=>__T.R.map(r=>r.id));
for(const id of all)p.save(await p.evaluate(id=>{const T=__T,w=T.platterW,r=disc(id);r.side=1;const m=T.discM.material;T.armPivot.visible=false;T.sheen.visible=false;T.discM.material=[m[0],m[2],m[1]];T.discM.rotation.y=Math.PI/2;top_(w.x,w.z,15.2*T.discM.scale.x);const d=shoot(1);T.discM.material=m;r.side=0;return d},id),out+'/b-'+id+'.jpg');
const th=await p.evaluate(()=>{const T=__T,o={rest:T.ARM_REST};for(const [n,id] of [['12','rum'],['10','spb'],['7','imm']])o[n]=T.armPlay(T.R.find(r=>r.id===id));return o});console.log(th);
// arm alone at rest, pivot in the middle of the picture; the shine alone, the 12 inch disc filling the picture
for(const k of ['arm','sheen'])for(const bg of ['000000','ffffff'])p.save(await p.evaluate(([k,bg])=>{const T=__T,w=T.platterW;disc('rum');T.armPivot.visible=T.sheen.visible=true;T.discM.visible=false;const keep=new Set();(k==='arm'?T.armPivot:T.sheen).traverse(o=>keep.add(o));const vis=[];T.setArm(T.ARM_REST,T.ARM_DOWN);
 T.scene.traverse(o=>{if((o.isMesh||o.isInstancedMesh||o.isLine)&&!keep.has(o)){vis.push(o);o.layers.set(5)}});const b=T.scene.background;T.scene.background=new T.THREE.Color('#'+bg);T.scene.updateMatrixWorld(true);const pv=T.armPivot.getWorldPosition(new T.THREE.Vector3());window.__pv=[pv.x-w.x,pv.z-w.z];
 k==='arm'?top_(pv.x,pv.z,27):top_(w.x,w.z,15.2);const d=shoot(1,'image/png');T.scene.background=b;for(const o of vis)o.layers.set(0);T.discM.visible=true;return d},[k,bg]),out+'/'+k+'-'+bg+'.png');
console.log(await p.evaluate(()=>window.__pv));await p.done();
const q=await L.open(1368,912);await q.evaluate(()=>{const T=__T;T.lid.visible=false;T.DECOR.traverse(o=>o.visible=false);T.film.uniforms.v.value=0;T.renderer.toneMappingExposure*=1.9;disc('rum');T.discG.visible=false;T.armPivot.visible=false});
q.save(await q.evaluate(()=>{const w=__T.platterW;cam(w.x+5,205,w.z-1,w.x+5,20,w.z-1.001,2*Math.atan(19/183)*180/Math.PI,[0,0,-1]);return shoot(.9)}),out+'/deck-wide.jpg');await q.done()})()

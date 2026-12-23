const L=require('./lib.cjs'),fs=require('fs');(async()=>{const [,,out,...ids]=process.argv;fs.mkdirSync(out,{recursive:true});const p=await L.open(600,600);
await p.evaluate(()=>{const T=__T;T.lid.visible=false;T.DECOR.visible=false;T.film.uniforms.v.value=0;T.renderer.toneMappingExposure*=1.9;T.sheenMat.opacity=.16;
 const w=T.platterW;window.top_=(cx,cz,half)=>{const h=205-22;cam(cx,205,cz,cx,20,cz-.001,2*Math.atan(half/h)*180/Math.PI,[0,0,-1])};
 // base: the deck with nothing on it
 T.DECOR.traverse(o=>o.visible=false)});
const F=[3,4.5,21.5];  // centre x, z offset from the platter centre, half width of the picture
const base=await p.evaluate(F=>{const T=__T,w=T.platterW;disc('rum');T.discG.visible=false;T.armPivot.visible=false;top_(w.x+F[0],w.z+F[1],F[2]);return shoot(.9)},F);p.save(base,out+'/deck.jpg');
const all=ids.length?ids:await p.evaluate(()=>__T.R.map(r=>r.id));
for(const id of all)p.save(await p.evaluate(id=>{const T=__T,w=T.platterW,r=disc(id);T.armPivot.visible=false;T.sheen.visible=false;T.discM.rotation.y=Math.PI/2;top_(w.x,w.z,15.2*T.discM.scale.x);const d=shoot(1);T.sheen.visible=true;T.armPivot.visible=true;return d},id),out+'/disc-'+id+'.jpg');
// arm and shine, for the three record sizes, over black and over white
for(const [n,id] of [['12','rum'],['10','spb'],['7','imm']])for(const bg of ['000000','ffffff'])p.save(await p.evaluate(([id,bg,F])=>{const T=__T,w=T.platterW;disc(id);T.discM.visible=false;const vis=[];const keep=new Set();T.armPivot.traverse(o=>keep.add(o));T.sheen.traverse(o=>keep.add(o));
 T.scene.traverse(o=>{if((o.isMesh||o.isInstancedMesh||o.isLine)&&!keep.has(o)&&o.visible){vis.push(o);o.layers.set(5)}});const b=T.scene.background;T.scene.background=new T.THREE.Color('#'+bg);top_(w.x+F[0],w.z+F[1],F[2]);const d=shoot(1,'image/png');T.scene.background=b;for(const o of vis)o.layers.set(0);T.discM.visible=true;return d},[id,bg,F]),out+'/arm-'+n+'-'+bg+'.png');
p.save(await p.evaluate(F=>{const T=__T,w=T.platterW;disc('bew');T.discM.rotation.y=Math.PI/2;T.armPivot.visible=true;top_(w.x+F[0],w.z+F[1],F[2]);return shoot(.9)},F),out+'/ref.jpg');
await p.done()})()

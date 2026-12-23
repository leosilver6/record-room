const L=require('./lib.cjs'),fs=require('fs');(async()=>{const [,,light,out,...ids]=process.argv;fs.mkdirSync(out,{recursive:true});const p=await L.open(1026,750,'',light);
await p.evaluate(()=>{window.face=id=>{const T=__T,R=T.R,r=R.find(x=>x.id===id);const im=r.img;r.img=null;r.pal=r.lab=null;T.refreshCover(r);
 for(const o of R){o.face=null;o.mesh.scale.x=1;o.mesh.rotation.set(0,0,o.lean||0)}r.face=T.FACE_SLOTS.reduce((a,b)=>Math.abs(b.tilt)>=0&&b.x>a.x?b:a);T.restack();T.facePose(r);T.snugEnd();r.img=im;r.lab=null;disc(id);T.faceShade();return r}});
const all=ids.length?ids:await p.evaluate(()=>__T.R.map(r=>r.id));
for(const id of all){p.save(await p.evaluate(([id,l])=>{const T=__T;face(id);T.film.uniforms.v.value=.2;T.renderer.toneMappingExposure=window.__e||(window.__e=T.renderer.toneMappingExposure*(l==='evening'?1.35:1.5));cam(-24,60,178,0,43,8,34);return shoot(.86)},[id,light]),out+'/'+id+'.jpg')}
await p.done()})()

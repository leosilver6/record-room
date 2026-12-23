const {chromium}=require('playwright'),fs=require('fs'),http=require('http'),path=require('path');
const D='/home/user/rr-shoot/dist',T={'.js':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css'};
exports.open=async(w,h,q='',light='daylight')=>{
 const s=http.createServer((r,o)=>{let f=path.join(D,decodeURIComponent(r.url.split('?')[0]));if(f.endsWith('/'))f+='index.html';fs.readFile(f,(e,b)=>{if(e){o.writeHead(404);return o.end()}o.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream'});o.end(b)})}).listen(0);
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const c=await b.newContext({viewport:{width:w,height:h},serviceWorkers:'block'});const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message));
 await p.route(u=>!u.href.startsWith('http://127.0.0.1'),r=>r.abort());
 await p.addInitScript(l=>{localStorage.setItem('rr-lighting',l);const f=window.requestAnimationFrame.bind(window);window.__stop=false;window.requestAnimationFrame=g=>{if(window.__stop)return 0;return f(g)};},light);
 await p.goto('http://127.0.0.1:'+s.address().port+'/?'+q);await p.waitForFunction(()=>document.body.classList.contains('ready'),null,{timeout:300000});
 await p.evaluate(()=>{window.__stop=true;const T=window.__T,{THREE,R}=T;T.bokeh.enabled=false;T.film.uniforms.g.value=0;
  for(const r of R)if(r.face){r.img=null;r.pal=null;r.lab=null;T.refreshCover(r);}
  window.shoot=(q=.9,type='image/jpeg')=>{T.scene.updateMatrixWorld(true);T.camera.updateMatrixWorld();T.composer.render();return T.renderer.domElement.toDataURL(type,q)};
  window.disc=id=>{const r=R.find(x=>x.id===id);T.setDisc(r);T.discG.visible=true;T.discG.position.set(T.platterW.x,T.DISC_REST_Y,T.platterW.z);T.discG.rotation.set(0,0,0);T.discM.rotation.set(0,0,0);T.setArm(T.armPlay(r),T.ARM_DOWN);return r};
  window.cam=(x,y,z,lx,ly,lz,fov,up)=>{const c=T.camera;c.fov=fov;c.near=5;c.up.set(...(up||[0,1,0]));c.position.set(x,y,z);c.lookAt(lx,ly,lz);c.updateProjectionMatrix()};});
 p.save=(d,f)=>fs.writeFileSync(f,Buffer.from(d.split(',')[1],'base64'));p.done=async()=>{await b.close();s.close()};return p};

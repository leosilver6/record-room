import json,struct,numpy as np,sys
from PIL import Image,ImageDraw
from scipy import ndimage
# Second half of relight.py: see there. The mix of soft ambient light per mode is AMB; lit places keep the brightness of the maps being replaced.
D=sys.argv[1]+'/light'; OUT=OLD=sys.argv[2].rstrip('/')+'/'; K={}
b=open(OLD+'room.glb','rb').read();n=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+n]);bn=b[28+n:]
def acc(i):
    a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];c={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];t={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}[a['componentType']]
    o=v.get('byteOffset',0)+a.get('byteOffset',0);return np.frombuffer(bn,t,a['count']*c,o).reshape(-1,c)
S=2048; cov=Image.new('L',(S,S)); dr=ImageDraw.Draw(cov); cloth=np.zeros((S,S),bool); PX=np.zeros((S,S),np.float32); PY=PX.copy(); PZ=PX.copy()
for m in j['meshes']:
    p=m['primitives'][0]; P=acc(p['attributes']['POSITION']);N=acc(p['attributes']['NORMAL']);U=acc(p['attributes']['TEXCOORD_1'])*S;I=acc(p['indices']).ravel().reshape(-1,3)
    for t in I:
        dr.polygon([tuple(x) for x in U[t]],fill=255)
        q=P[t]; c=q.mean(0)
        if abs(abs(c[0])-34.5)<6.95 and c[2]>42.6 and c[2]<43 and 15.8<c[1]<42.7 and N[t].mean(0)[2]>.5:
            im=Image.new('1',(S,S)); 
            x0,y0=np.floor(U[t].min(0)).astype(int)-1; x1,y1=np.ceil(U[t].max(0)).astype(int)+2
            im=Image.new('1',(int(x1-x0),int(y1-y0))); ImageDraw.Draw(im).polygon([(float(a-x0),float(b-y0)) for a,b in U[t]],fill=1,outline=1); k=np.array(im)
            A=np.c_[U[t],np.ones(3)]
            if abs(np.linalg.det(A))<1e-6: continue
            M=np.linalg.solve(A,q); yy,xx=np.mgrid[y0:y1,x0:x1]; W=np.stack([xx+.5,yy+.5,np.ones_like(xx)],-1)@M
            sl=(slice(y0,y1),slice(x0,x1)); cloth[sl]|=k; PX[sl][k]=W[...,0][k]; PY[sl][k]=W[...,1][k]
cov=np.array(cov)>0
print('cloth texels',cloth.sum(),'covered',cov.mean())
lab=None
def lin(a): return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def enc(a): return np.where(a<=.0031308,a*12.92,1.055*np.power(np.clip(a,0,None),1/2.4)-.055)
info=json.load(open(OLD+'bake.json'))
def atrous(a,mask,lab):
    # masked blur that never crosses from one piece of the map to another and keeps shadow edges
    for step,sig in ((1,.5),(1,.35),(2,.22),(4,.14)):
        L=np.log(a.mean(-1)+.01); ac=np.zeros_like(a);w=np.zeros(mask.shape,np.float32)
        for dy in (-1,0,1):
            for dx in (-1,0,1):
                s=(dy*step,dx*step); g=(.5 if dy else 1)*(.5 if dx else 1)
                k=g*(np.roll(lab,s,(0,1))==lab)*mask*np.exp(-((np.roll(L,s,(0,1))-L)/sig)**2)
                ac+=np.roll(a,s,(0,1))*k[...,None]; w+=k
        a=np.where(mask[...,None],ac/np.maximum(w,1e-6)[...,None],a)
    # the outermost texels of a piece are only partly covered, so their light is patchy (beads along thin edges): even them out along the rim
    rim=mask.copy()
    for s in ((1,0),(-1,0),(0,1),(0,-1)): rim&=(np.roll(lab,s,(0,1))==lab)
    rim=mask&~rim; y,x=np.nonzero(rim); lr=np.where(rim,lab,-1)
    for step in (1,2,3,1,2,3,5,1,2,4):
        ac=a[y,x].copy(); w=np.ones(len(y),np.float32)
        for dy in (-1,0,1):
            for dx in (-1,0,1):
                if not (dy or dx): continue
                yy=(y+dy*step)%S; xx=(x+dx*step)%S; k=lr[yy,xx]==lr[y,x]; ac+=a[yy,xx]*k[:,None]; w+=k
        a[y,x]=ac/w[:,None]
    return a
def load(n):
    global lab
    a=np.load(D+'/'+n+'.npy').astype(np.float32)[::-1]   # to image rows, top first: glTF v runs down
    if lab is None: lab=ndimage.label(cov)[0]
    return atrous(a*seen[...,None],seen,lab),seen
# texels that sit inside another solid (the plinth's top under the plate) are black and would bleed into the thin visible edge beside them:
# only texels that see some of the room count, and the rest are filled from their nearest neighbour below
seen=np.load(D+'/ambient.npy').astype(np.float32)[::-1].mean(-1)>.004
amb,m0=load('ambient')
# old: P['lights'] tints
TINT={'daylight':(.93,.97,1.06),'evening':(1.2,1,.8),'sun':(1.12,1,.86),'studio':(1.07,1,.92)}
AMB={'daylight':.26,'evening':.15,'sun':.2,'studio':.12}; AMB.update(K)
LIFT={'daylight':1.1,'evening':2.6,'sun':1.5,'studio':1.3}
import os; os.makedirs(OUT,exist_ok=True)
d=np.where(cloth)
sx=np.where(PX>0,34.5,-34.5); X=PX-sx; Y=PY-15-14.1
def ring(cx,cy,r,w): q=np.hypot(X-cx,Y-cy); return np.exp(-((q-r)/w)**2),q
sh=np.ones((S,S),np.float32)
edge=np.minimum(6.8-np.abs(X),12.8-np.abs(Y)); sh*=.62+.38*np.clip(edge/1.3,0,1)**.7       # cloth pulled back at the frame
for cy,r in ((-3.6,5.1),(7.2,1.9)):
    rg,q=ring(0,cy,r,.38); sh*=1-.2*rg; sh*=1-.12*np.clip(1-q/r,0,1)**.6*(q<r); rg2,_=ring(0,cy,r+.75,.3); sh*=1+.14*rg2*np.clip(.5+(Y-cy)/r*.5,0,1)   # the drivers, only just showing through
sh=np.where(cloth,sh*1.35,1)
for n in [x for x in TINT if os.path.exists(D+'/'+x+'.npy')]:
    a,m=load(n); f=a+amb*np.array(TINT[n],np.float32)*AMB[n]
    f*=sh[...,None]
    old=lin(np.asarray(Image.open(OLD+'lm-%s.png'%n).convert('RGB'),np.float32)/255)*info['presets'][n]['scale']
    lum=lambda v:v.mean(-1)
    ok=m&(lum(old)>1e-4); r=lum(f)[ok]/lum(old)[ok]; lo=lum(old)[ok]; q=np.percentile(lo,[10,30,50,70,90])
    print(n,'old pct',q.round(4),'new',np.percentile(lum(f)[ok],[10,30,50,70,90]).round(4),'ratio bright',np.median(r[lo>q[3]]).round(3))
    f=f/float(np.median(r[lo>q[3]]))   # lit places keep the brightness they had
    # and the darks open up: soft light from the room, weighted by how much of the room each point sees, that fades out as a place gets lit
    M=float(np.median(lum(f)[ok])); f=f+LIFT[n]*M*(amb/.318)**.7*np.array(TINT[n],np.float32)*np.exp(-lum(f)/(.5*M))[...,None]*(sh[...,None])
    Sx=float(np.percentile(f[m],99.8)); idx=ndimage.distance_transform_edt(~m,return_distances=False,return_indices=True); f=f[idx[0],idx[1]]
    v=enc(np.clip(f/Sx,0,1))*255; Image.fromarray((v+.5).astype(np.uint8)).save(OUT+'/lm-%s.png'%n); info['presets'][n]={'scale':Sx}
info['rev']=info.get('rev',0)+1; json.dump(info,open(OUT+'/bake.json','w'),separators=(',',':'))

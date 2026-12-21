# Relights the room without touching its shape: bakes light onto the existing public/bake/room.glb and its lightmap UVs, with true
# surface colours (so light bounces) and with the leaves, platter, knobs and easel casting shadows. Steps, from the repo root:
#   npx vite build --base ./ --outDir /tmp/exp && node tools/bake/relight-export.cjs /tmp/exp /tmp/relight
#   python tools/bake/relight.py /tmp/relight 2048 64 ambient,daylight,evening,sun,studio     (about 4 minutes each)
#   python tools/bake/relight-finish.py /tmp/relight public/bake     (blur, ambient mix, speaker cloth, PNGs; needs scipy)
import bpy,sys,json,math,os,re,time
import numpy as np
I=sys.argv[1]+'/'; SIZE,SAMPLES,NAMES=int(sys.argv[2]),int(sys.argv[3]),sys.argv[4].split(',')
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=I+'light'
os.makedirs(OUT,exist_ok=True)
src=open(HERE+'/bake_room.py').read()
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=SAMPLES
sc.cycles.use_denoising=False; sc.cycles.max_bounces=6; sc.cycles.diffuse_bounces=5; sc.cycles.transparent_max_bounces=16; sc.cycles.sample_clamp_indirect=4
meta=json.load(open(I+'meta.json'))
bpy.ops.import_scene.gltf(filepath=I+'room.glb')
imgs={}
for o in list(sc.objects):
    k=re.sub(r'[._]\d+$','',o.name)
    if o.type=='MESH' and k!='occ':
        t=[n.image for s in o.material_slots for n in s.material.node_tree.nodes if n.type=='TEX_IMAGE']
        imgs[k]=t[0] if t else None
        bpy.data.objects.remove(o,do_unlink=True)
bpy.ops.import_scene.gltf(filepath=HERE+'/../../public/bake/room.glb')
objs=[o for o in sc.objects if o.type=='MESH' and not o.name.startswith('occ')]
print({k:(v.name if v else None) for k,v in imgs.items()},[ (o.name,[u.name for u in o.data.uv_layers],[c.name for c in o.data.color_attributes]) for o in objs])
def B(v): return (v[0],-v[2],v[1])
bakeimg=bpy.data.images.new('lm',SIZE,SIZE,float_buffer=True)
for o in objs:
    k=re.sub(r'[._]\d+$','',o.name); m=bpy.data.materials.new(k); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear()
    bs=nt.nodes.new('ShaderNodeBsdfDiffuse'); ou=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(bs.outputs[0],ou.inputs[0])
    vc=nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name=o.data.color_attributes[0].name
    mul=nt.nodes.new('ShaderNodeVectorMath'); mul.operation='SCALE'; mul.inputs['Scale'].default_value=4; nt.links.new(vc.outputs[0],mul.inputs[0]); last=mul.outputs[0]
    if imgs.get(k):
        ti=nt.nodes.new('ShaderNodeTexImage'); ti.image=imgs[k]; u=nt.nodes.new('ShaderNodeUVMap'); u.uv_map=o.data.uv_layers[0].name; nt.links.new(u.outputs[0],ti.inputs[0])
        mm=nt.nodes.new('ShaderNodeVectorMath'); mm.operation='MULTIPLY'; nt.links.new(last,mm.inputs[0]); nt.links.new(ti.outputs[0],mm.inputs[1]); last=mm.outputs[0]
    mn=nt.nodes.new('ShaderNodeVectorMath'); mn.operation='MINIMUM'; mn.inputs[1].default_value=(.85,.85,.85); nt.links.new(last,mn.inputs[0]); nt.links.new(mn.outputs[0],bs.inputs[0])
    n=nt.nodes.new('ShaderNodeTexImage'); n.image=bakeimg; u=nt.nodes.new('ShaderNodeUVMap'); u.uv_map=o.data.uv_layers[1].name; nt.links.new(u.outputs[0],n.inputs[0]); nt.nodes.active=n
    o.data.materials.clear(); o.data.materials.append(m); o.data.uv_layers.active=o.data.uv_layers[1]
# still pieces that are not baked but do cast shadows (platter, knobs, easel, leaves); index list chosen from the dump
KEEP=json.load(open(I+'keep.json'))
def occ(name,pos,col,uv=None):
    P=np.array(pos,np.float32).reshape(-1,3); P=np.stack([P[:,0],-P[:,2],P[:,1]],1); n=len(P)
    me=bpy.data.meshes.new(name); me.from_pydata(P.tolist(),[],np.arange(n).reshape(-1,3).tolist())
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); ou=nt.nodes.new('ShaderNodeOutputMaterial'); d=nt.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value=(*col,1)
    if uv:
        l=me.uv_layers.new(name='u'); l.data.foreach_set('uv',np.array(uv,np.float32))
        ti=nt.nodes.new('ShaderNodeTexImage'); ti.image=bpy.data.images.load(I+'leaf.png'); t=nt.nodes.new('ShaderNodeBsdfTransparent'); mx=nt.nodes.new('ShaderNodeMixShader'); nt.links.new(ti.outputs[1],mx.inputs[0]); nt.links.new(t.outputs[0],mx.inputs[1]); nt.links.new(d.outputs[0],mx.inputs[2]); nt.links.new(mx.outputs[0],ou.inputs[0])
    else: nt.links.new(d.outputs[0],ou.inputs[0])
    me.materials.append(m); o=bpy.data.objects.new(name,me); sc.collection.objects.link(o)
for r in json.load(open(I+'rest.json')):
    if r['leaf']: occ('leaf%d'%r['i'],r['pos'],(.08,.17,.04),r['uv'])
    elif r['i'] in KEEP: occ('x%d'%r['i'],r['pos'],(.05,.05,.05))
P={}; ns={'bpy':bpy,'math':math,'sc':sc}
from mathutils import Vector
ns['Vector']=Vector
exec(src[src.index('def B(v)'):src.index('# bake target')],ns)
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active=objs[0]
for name in NAMES:
    t=time.time()
    if name=='ambient': ns['clear_lights'](); ns['world']((1,1,1),(.45,.45,.45),1/math.pi)
    else: ns['setup'](meta['lights'][name])
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=0,use_clear=True)
    a=np.empty(SIZE*SIZE*4,np.float32); bakeimg.pixels.foreach_get(a); np.save(OUT+'/'+name+'.npy',a.reshape(SIZE,SIZE,4)[...,:3].astype(np.float16)); print('baked',name,time.time()-t,flush=True)

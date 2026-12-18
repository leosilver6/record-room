# Bakes Record Room's light and soft shadows into one lightmap per lighting preset.
# Run with the bpy module (pip install bpy):  python tools/bake/bake_room.py <room.glb> <meta.json> <out dir> [size] [samples]
# In:  room.glb and meta.json from the app (?bake=export, see tools/bake/export.cjs).
# Out: <out>/room.glb (the fixed furniture with a second UV set for the lightmap) and <out>/lm-<preset>.png + bake.json.
import bpy, sys, json, math, os
import numpy as np
from mathutils import Vector

glb, meta_p, out = sys.argv[1], sys.argv[2], sys.argv[3]
SIZE = int(sys.argv[4]) if len(sys.argv) > 4 else 2048
SAMPLES = int(sys.argv[5]) if len(sys.argv) > 5 else 96
ONLY = sys.argv[6].split(',') if len(sys.argv) > 6 else None   # rebake just these modes (the UV layout comes out the same)
meta = json.load(open(meta_p))
os.makedirs(out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = False; sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 3
bpy.ops.import_scene.gltf(filepath=glb)
objs = [o for o in sc.objects if o.type == 'MESH' and not o.name.startswith('occ')]
occ = [o for o in sc.objects if o.type == 'MESH' and o.name.startswith('occ')]   # the records at rest: they cast shadows but get no bake
for o in occ:
    o.data.materials.clear(); m = bpy.data.materials.new('occ'); o.data.materials.append(m)
print('meshes', len(objs), 'verts', sum(len(o.data.vertices) for o in objs))

# the app's pieces arrive as loose triangles; weld them so each flat face unwraps as one island (no seams across a wall),
# and shade by angle so boxes stay crisp and knobs stay round
import bmesh
for o in objs:
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002); bm.to_mesh(o.data); bm.free()
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
try: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
except Exception as e: print('smooth by angle failed', e)
print('welded verts', sum(len(o.data.vertices) for o in objs))
# --- lightmap UVs: one shared atlas for every piece ---
for o in objs:
    me = o.data
    lm = me.uv_layers.new(name='lm'); me.uv_layers.active = lm
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0015, area_weight=1.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
bpy.ops.object.mode_set(mode='OBJECT')

# three.js is y-up; Blender's glTF import turns (x, y, z) into (x, -z, y)
def B(v): return Vector((v[0], -v[2], v[1]))

def clear_lights():
    for o in [o for o in sc.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o, do_unlink=True)

def add_light(kind, name, color, energy, pos=None, target=None, **kw):
    L = bpy.data.lights.new(name, kind); L.color = color[:3]; L.energy = energy
    for k, v in kw.items(): setattr(L, k, v)
    o = bpy.data.objects.new(name, L); sc.collection.objects.link(o)
    if pos is not None: o.location = B(pos)
    if target is not None: o.rotation_euler = (B(target) - B(pos)).to_track_quat('-Z', 'Y').to_euler()
    return o

def world(sky, ground, strength):
    w = bpy.data.worlds.get('rr') or bpy.data.worlds.new('rr'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value = -1; mr.inputs[2].default_value = 1
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (*ground[:3], 1); mix.inputs[7].default_value = (*sky[:3], 1)
    bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = strength
    wo = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], mr.inputs[0])
    nt.links.new(mr.outputs[0], mix.inputs[0]); nt.links.new(mix.outputs[2], bg.inputs['Color']); nt.links.new(bg.outputs[0], wo.inputs[0])

def setup(P):
    clear_lights()
    for i, k in enumerate(P['keys']):
        if k['intensity'] <= 0: continue
        add_light('SUN', 'key%d' % i, k['color'], k['intensity'], k['pos'], k['target'], angle=math.radians(1.5 + k.get('radius', 4) * .6))
    f = P['fill']
    if f['intensity'] > 0:
        o = add_light('SUN', 'fill', f['color'], f['intensity'], f['pos'], f['target'], angle=math.radians(25)); o.data.use_shadow = False
    s = P['spot']
    if s['intensity'] > 0:
        # three.js lets this spot fall off slower than real light (decay below 2) and fade out at its distance; match it where it lands
        d = math.dist(s['pos'], s['target']); k = d ** (2 - s.get('decay', 2)) * (max(0.0, 1 - (d / s['distance']) ** 4) ** 2 if s.get('distance') else 1)
        add_light('SPOT', 'spot', s['color'], s['intensity'] * 4 * math.pi * k, s['pos'], s['target'], spot_size=2 * s['angle'], spot_blend=s['penumbra'], shadow_soft_size=8)
    if P.get('lamp'):
        l = P['lamp']; add_light('POINT', 'lamp', l['color'], l['intensity'] * 4 * math.pi, l['pos'], None, shadow_soft_size=16)
    h = P['hemi']   # hemisphere light: irradiance = colour x intensity, so the sky's radiance is that over pi; the room's light probe adds a little
    world(h['sky'], h['ground'], h['intensity'] / math.pi + P.get('env', 0) * .25)

# bake target: one float image shared by every piece
img = bpy.data.images.new('lm', SIZE, SIZE, float_buffer=True)
for o in objs:
    for slot in o.material_slots:
        m = slot.material
        if not m: continue
        m.use_nodes = True; nt = m.node_tree
        n = nt.nodes.get('rr_bake') or nt.nodes.new('ShaderNodeTexImage'); n.name = 'rr_bake'; n.image = img
        uvn = nt.nodes.get('rr_uv') or nt.nodes.new('ShaderNodeUVMap'); uvn.name = 'rr_uv'; uvn.uv_map = 'lm'
        nt.links.new(uvn.outputs[0], n.inputs[0]); nt.nodes.active = n; n.select = True
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]

def dilate(a, mask, n=8):
    # push baked colours outward into the empty gaps so seams never sample black
    a = a.copy(); m = mask.copy()
    for _ in range(n):
        acc = np.zeros_like(a); cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sa = np.roll(a, (dy, dx), (0, 1)); sm = np.roll(m, (dy, dx), (0, 1))
            acc += sa * sm[..., None]; cnt += sm
        fill = (~m) & (cnt > 0); a[fill] = acc[fill] / cnt[fill][..., None]; m = m | fill
    return a

def soften(a, mask, r=2):
    # masked box blur, twice: removes Monte Carlo speckle; the shadows are soft already
    w = mask.astype(np.float32)
    for _ in range(2):
        acc = np.zeros_like(a); cnt = np.zeros_like(w)
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                acc += np.roll(a * w[..., None], (dy, dx), (0, 1)); cnt += np.roll(w, (dy, dx), (0, 1))
        a = np.where(mask[..., None], acc / np.maximum(cnt, 1e-6)[..., None], a)
    return a

info = {'size': SIZE, 'presets': {}}
for name, P in meta['lights'].items():
    if ONLY and name not in ONLY: continue
    setup(P)
    img.pixels.foreach_set(np.zeros(SIZE * SIZE * 4, np.float32))
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6, margin_type='EXTEND', use_clear=True)
    a = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(SIZE, SIZE, 4)
    rgb = a[..., :3]; mask = rgb.max(-1) > 0
    S = float(np.percentile(rgb[mask], 99.7)) if mask.any() else 1.0
    rgb = dilate(soften(rgb, mask) / S, mask)
    # store with the sRGB curve (8 bits hold the darks better); the app decodes it back to linear
    enc = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * np.power(np.clip(rgb, 0, None), 1 / 2.4) - .055)
    out_img = bpy.data.images.new('lm_' + name, SIZE, SIZE, alpha=False)
    px = np.concatenate([np.clip(enc, 0, 1), np.ones((SIZE, SIZE, 1), np.float32)], -1)
    out_img.colorspace_settings.name = 'Non-Color'   # before the pixels: changing it later reloads the empty buffer
    out_img.pixels.foreach_set(px.ravel()); out_img.update()
    out_img.filepath_raw = os.path.join(out, 'lm-%s.png' % name); out_img.file_format = 'PNG'; out_img.save()
    info['presets'][name] = {'scale': S}
    print('baked', name, 'scale', S)

for o in occ: bpy.data.objects.remove(o, do_unlink=True)
# the furniture with both UV sets, no textures (the app keeps its own)
for o in objs:
    for slot in o.material_slots:
        if slot.material:
            nt = slot.material.node_tree
            for n in [n for n in nt.nodes if n.name in ('rr_bake', 'rr_uv')]: nt.nodes.remove(n)
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'room.glb'), export_format='GLB', use_selection=False, export_image_format='NONE', export_texcoords=True, export_normals=True, export_materials='PLACEHOLDER', export_vertex_color='ACTIVE', export_all_vertex_colors=True)
info['presets'] = info['presets'] or {}
info['fingerprint'] = meta['fingerprint']; info['static'] = meta['static']; info['keys'] = meta['keys']
json.dump(info, open(os.path.join(out, 'bake.json'), 'w'))
print('done')

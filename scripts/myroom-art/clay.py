"""SDF clay modelling + isometric Cycles renderer for 예굼방 마이룸 D1 시안."""
import bpy, math, numpy as np
from mathutils import Vector, Matrix
from skimage import measure

# ---------- V7 projection (src/myroom/layout.ts) ----------
SIDE = 1254; OX, OY = 625, 484; DX, DY = 73.5, 42.5
PPU = DX * math.sqrt(2)            # art px per world unit
ZPX = PPU * math.cos(math.asin(1/math.sqrt(3)))
def W(u, v, z=0.0): return Vector((v, u, z))      # tile -> world
def art(u, v, z=0.0): return (OX + (u - v) * DX, OY + (u + v) * DY - z * ZPX)

def hexc(h, a=1.0):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (a,)

# ---------- SDF ----------
A = np.array
def ln(p): return np.sqrt((p * p).sum(-1))
def ell(c, r):
    c, r = A(c, float), A(r, float)
    def f(p):
        q = p - c; k0 = ln(q / r); k1 = ln(q / (r * r)) + 1e-9
        return k0 * (k0 - 1) / k1
    return f
def sph(c, r): return ell(c, (r, r, r))
def cap(a, b, ra, rb=None):
    a, b = A(a, float), A(b, float); rb = ra if rb is None else rb
    def f(p):
        ba = b - a; h = np.clip(((p - a) @ ba) / (ba @ ba), 0, 1)
        return ln(p - a - h[:, None] * ba) - (ra + (rb - ra) * h)
    return f
def chain(pts, rs, k=.02):
    return smin([cap(pts[i], pts[i+1], rs[i], rs[i+1]) for i in range(len(pts) - 1)], k)
def rbox(c, h, r):
    c, h = A(c, float), A(h, float) - r
    def f(p):
        q = np.abs(p - c) - h
        return ln(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r
    return f
def cone(z0, r0, z1, r1, rd, c=(0, 0), sy=1.0):
    def f(p):
        q = np.stack([np.sqrt((p[:, 0]-c[0])**2 + ((p[:, 1]-c[1])/sy)**2), p[:, 2]], -1)
        a, b = A([r0 - rd, z0 + rd]), A([r1 - rd, z1 - rd])
        # 2D polygon distance (0,z0),(r0,z0),(r1,z1),(0,z1)
        P = [A([0, a[1]]), a, b, A([0, b[1]])]
        d = np.full(len(q), 1e9); s = np.ones(len(q))
        inside = np.ones(len(q), bool)
        for i in range(3):
            e = P[i+1] - P[i]; w = q - P[i]; h = np.clip((w @ e) / (e @ e + 1e-12), 0, 1)
            d = np.minimum(d, ln(w - h[:, None] * e))
            inside &= (e[0] * w[:, 1] - e[1] * w[:, 0]) >= 0
        return np.where(inside, -d, d) - rd
    return f
def smin(fs, k=.05):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            e = g(p)
            if k <= 0: d = np.minimum(d, e); continue
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.minimum(d, e) - h * h * k * .25
        return d
    return f
def sub(a, b, k=.03):
    def f(p):
        d, e = a(p), -b(p)
        h = np.maximum(k - np.abs(d - e), 0) / k
        return np.maximum(d, e) + h * h * k * .25
    return f
def inter(a, b): return lambda p: np.maximum(a(p), b(p))
def xf(f, M):
    """Transform an sdf by a rigid 4x4 (mathutils) matrix."""
    I = np.array(M.inverted())
    return lambda p: f(p @ I[:3, :3].T + I[:3, 3])
def grow(f, d): return lambda p: f(p) - d

_cut = {}
def mesh(name, f, lo, hi, res, mat, col=None, smooth=2, key=None):
    """key를 주면 같은 모양을 한 실행 안에서 다시 깎지 않는다."""
    lo, hi = A(lo, float), A(hi, float)
    if key is None or key not in _cut:
        n = np.maximum(((hi - lo) / res).astype(int) + 1, 4)
        ax = [lo[i] + np.arange(n[i]) * res for i in range(3)]
        G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
        d = np.concatenate([f(c) for c in np.array_split(G, max(1, len(G) // 400000))]).reshape(n)
        v, t, _, _ = measure.marching_cubes(d, 0, spacing=(res,) * 3)
        if key is not None: _cut[key] = v, t
    else: v, t = _cut[key]
    me = bpy.data.meshes.new(name)
    me.from_pydata((v + lo).tolist(), [], t[:, ::-1].tolist()); me.update()
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me); me.materials.append(mat)
    (col or bpy.context.scene.collection).objects.link(ob)
    if smooth:
        m = ob.modifiers.new('s', 'SMOOTH'); m.factor = .5; m.iterations = smooth
    return ob

# ---------- materials ----------
def mat(name, color, rough=.58, sss=.0, sheen=.12, coat=0.0, emit=None):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hexc(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = .32
    b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Roughness'].default_value = .5
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .25
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (.12, .05, .035); b.inputs['Subsurface Scale'].default_value = .6
    if emit is not None:
        b.inputs['Emission Color'].default_value = hexc(color); b.inputs['Emission Strength'].default_value = emit
    return m
def spots(m, pts, color, r0, r1, weight=.85, coord='Object'):
    """Airbrushed soft spots (blush) mixed into the base colour, in object space."""
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; N, L = nt.nodes, nt.links
    tc = N.new('ShaderNodeTexCoord'); total = None
    for p in pts:
        d = N.new('ShaderNodeVectorMath'); d.operation = 'DISTANCE'; d.inputs[1].default_value = p
        L.new(tc.outputs[coord], d.inputs[0])
        r = N.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHERSTEP'
        r.inputs['From Min'].default_value = r0; r.inputs['From Max'].default_value = r1
        r.inputs['To Min'].default_value = weight; r.inputs['To Max'].default_value = 0
        L.new(d.outputs['Value'], r.inputs['Value'])
        if total is None: total = r.outputs[0]
        else:
            a = N.new('ShaderNodeMath'); a.operation = 'ADD'; a.use_clamp = True
            L.new(total, a.inputs[0]); L.new(r.outputs[0], a.inputs[1]); total = a.outputs[0]
    mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'
    mx.inputs[6].default_value = b.inputs['Base Color'].default_value; mx.inputs[7].default_value = hexc(color)
    L.new(total, mx.inputs[0]); L.new(mx.outputs[2], b.inputs['Base Color'])
    return m
def image_mat(name, path, rough=.6, alpha=False, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path)
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = .2
    if alpha: nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if emit:
        nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emit
    return m

def gingham(name,a,b,c,k,ax=(0,1)):
    m=bpy.data.materials.get(name)
    if m: return m
    m=mat(name,a,.7,sheen=.3); nt=m.node_tree; N,L=nt.nodes,nt.links; bs=N['Principled BSDF']
    tc=N.new('ShaderNodeTexCoord'); sp=N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'],sp.inputs[0]); o=[]
    for i in ax:
        mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; mu.inputs[1].default_value=k; L.new(sp.outputs[i],mu.inputs[0])
        fr=N.new('ShaderNodeMath'); fr.operation='FRACT'; L.new(mu.outputs[0],fr.inputs[0])
        gt=N.new('ShaderNodeMath'); gt.operation='GREATER_THAN'; gt.inputs[1].default_value=.5; L.new(fr.outputs[0],gt.inputs[0]); o.append(gt)
    ad=N.new('ShaderNodeMath'); ad.operation='ADD'; L.new(o[0].outputs[0],ad.inputs[0]); L.new(o[1].outputs[0],ad.inputs[1])
    dv=N.new('ShaderNodeMath'); dv.operation='DIVIDE'; dv.inputs[1].default_value=2; L.new(ad.outputs[0],dv.inputs[0])
    r=N.new('ShaderNodeValToRGB'); r.color_ramp.interpolation='CONSTANT'; e=r.color_ramp.elements
    e[0].color=hexc(a); e[1].position=.75; e[1].color=hexc(c); x=e.new(.25); x.color=hexc(b)
    L.new(dv.outputs[0],r.inputs[0]); L.new(r.outputs[0],bs.inputs['Base Color']); return m

# ---------- plain blender primitives ----------
def rounded_box(name, c, h, r, m, col=None, seg=5):
    """Box centred at c with half sizes h, bevel r."""
    x, y, z = h; v = [(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]); me.update()
    ob = bpy.data.objects.new(name, me); ob.location = c; me.materials.append(m)
    (col or bpy.context.scene.collection).objects.link(ob)
    b = ob.modifiers.new('b', 'BEVEL'); b.width = min(r, min(h) * .98); b.segments = seg
    me.shade_smooth()
    return ob
def quad(name, pts, m, col=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in pts], [], [(0,1,2,3)]); me.update()
    uv = me.uv_layers.new()
    for i, c in enumerate([(0,0),(1,0),(1,1),(0,1)]): uv.data[i].uv = c
    me.materials.append(m); ob = bpy.data.objects.new(name, me)
    (col or bpy.context.scene.collection).objects.link(ob); return ob

# ---------- scene ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'
    s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.max_bounces = 5; s.cycles.diffuse_bounces = 3
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = hexc('#FFFCFA'); bg.inputs[1].default_value = .66
    # One key light: upper left, in front of the room.
    left, front, up = Vector((1,-1,0)).normalized(), Vector((1,1,0)).normalized(), Vector((0,0,1))
    d = (left * .34 + front * .62 + up * .95).normalized()
    l = bpy.data.lights.new('key', 'SUN'); l.energy = 1.72; l.angle = math.radians(22); l.color = (1, .978, .95)
    o = bpy.data.objects.new('key', l); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(o)
    return s
def iso_camera(scale=1.0, region=None):
    """Orthographic camera covering the V7 1254px art square; region = (x0,y0,x1,y1) in art px."""
    s = bpy.context.scene
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; o = bpy.data.objects.new('cam', cam); s.collection.objects.link(o); s.camera = o
    f = Vector((1,1,1)).normalized(); o.rotation_euler = f.to_track_quat('Z', 'Y').to_euler()
    x0, y0, x1, y1 = region or (0, 0, SIDE, SIDE)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    a = (cx - OX) / DX; b = (cy - OY) / DY          # u-v, u+v
    o.location = W((a + b) / 2, (b - a) / 2) + f * 30
    cam.clip_end = 100
    w, h = x1 - x0, y1 - y0
    cam.ortho_scale = max(w, h) / PPU
    s.render.resolution_x = round(w * scale); s.render.resolution_y = round(h * scale); s.render.resolution_percentage = 100
    return o
def render(path, samples=64):
    s = bpy.context.scene; s.cycles.samples = samples; s.render.filepath = path
    bpy.ops.render.render(write_still=True)

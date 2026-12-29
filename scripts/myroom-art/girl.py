"""마이룸 사람 캐릭터. 한 뼈대에서 모든 포즈를 만든다. 원점 = 두 발의 가운데(발 기준점)."""
from clay import *
from people import HEAD, face_parts, CAST, BASE
COL = BASE
def rot(ax, deg, at=(0,0,0)):
    t = Matrix.Translation(at); return t @ Matrix.Rotation(math.radians(deg), 4, ax) @ t.inverted()

_seen = {}
def on_face(x, z, push=0.0):
    """Point on the skin surface in front of (x, z) (head space), found by marching the sdf."""
    if (x, z) in _seen: return A([x + HEAD[0], _seen[x, z] - push, z + HEAD[2]])
    f = face_parts(); y = -1.4
    for _ in range(60):
        d = f(A([[x + HEAD[0], y, z + HEAD[2]]]))[0]
        if d < .001: break
        y += d * .9
    _seen[x, z] = y
    return A([x + HEAD[0], y - push, z + HEAD[2]])

def star(c, r, d=.055):
    def f(p):
        q = p - A(c); a = np.arctan2(q[:, 0], q[:, 2]); l = np.sqrt(q[:, 0]**2 + q[:, 2]**2)
        k = np.pi / 5; a = np.abs((a + k) % (2*k) - k)
        x, y = l * np.sin(a), l * np.cos(a)
        A_, B_ = A([0, r]), A([r * .56 * math.sin(k), r * .56 * math.cos(k)])
        e = B_ - A_; w = np.stack([x, y], -1) - A_; n = A([-e[1], e[0]]); n = n / np.linalg.norm(n)
        d2 = -(w @ n) if n @ (-A_) > 0 else w @ n
        return smin([lambda _: np.maximum(d2, np.abs(q[:, 1]) - d)], 0)(p) - .035
    return f

POSES = {
 # elbow, hand, knee, foot(ankle) for viewer-left (L, x<0) and viewer-right (R, x>0); lean/tilt in degrees
 'stand': dict(aL=((-.56,.02,1.12),(-.60,-.10,.84)), aR=((.56,.02,1.12),(.60,-.10,.84)), lL=((-.19,0,.42),(-.20,0,.17),0), lR=((.19,0,.42),(.20,0,.17),0)),
 'wave':  dict(aL=((-.78,-.16,1.38),(-1.22,-.40,1.86)), aR=((.56,.02,1.12),(.60,-.10,.84)), lL=((-.19,0,.42),(-.20,0,.17),0), lR=((.19,0,.42),(.20,0,.17),0), tilt=-5, mouth='open'),
 'walk1': dict(aL=((-.55,.16,1.13),(-.58,.36,.93)), aR=((.55,-.16,1.13),(.56,-.42,.98)), lL=((-.22,-.40,.44),(-.24,-.80,.24),34), lR=((.19,.14,.42),(.21,.46,.27),-34), bob=.03, lean=4),
 'walk2': dict(aL=((-.55,-.16,1.13),(-.56,-.42,.98)), aR=((.55,.16,1.13),(.58,.36,.93)), lL=((-.19,.14,.42),(-.21,.46,.27),-34), lR=((.22,-.40,.44),(.24,-.80,.24),34), bob=.03, lean=4),
 'pass':  dict(aL=((-.56,.02,1.12),(-.60,-.10,.84)), aR=((.56,.02,1.12),(.60,-.10,.84)), lL=((-.18,0,.42),(-.18,0,.17),0), lR=((.18,-.16,.50),(.18,.06,.33),-24), bob=.05, lean=3),
 'sit':   dict(aL=((-.56,-.08,1.08),(-.42,-.42,.88)), aR=((.56,-.08,1.08),(.42,-.42,.88)), lL=((-.20,-.52,.62),(-.21,-.66,.28),4), lR=((.20,-.52,.62),(.21,-.66,.28),4), seat=1),
 'sitwave': dict(aL=((-.95,-.04,1.50),(-1.62,-.06,2.20)), aR=((.56,-.08,1.08),(.42,-.42,.88)), lL=((-.20,-.52,.62),(-.21,-.66,.28),4), lR=((.20,-.52,.62),(.21,-.66,.28),4), seat=1, tilt=-5, mouth='open'),
}
HIP = .64
def girl(pose='stand', facing=135, at=(0,0,0), res=.018, col=None, pitch=17, blink=False, look=0, who='girl'):
    """facing: 135 = 화면 정면, 180 = +u(오른쪽 아래), 90 = +v(왼쪽 아래), -45 = 뒷모습. who: people.py의 CAST."""
    W_ = CAST[who]; P = {**POSES[pose], **W_.get('poses', {}).get(pose, {})}; C = {**BASE, **W_['col']}      # poses: 캐릭터만의 자세
    col = col or bpy.context.scene.collection
    root = bpy.data.objects.new('girl-' + pose, None); col.objects.link(root)
    def add(n, f, lo, hi, m, r=res, sm=2, once=None):
        """once: 자세가 달라도 그대로인 부품은 한 번만 깎는다."""
        o = mesh(f'girl-{pose}-{n}', f, lo, hi, r, m, col, sm, key=(who, n, r, pose if once is None else once)); o.parent = root; return o
    def paint(n, v, rough=.6, sheen=.10, coat=0.0):
        if isinstance(v, tuple): return gingham('p-' + n, *v[1:])
        return mat('p-' + n, v, rough, sheen=sheen, coat=coat)
    skin = mat('skin', C['skin'], .55, sss=.18, sheen=.18)
    fs = mat('face', C['skin'], .55, sss=.18, sheen=.18)
    ck = [tuple(on_face(s*.55, -.31)) for s in (1,-1)]
    if not fs.get('spotted'): spots(fs, ck, C['blush'], .02, .30, .80); fs['spotted'] = 1
    hairm = mat('brow', C['hair'], .46, sheen=.10); sock = mat('sock', C['sock'], .7); shoe = mat('shoe', C['shoe'], .42, coat=.15)
    eye = mat('eye', C['eye'], .22, coat=.5); white = mat('hl', '#FFFFFF', .4, emit=.6); starm = mat('star', C['star'], .4)
    bob = P.get('bob', 0); lean = P.get('lean', 0)
    body = Matrix.Translation((0,0,bob)) @ rot('X', lean, (0,0,HIP))
    head = body @ rot('X', -(pitch + lean), (0,.02,1.52)) @ Matrix.Translation((0,0,.09)) @ Matrix.Scale(.94,4) @ rot('Z', look, (0,0,0)) @ rot('Y', P.get('tilt', 0), (0,0,1.5))
    # head
    lo, hi = HEAD + A([-1.15,-1.1,-.95]), HEAD + A([1.15,1.15,1.15])
    hd = [add('face', face_parts(), lo, hi, fs, once='')]
    for n, f, a, b, v, *k in W_['hair'](C): hd.append(add('h-' + n, f, a, b, paint(n, v, *k), once=''))
    if blink:
        eyes = [chain([on_face(s*.33 + dx, -.10 + dz, -.005) for dx, dz in ((-.09,.0),(-.045,-.035),(.045,-.035),(.09,0))], [.018]*4, .0) for s in (1,-1)]
    else:
        eyes = [ell(on_face(s*.33, -.09, -.012), (.090,.042,.122)) for s in (1,-1)]
    hd.append(add('eyes', smin(eyes, 0), HEAD + A([-.6,-1.2,-.35]), HEAD + A([.6,-.4,.15]), eye, .009, once=blink))
    if not blink:
        hl = [sph(on_face(s*.33 - .028, -.040, .036), .029) for s in (1,-1)]
        hd.append(add('hl', smin(hl, 0), HEAD + A([-.5,-1.2,-.2]), HEAD + A([.5,-.4,.1]), white, .006, once=''))
    br = [cap(on_face(s*.29, .125, .0), on_face(s*.41, .120, .0), .017) for s in (1,-1)]
    hd.append(add('brow', smin(br, 0), HEAD + A([-.6,-1.2,.0]), HEAD + A([.6,-.4,.3]), hairm, .009, once=''))
    m = on_face(0, -.36)
    big = P.get('mouth') == 'open'
    w, h = (.135, .140) if big else (.118, .092)
    top = m[2] + .02
    mo = inter(ell((0, m[1] + .012, top), (w, .045, h)), lambda p: p[:, 2] - top)
    hd.append(add('mouth', mo, (-.2, m[1]-.2, top-.2), (.2, m[1]+.2, top+.05), mat('mouth', C['mouth'], .5), .007, 1, once=big))
    hd.append(add('tongue', inter(ell((0, m[1] + .006, top - h*.86), (w*.62, .045, h*.42)), mo), (-.2, m[1]-.2, top-.2), (.2, m[1]+.2, top+.05), mat('tongue', C['tongue'], .5), .007, 1, once=big))
    st = None
    if W_.get('star'):
        s0 = HEAD + A([-.60,-.80,.50])
        st = add('star', star((0,0,0), .17), (-.3,-.15,-.3), (.3,.15,.3), starm, .010, once='')
        n = Vector((-.55,-.62,.45)).normalized()
        st.matrix_local = head @ Matrix.Translation(s0) @ (n.to_track_quat('-Y', 'Z').to_matrix().to_4x4())
    for o in hd: o.matrix_local = head; o['head'] = 1      # app.py가 머리와 몸을 나눠 그릴 때 본다
    # body: 옷은 서 있을 때와 앉을 때만 다르다
    shape = ('seat' if P.get('seat') else '') + ('up' if big else '')
    B = [add('w-' + n, f, a, b, paint(n, v, *k), res if n not in ('heart','button','cord','fish','bow') else .009, once=shape)
         for n, f, a, b, v, *k in W_['wear']({**P, 'arms': 'up' if big else ''}, C)]
    armsS, armsK = [], []
    for s, k in ((-1,'aL'), (1,'aR')):
        el, ha = P[k]; sh = (s*.30, 0, 1.43)
        el, ha = A(el, float), A(ha, float); d = (ha - el) / np.linalg.norm(ha - el)
        if W_.get('long'):
            armsS.append(smin([sph((s*.345,0,1.41), .185), cap(sh, el, .165,.155), cap(el, ha - d*.03, .155,.150)], .06))
        else: armsS.append(smin([sph((s*.345,0,1.41), .185), cap(sh, tuple(A(sh)*.45 + el*.55), .17,.165)], .06))
        th = ha + A([-s*.075, -.07, .055])
        armsK.append(smin([cap(sh, el, .125,.115), cap(el, ha, .115,.10), ell(ha + d*.05, (.135,.135,.14)), sph(th, .055)], .05))
    far = min(-1.95, P['aL'][1][0] - .20) if W_.get('poses') else -1.95      # 멀리 뻗은 손끝이 깎이지 않게(완성형 8종은 그대로)
    B.append(add('sleeve', smin(armsS, 0), (far,-1.25,.6), (1.6,.8,2.45), paint('sleeve', C[W_['arm']], .42 if W_.get('gloss') else .66, .1 if W_.get('gloss') else .3, .25 if W_.get('gloss') else 0.)))
    B.append(add('arms', smin(armsK, 0), (far,-1.25,.6), (1.6,.8,2.45), skin))
    for o in B: o.matrix_local = body
    legs, socks, shoes, pants = [], [], [], []
    for s, k in ((-1,'lL'), (1,'lR')):
        kn, an, ft = P[k]; hip = (s*.17, 0, HIP + bob)
        kn, an = A(kn, float), A(an, float)
        legs.append(smin([cap(hip, kn, .15,.135), cap(kn, an, .135,.115)], .05))
        socks.append(cap(an*.62 + kn*.38, an, .142,.135))
        if W_.get('leg'):       # 1까지는 무릎 위, 2면 발목까지
            t = W_['pants']; h_ = A(hip); r0 = .16 if t >= 2 else .205
            pants.append(cap(h_, h_ + (kn - h_)*min(t, 1), r0, r0 - .015) if t <= 1 else smin([cap(h_, kn, r0, r0 - .015), cap(kn, kn + (an - kn)*(t - 1), r0 - .015, r0 - .03)], .05))
        R = Matrix.Translation(an) @ Matrix.Rotation(math.radians(-ft), 4, 'X')
        sole = smin([ell((0,-.085,-.035),(.175,.25,.135)), ell((0,.05,-.02),(.15,.15,.14))], .06)
        if W_.get('boot'): shoes.append(smin([xf(sole, R), cap(an, an*.45 + kn*.55, .155,.170)], .04))
        else: shoes.append(xf(sole, R))
    LL, LH = (-.62,-1.05,.02), (.62,.75,1.05)
    add('legs', smin(legs, 0), LL, LH, skin)
    if pants:
        if W_['pants'] < 2: pants.append(cap((-.10,0,HIP + bob + .10), (.10,0,HIP + bob + .10), .27))
        add('pants', smin(pants, .04), LL, LH, paint('pants', C[W_['leg']], .7, .3))
    if not W_.get('boot') and W_.get('pants', 0) < 2: add('socks', smin(socks, 0), (-.6,-1.0,.0), (.6,.7,.8), sock)
    fl = lambda p: smin(shoes, 0)(p)
    add('shoes', (lambda p: np.maximum(fl(p), -p[:,2])) if not P.get('seat') else fl, (-.6,-1.2,-.05), (.6,.8,.7), shoe)
    root.scale=(.93,)*3; root.location = at; root.rotation_euler = (0, 0, math.radians(facing))
    return root

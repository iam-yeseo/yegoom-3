"""마이룸 사람 캐릭터. 한 뼈대에서 모든 포즈를 만든다. 원점 = 두 발의 가운데(발 기준점)."""
from clay import *
COL = dict(skin='#FFDFC9', blush='#FF8A78', hair='#8E5C48', eye='#33241F', dress='#F68E7A', shirt='#FFF6E6',
           sock='#FFFFFF', shoe='#B9A3F0', star='#FFD866', tie='#8FD9C0', mouth='#B5432F', tongue='#FF9C8E', heart='#FFF4CC')
def rot(ax, deg, at=(0,0,0)):
    t = Matrix.Translation(at); return t @ Matrix.Rotation(math.radians(deg), 4, ax) @ t.inverted()

HEAD = A([0, 0, 2.2])
def head_parts():
    H = HEAD
    e = lambda c, r: ell(H + A(c), r)
    c = lambda a, b, ra, rb=None: cap(H + A(a), H + A(b), ra, rb)
    skin = smin([e((0,0,0), (.90,.82,.80)), e((.40,-.30,-.26), (.46,.44,.40)), e((-.40,-.30,-.26), (.46,.44,.40))], .18)
    ears = smin([e((s*.90,-.02,-.16), (.13,.12,.17)) for s in (1,-1)], 0)
    nose = e((0,-.845,-.17), (.05,.045,.04))
    skin = smin([skin, ears, nose], .05)
    # hair: cap with the face carved out, fringe strands and side locks on top
    shell = e((0,.09,.10), (1.02,.94,.93))
    bob = smin([shell, e((0,.34,-.28), (.96,.62,.62))], .22)
    face = smin([e((0,-1.0,-.34), (.80,.86,.74)), e((0,-.9,-1.0), (.9,1.0,.6))], .2)
    bob = sub(bob, face, .08)
    crown = (.10,-.30,.90)
    fringe = []
    for x, z, r in [(-.74,.20,.20),(-.50,.24,.22),(-.22,.29,.215),(.08,.30,.215),(.38,.27,.22),(.66,.21,.21)]:
        y = -math.sqrt(max(0, 1 - (x/1.0)**2 - (z/.95)**2)) * .86
        mid = (x*.72 + .03, y*.80, .66)
        fringe.append(chain([H + A(crown), H + A(mid), H + A((x, y + .06, z))], [.16, r, r*.62], .06))
    locks = [chain([H + A((s*.84,-.22,.30)), H + A((s*.93,-.26,-.18)), H + A((s*.83,-.36,-.62))], [.17,.19,.07], .06) for s in (1,-1)]
    hair = smin([bob, smin(fringe, .035)], .035)
    back = [chain([H + A((x*.75,.70,.42)), H + A((x,.80,-.20)), H + A((x*.92,.60,-.80))], [.22,.27,.12], .06) for x in (-.62,-.21,.21,.62)]
    hair = smin([hair] + locks, .045); hair = smin([hair] + back, .03)
    tail = chain([H + A((.80,.10,.62)), H + A((1.12,.06,.66)), H + A((1.36,0,.40)), H + A((1.38,-.04,.02)), H + A((1.24,-.06,-.30))], [.14,.24,.29,.24,.06], .10)
    tb = A([.96,-.24,.70]); tl = A([.095,-.02,.155])
    tie = smin([e((.95,.06,.68), (.07,.21,.21)), xf(ell((0,0,0),(.10,.075,.15)), Matrix.Translation(tuple(H+tb+tl)) @ Matrix.Rotation(math.radians(32),4,'Y')), xf(ell((0,0,0),(.10,.075,.15)), Matrix.Translation(tuple(H+tb-tl)) @ Matrix.Rotation(math.radians(32),4,'Y')), sph(H+tb+A([0,-.02,0]),.075)], .025)
    hair = smin([hair, tail], .02)
    return skin, hair, tie
def on_face(x, z, push=0.0):
    """Point on the skin surface in front of (x, z) (head space), found by marching the sdf."""
    f = head_parts()[0]; y = -1.4
    for _ in range(60):
        d = f(A([[x + HEAD[0], y, z + HEAD[2]]]))[0]
        if d < .001: break
        y += d * .9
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
def girl(pose='stand', facing=135, at=(0,0,0), res=.018, col=None, pitch=17, blink=False, look=0):
    """facing: 135 = 화면 정면, 180 = +u(오른쪽 아래), 90 = +v(왼쪽 아래), -45 = 뒷모습."""
    P = POSES[pose]; C = COL
    col = col or bpy.context.scene.collection
    root = bpy.data.objects.new('girl-' + pose, None); col.objects.link(root)
    obs = []
    def add(n, f, lo, hi, m, r=res, sm=2):
        o = mesh(f'girl-{pose}-{n}', f, lo, hi, r, m, col, sm); o.parent = root; obs.append(o); return o
    skin = mat('skin', C['skin'], .55, sss=.18, sheen=.18)
    fs = mat('face', C['skin'], .55, sss=.18, sheen=.18)
    ck = [tuple(on_face(s*.55, -.31)) for s in (1,-1)]
    if not fs.get('spotted'): spots(fs, ck, C['blush'], .02, .30, .80); fs['spotted'] = 1
    hairm = mat('hair', C['hair'], .46, sheen=.10); dress = mat('dress', C['dress'], .62, sheen=.3)
    shirt = mat('shirt', C['shirt'], .66, sheen=.3); sock = mat('sock', C['sock'], .7); shoe = mat('shoe', C['shoe'], .42, coat=.15)
    eye = mat('eye', C['eye'], .22, coat=.5); white = mat('hl', '#FFFFFF', .4, emit=.6); tiem = mat('tie', C['tie'], .6); starm = mat('star', C['star'], .4)
    bob = P.get('bob', 0); lean = P.get('lean', 0)
    body = Matrix.Translation((0,0,bob)) @ rot('X', lean, (0,0,HIP))
    head = body @ rot('X', -(pitch + lean), (0,.02,1.52)) @ Matrix.Translation((0,0,.09)) @ Matrix.Scale(.94,4) @ rot('Z', look, (0,0,0)) @ rot('Y', P.get('tilt', 0), (0,0,1.5))
    # head
    sk, hr, tie = head_parts()
    lo, hi = HEAD + A([-1.15,-1.1,-.95]), HEAD + A([1.15,1.15,1.15])
    hd = [add('face', sk, lo, hi, fs), add('hair', hr, HEAD + A([-1.25,-1.1,-1.05]), HEAD + A([1.75,1.15,1.2]), hairm), add('tie', tie, HEAD + A([.7,-.4,.25]), HEAD + A([1.3,.4,1.1]), tiem)]
    if blink:
        eyes = [chain([on_face(s*.33 + dx, -.10 + dz, -.005) for dx, dz in ((-.09,.0),(-.045,-.035),(.045,-.035),(.09,0))], [.018]*4, .0) for s in (1,-1)]
    else:
        eyes = [ell(on_face(s*.33, -.09, -.012), (.090,.042,.122)) for s in (1,-1)]
    hd.append(add('eyes', smin(eyes, 0), HEAD + A([-.6,-1.2,-.35]), HEAD + A([.6,-.4,.15]), eye, .009))
    if not blink:
        hl = [sph(on_face(s*.33 - .028, -.040, .036), .029) for s in (1,-1)]
        hd.append(add('hl', smin(hl, 0), HEAD + A([-.5,-1.2,-.2]), HEAD + A([.5,-.4,.1]), white, .006))
    br = [cap(on_face(s*.29, .125, .0), on_face(s*.41, .120, .0), .017) for s in (1,-1)]
    hd.append(add('brow', smin(br, 0), HEAD + A([-.6,-1.2,.0]), HEAD + A([.6,-.4,.3]), hairm, .009))
    m = on_face(0, -.36)
    big = P.get('mouth') == 'open'
    w, h = (.135, .140) if big else (.118, .092)
    top = m[2] + .02
    mo = inter(ell((0, m[1] + .012, top), (w, .045, h)), lambda p: p[:, 2] - top)
    hd.append(add('mouth', mo, (-.2, m[1]-.2, top-.2), (.2, m[1]+.2, top+.05), mat('mouth', C['mouth'], .5), .007, 1))
    hd.append(add('tongue', inter(ell((0, m[1] + .006, top - h*.86), (w*.62, .045, h*.42)), mo), (-.2, m[1]-.2, top-.2), (.2, m[1]+.2, top+.05), mat('tongue', C['tongue'], .5), .007, 1))
    s0 = HEAD + A([-.60,-.80,.50])
    st = add('star', star((0,0,0), .17), (-.3,-.15,-.3), (.3,.15,.3), starm, .010)
    n = Vector((-.55,-.62,.45)).normalized()
    st.matrix_local = head @ Matrix.Translation(s0) @ (n.to_track_quat('-Y', 'Z').to_matrix().to_4x4())
    for o in hd: o.matrix_local = head
    # body
    B = []
    torso = smin([cap((0,0,1.02), (0,0,1.36), .33, .27), cap((0,0,1.4),(0,0,1.62),.15)], .08)
    if P.get('seat'):
        skirt = smin([cone(.60,.47,1.28,.31,.09, sy=.92), smin([cap((s*.17,0,.72), (s*.20,-.44,.70), .25,.21) for s in (1,-1)], .14)], .12)
    else: skirt = cone(.57,.55,1.28,.31,.085, sy=.92)
    bib = smin([rbox((0,-.30,1.30), (.20,.09,.16), .07)] + [chain([(s*.17,-.30,1.40),(s*.235,-.14,1.58),(s*.22,.12,1.55),(s*.15,.27,1.26)], [.055]*4, .02) for s in (1,-1)], .04)
    B.append(add('shirt', torso, (-.5,-.5,.6), (.5,.5,1.9), shirt))
    B.append(add('dress', smin([skirt, bib], .05), (-.75,-.95,.35), (.75,.65,1.75), dress))
    def heart(p):
        q = (p - A([0,-.395,1.33])) / .085
        x, z = np.abs(q[:,0]), q[:,2]
        d = smin([ell((.42,0,.25),(.62,.55,.62)), cap((.30,0,0),(0,0,-.78),.42,.12)], .1)(np.stack([x, q[:,1], z], -1))
        return d * .085
    B.append(add('heart', heart, (-.15,-.5,1.2), (.15,-.3,1.45), mat('heart', C['heart'], .5), .008))
    armsS, armsK = [], []
    for s, k in ((-1,'aL'), (1,'aR')):
        el, ha = P[k]; sh = (s*.30, 0, 1.43)
        armsS.append(smin([sph((s*.345,0,1.41), .185), cap(sh, tuple(A(sh)*.45 + A(el)*.55), .17,.165)], .06))
        el, ha = A(el, float), A(ha, float); d = (ha - el) / np.linalg.norm(ha - el)
        th = ha + A([-s*.075, -.07, .055])
        armsK.append(smin([cap(sh, el, .125,.115), cap(el, ha, .115,.10), ell(ha + d*.05, (.135,.135,.14)), sph(th, .055)], .05))
    B.append(add('sleeve', smin(armsS, 0), (-1.15,-.75,.9), (1.0,.6,1.85), shirt))
    B.append(add('arms', smin(armsK, 0), (-1.95,-1.25,.6), (1.6,.8,2.45), skin))
    for o in B: o.matrix_local = body
    legs, socks, shoes = [], [], []
    for s, k in ((-1,'lL'), (1,'lR')):
        kn, an, ft = P[k]; hip = (s*.17, 0, HIP + bob)
        kn, an = A(kn, float), A(an, float)
        legs.append(smin([cap(hip, kn, .15,.135), cap(kn, an, .135,.115)], .05))
        socks.append(cap(an*.62 + kn*.38, an, .142,.135))
        R = Matrix.Translation(an) @ Matrix.Rotation(math.radians(-ft), 4, 'X')
        shoes.append(xf(smin([ell((0,-.085,-.035),(.175,.25,.135)), ell((0,.05,-.02),(.15,.15,.14))], .06), R))
    add('legs', smin(legs, 0), (-.6,-1.0,.05), (.6,.7,1.0), skin)
    add('socks', smin(socks, 0), (-.6,-1.0,.0), (.6,.7,.8), sock)
    fl = lambda p: smin(shoes, 0)(p)
    add('shoes', (lambda p: np.maximum(fl(p), -p[:,2])) if not P.get('seat') else fl, (-.6,-1.2,-.05), (.6,.8,.6), shoe)
    root.scale=(.93,)*3; root.location = at; root.rotation_euler = (0, 0, math.radians(facing))
    return root

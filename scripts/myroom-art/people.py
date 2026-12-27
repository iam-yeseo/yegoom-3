"""마이룸 캐릭터 8종의 생김새: 색, 머리(머리카락·모자), 옷. 뼈대와 자세는 girl.py가 함께 쓴다.
머리 부품은 HEAD를 원점으로, 몸 부품은 두 발의 가운데를 원점으로 적는다. 얼굴은 -y를 본다."""
from clay import *
HEAD = A([0, 0, 2.2])
R_ = lambda ax, deg: Matrix.Rotation(math.radians(deg), 4, ax)
def e(c, r, *rots):
    if not rots: return ell(HEAD + A(c), r)
    M = Matrix.Translation(tuple(HEAD + A(c)))
    for ax, deg in rots: M = M @ R_(ax, deg)
    return xf(ell((0,0,0), r), M)
def c(pts, rs, k=.06): return chain([HEAD + A(p) for p in pts], rs, k)
def face_parts():
    skin = smin([e((0,0,0), (.90,.82,.80)), e((.40,-.30,-.26), (.46,.44,.40)), e((-.40,-.30,-.26), (.46,.44,.40))], .18)
    ears = smin([e((s*.90,-.02,-.16), (.13,.12,.17)) for s in (1,-1)], 0)
    nose = e((0,-.845,-.17), (.05,.045,.04))
    return smin([skin, ears, nose], .05)
LO, HI = HEAD + A([-1.25,-1.1,-1.05]), HEAD + A([1.25,1.2,1.25])

# ---------- 머리카락 ----------
def fringe(ends, crown=(.10,-.30,.90), bend=.72, drift=.03, k=.035):
    out = []
    for x, z, r in ends:
        y = -math.sqrt(max(0, 1 - x**2 - (z/.95)**2)) * .86
        out.append(c([crown, (x*bend + drift, y*.80, .66), (x, y + .06, z)], [.16, r, r*.62]))
    return smin(out, k)
def carve(f): return sub(f, smin([e((0,-1.0,-.34), (.80,.86,.74)), e((0,-.9,-1.0), (.9,1.0,.6))], .2), .08)
def bob(): return carve(smin([e((0,.09,.10), (1.02,.94,.93)), e((0,.34,-.28), (.96,.62,.62))], .22))
def locks(z=-.62): return [c([(s*.84,-.22,.30), (s*.93,-.26,-.18), (s*.83,-.36,z)], [.17,.19,.07]) for s in (1,-1)]
def back(z=-.80, r=.27): return [c([(x*.75,.70,.42), (x,.80,-.20), (x*.92,.60,z)], [.22,r,.12]) for x in (-.62,-.21,.21,.62)]
def short():
    f = smin([e((0,.09,.12), (1.00,.93,.92)), e((0,.44,-.26), (.80,.46,.46))], .2)
    return sub(carve(f), smin([e((s*1.0,-.22,-.42), (.34,.40,.36)) for s in (1,-1)], 0), .08)
EVEN = [(-.74,.20,.20),(-.50,.24,.22),(-.22,.29,.215),(.08,.30,.215),(.38,.27,.22),(.66,.21,.21)]

def hair_girl(C):
    h = smin([bob(), fringe(EVEN)], .035); h = smin([h] + locks(), .045); h = smin([h] + back(), .03)
    tail = c([(.80,.10,.62), (1.12,.06,.66), (1.36,0,.40), (1.38,-.04,.02), (1.24,-.06,-.30)], [.14,.24,.29,.24,.06], .10)
    tb = A([.96,-.24,.70]); tl = A([.095,-.02,.155])
    tie = smin([e((.95,.06,.68), (.07,.21,.21)), e(tb+tl, (.10,.075,.15), ('Y',32)), e(tb-tl, (.10,.075,.15), ('Y',32)), sph(HEAD+tb+A([0,-.02,0]), .075)], .025)
    return [('hair', smin([h, tail], .02), LO, HEAD + A([1.75,1.15,1.2]), C['hair'], .46),
            ('tie', tie, HEAD + A([.7,-.4,.25]), HEAD + A([1.3,.4,1.1]), C['tie'], .6)]
def hair_mint(C):
    f = fringe([(-.72,.30,.20),(-.44,.40,.22),(-.14,.44,.23),(.20,.38,.24),(.52,.28,.23),(.74,.12,.17)], (-.34,-.22,.92), .60, -.06, .03)
    tuft = [c([(-.34,-.05,.84), (-.10,-.12,1.08), (.24,-.16,1.16), (.52,-.16,1.06)], [.24,.20,.14,.03], .10), c([(-.20,.36,.86), (.10,.30,1.04), (.40,.24,1.04)], [.24,.17,.03], .10)]
    side = [c([(s*.86,-.16,.24), (s*.92,-.20,-.04), (s*.88,-.26,-.26)], [.15,.14,.05]) for s in (1,-1)]
    nape = [c([(x*.8,.72,.30), (x,.80,-.10), (x*.9,.70,-.46)], [.20,.21,.07]) for x in (-.50,-.17,.17,.50)]
    return [('hair', smin([smin([short(), f], .03)] + side + nape + tuft, .06), LO, HI + A([0,0,.2]), C['hair'], .5)]
def hood(col, C, ends, hair):
    """얼굴만 내놓는 모자. 앞머리가 조금 보인다."""
    solid = smin([e((0,.09,.10), (1.10,1.00,1.00)), e((0,.30,-.40), (.92,.70,.56))], .2)
    out = sub(solid, smin([e((0,-1.02,-.20), (.76,.74,.70)), e((0,-.95,-.95), (.62,.70,.40))], .18), .05)
    rim = []
    for i in range(61):
        t = math.radians(-215 + i*250/60); x, z = .775*math.cos(t), -.16 - .72*math.sin(t)
        y = -math.sqrt(max(.04, 1 - (x/1.10)**2 - ((z-.10)/1.0)**2)) * 1.0 + .09; rim.append((x, y + .02, z))
    out = smin([out, c(rim, [.085]*len(rim), .02)], .05)
    peek = smin([fringe(ends, (.0,-.62,.72), .86, 0, .035), carve(e((0,.05,.06), (.985,.90,.90)))], .03)
    peek = inter(peek, grow(solid, -.07))
    return out, ('hair', peek, LO, HI, hair, .48)
PEEK = [(-.60,.22,.17),(-.36,.26,.18),(-.12,.29,.18),(.13,.29,.18),(.37,.26,.18),(.60,.22,.17)]
def hair_bunny(C):
    h, peek = hood(None, C, PEEK, C['hair'])
    up = [(-.36,.10,.86), (-.46,.06,1.40), (-.47,-.02,1.92)]; flop = [(.38,.10,.86), (.60,.04,1.34), (.94,-.06,1.46), (1.22,-.14,1.16)]
    ears = [c(up, [.19,.215,.11], .10), c(flop, [.19,.20,.20,.10], .10)]
    inner = [c([(x, y-.13, z) for x, y, z in up[1:]], [.105,.045]), c([(-.40,-.05,1.10), (-.46,-.07,1.42)], [.08,.105]),
             c([(.66,-.12,1.32), (.94,-.215,1.42), (1.16,-.24,1.20)], [.095,.105,.045])]
    lo, hi = LO - A([.1,0,0]), HI + A([.25,.1,1.0])
    return [('hood', smin([h] + ears, .08), lo, hi, C['main'], .72, .45), ('earpink', smin(inner, .03), lo + A([0,0,1.9]), hi, C['pink'], .7, .3), peek]
def hair_frog(C):
    h, peek = hood(None, C, PEEK, C['hair'])
    bumps = [sph(HEAD + A([s*.47,-.20,.98]), .30) for s in (1,-1)]
    whites = [e((s*.50,-.43,1.05), (.19,.10,.19)) for s in (1,-1)]; pupils = [e((s*.50,-.515,1.05), (.095,.05,.115)) for s in (1,-1)]
    return [('hood', smin([h] + bumps, .07), LO - A([.1,.0,0]), HI + A([.1,.1,.25]), C['main'], .42, .1, .25), peek,
            ('white', smin(whites, 0), HEAD + A([-.8,-.7,.7]), HEAD + A([.8,-.1,1.4]), '#FFFDF6', .4), ('pupil', smin(pupils, 0), HEAD + A([-.8,-.7,.7]), HEAD + A([.8,-.1,1.4]), C['eye'], .25, 0, .5)]
def hair_puff(C):
    f = sub(smin([e((0,.10,.10), (.985,.92,.90)), e((0,.44,-.22), (.80,.44,.44))], .2), smin([e((0,-1.02,-.24), (.80,.84,.80)), e((0,-.9,-1.0), (.9,1.0,.6))], .2), .06)
    f = sub(f, chain([HEAD + A([0,-.95,.60]), HEAD + A([0,-.55,.92]), HEAD + A([0,.05,1.03])], [.022,.022,.002], 0), .03)
    baby = [c([(s*.10,-.60,.72), (s*.42,-.68,.52), (s*.74,-.46,.22), (s*.88,-.24,-.12)], [.10,.15,.14,.05]) for s in (1,-1)]
    def puff(s):
        q = sph(HEAD + A([s*.98,.14,.84]), .47)
        return lambda p: q(p) - .030*np.sin(p[:,0]*15 + s)*np.sin(p[:,1]*15)*np.sin(p[:,2]*15) - .012*np.sin(p[:,0]*31)*np.sin(p[:,1]*29)*np.sin(p[:,2]*30)
    ties = [e((s*.71,.10,.66), (.10,.23,.23), ('Y', -s*42)) for s in (1,-1)]
    return [('hair', smin([f] + baby, .05), LO, HI, C['hair'], .6), ('puffs', smin([puff(1), puff(-1)], 0), HEAD + A([-1.6,-.5,.2]), HEAD + A([1.6,.8,1.5]), C['hair'], .85, .3),
            ('tie', smin(ties, 0), HEAD + A([-1.1,-.3,.3]), HEAD + A([1.1,.5,1.1]), C['tie'], .5)]
def hair_baker(C):
    f = fringe([(-.70,.26,.18),(-.42,.32,.20),(-.12,.34,.20),(.18,.34,.20),(.46,.31,.20),(.72,.24,.18)], (.0,-.40,.86), .82, .02, .03)
    side = [c([(s*.88,-.16,.26), (s*1.00,-.18,.02), (s*1.02,-.20,-.24)], [.15,.17,.06]) for s in (1,-1)]
    nape = [c([(x*.8,.72,.30), (x,.82,-.10), (x*1.05,.76,-.44)], [.20,.22,.07]) for x in (-.54,-.18,.18,.54)]
    T = lambda f: xf(f, Matrix.Translation(tuple(HEAD)) @ R_('X', -9) @ R_('Y', -7) @ Matrix.Translation(tuple(-HEAD)))
    band = T(smin([cone(HEAD[2]+.60,.80,HEAD[2]+1.12,.74,.07)], 0))
    top = T(smin([e((.52*math.cos(k*math.pi/3+.5), .52*math.sin(k*math.pi/3+.5), 1.34), (.40,.40,.33)) for k in range(6)] + [e((0,0,1.50), (.54,.54,.34))], .10))
    return [('hair', smin([smin([short(), f], .035)] + side + nape, .04), LO, HI, C['hair'], .5),
            ('band', band, HEAD + A([-1.1,-1.1,.4]), HEAD + A([1.1,1.1,1.5]), C['hat'], .6), ('hat', top, HEAD + A([-1.2,-1.3,.7]), HEAD + A([1.2,1.4,2.2]), C['hat'], .7, .3)]
def hair_detective(C):
    h = smin([bob(), fringe([(-.72,.12,.20),(-.46,.16,.22),(-.18,.20,.22),(.12,.21,.22),(.42,.18,.22),(.70,.12,.20)], (.0,-.30,.70), .80, 0)], .035)
    curl = [c([(s*.86,-.18,.20), (s*.98,-.24,-.26), (s*.86,-.40,-.58), (s*.66,-.62,-.62)], [.17,.20,.13,.05]) for s in (1,-1)]
    h = smin([h] + curl, .045); h = smin([h] + back(-.66, .28), .03)
    T = lambda f: xf(f, Matrix.Translation(tuple(HEAD)) @ R_('X', -11) @ Matrix.Translation(tuple(-HEAD)))
    dome = inter(e((0,.04,.40), (1.14,1.10,.80)), lambda p: HEAD[2] + .44 - p[:,2])
    flap = [e((s*.62,.04,1.02), (.36,.44,.075), ('Y', s*38)) for s in (1,-1)]
    brim = [e((0,-1.03,.46), (.62,.34,.06), ('X', 10)), e((0,1.06,.44), (.58,.34,.06), ('X', -14))]
    knot = [e((s*.14,-.02,1.30), (.155,.07,.10), ('Y', -s*20)) for s in (1,-1)] + [sph(HEAD + A([0,-.03,1.28]), .075)]
    return [('hair', h, LO, HI, C['hair'], .46), ('hat', T(smin([smin([dome] + flap, .03)] + brim, .05)), HEAD + A([-1.3,-1.6,.1]), HEAD + A([1.3,1.6,1.5]), ('gingham', C['main'], C['mainL'], C['mainD'], 3.2, (0,1)), .7),
            ('knot', T(smin(knot, .03)), HEAD + A([-.5,-.4,1.0]), HEAD + A([.5,.3,1.6]), C['tie'], .55)]
def hair_cat(C):
    h = smin([bob(), fringe([(-.76,.10,.19),(-.55,.12,.20),(-.33,.14,.20),(-.10,.15,.20),(.13,.15,.20),(.36,.14,.20),(.58,.12,.20),(.78,.10,.19)], (0,-.30,.90), .80, 0)], .03)
    long = [c([(x*.8,.66,.40), (x,.80,-.20), (x*1.02,.74,-.90), (x*.94,.62,-1.42)], [.22,.27,.25,.08]) for x in (-.62,-.21,.21,.62)]
    h = smin([h] + locks(-.98), .045); h = smin([h] + long, .03)
    ear = [c([(s*.50,.02,.72), (s*.63,-.02,1.20)], [.30,.045]) for s in (1,-1)]; inner = [c([(s*.52,-.17,.86), (s*.62,-.085,1.12)], [.155,.025]) for s in (1,-1)]
    bow = [e((-.70+s*.13,-.72,.46), (.14,.075,.11), ('Y', s*22)) for s in (1,-1)] + [sph(HEAD + A([-.70,-.76,.46]), .065)]
    return [('hair', smin([h] + ear, .06), HEAD + A([-1.25,-1.1,-1.65]), HI + A([0,0,.15]), C['hair'], .42), ('earpink', smin(inner, 0), HEAD + A([-1,-.6,.5]), HEAD + A([1,.2,1.4]), C['pink'], .6),
            ('tie', smin(bow, .03), HEAD + A([-1.1,-1.0,.2]), HEAD + A([-.3,-.4,.8]), C['tie'], .5)]

# ---------- 옷 ----------
SEAT = lambda P: P.get('seat')
def torso(): return smin([cap((0,0,1.02), (0,0,1.36), .33, .27), cap((0,0,1.4), (0,0,1.62), .15)], .08)
def skirt(P, z=.57, r=.55, top=1.28):
    if SEAT(P): return smin([cone(z+.03, r-.08, top, .31, .09, sy=.92), smin([cap((s*.17,0,.72), (s*.20,-.44,.70), .25,.21) for s in (1,-1)], .14)], .12)
    return cone(z, r, top, .31, .085, sy=.92)
def tunic(z=.70, r=.41, top=1.52, rt=.27): return cone(z, r, top, rt, .13, sy=.90)
def bib(): return smin([rbox((0,-.30,1.30), (.20,.09,.16), .07)] + [chain([(s*.17,-.30,1.40), (s*.235,-.14,1.58), (s*.22,.12,1.55), (s*.15,.27,1.26)], [.055]*4, .02) for s in (1,-1)], .04)
def heart(at, k):
    def f(p):
        q = (p - A(at)) / k; x, z = np.abs(q[:,0]), q[:,2]
        return smin([ell((.42,0,.25), (.62,.55,.62)), cap((.30,0,0), (0,0,-.78), .42,.12)], .1)(np.stack([x, q[:,1], z], -1)) * k
    return f
BL, BH = (-.80,-.98,.35), (.80,.80,1.90)
def wear_girl(P, C): return [('shirt', torso(), BL, BH, C['shirt'], .66, .3), ('dress', smin([skirt(P), bib()], .05), BL, BH, C['dress'], .62, .3), ('heart', heart((0,-.395,1.33), .085), (-.15,-.5,1.2), (.15,-.3,1.45), C['heart'], .5)]
def wear_mint(P, C):
    top = smin([tunic(), rbox((0,-.33,.96), (.21,.075,.10), .06), ell((0,.24,1.60), (.40,.24,.19)), ell((0,-.02,1.60), (.33,.29,.12))], .05)
    cord = smin([chain([(s*.10,-.29,1.55), (s*.115,-.345,1.40), (s*.11,-.375,1.27)], [.020,.020,.030], 0) for s in (1,-1)], 0)
    return [('top', top, BL, BH, C['main'], .72, .4), ('cord', cord, (-.3,-.5,1.1), (.3,-.1,1.7), '#FFFDF6', .6)]
def wear_bunny(P, C):
    f = smin([tunic(.62,.44), ell((0,0,1.60), (.34,.30,.13)), sph((0,.50,.82), .19)], .05)
    return [('top', f, BL, BH, C['main'], .74, .45), ('belly', inter(ell((0,-.30,1.02), (.27,.18,.30)), lambda p: tunic(.62,.44)(p) - .012), BL, BH, '#FFDDDC', .74, .45)]
def wear_frog(P, C):
    f = smin([skirt(P, .60, .56, 1.36), tunic(.95,.36), ell((0,0,1.60), (.35,.31,.12))], .06)
    btn = smin([ell((0,-y,z), (.052,.035,.052)) for y, z in ((.335,1.40),(.385,1.20),(.445,1.00))], 0)
    return [('coat', smin([f, cap((0,-.27,1.52), (0,-.50,.72), .045)], .05), BL, BH, C['main'], .42, .1, .25), ('button', btn, (-.2,-.7,.8), (.2,-.2,1.6), C['tie'], .4)]
def wear_puff(P, C):
    hips = smin([cap((-.13,0,.72), (.13,0,.72), .27), cap((0,0,.80), (0,0,1.10), .32, .28)], .08)
    return [('shirt', torso(), BL, BH, C['shirt'], .66, .3), ('dress', smin([hips, bib(), rbox((0,-.375,1.30), (.10,.03,.07), .025)], .05), BL, BH, C['dress'], .66, .3),
            ('button', smin([ell((s*.17,-.40,1.40), (.04,.03,.04)) for s in (1,-1)], 0), (-.3,-.5,1.3), (.3,-.3,1.5), C['tie'], .4)]
def fish(p, at, k):
    q = (p - A(at)) / k; b = ell((-.10,0,0), (.62,.5,.36)); t = [cap((.42,0,0), (.78,0,s*.28), .10,.13) for s in (1,-1)]
    return smin([b] + t, .10)(q) * k
def wear_baker(P, C):
    f = smin([torso(), tunic(.72,.38,1.5,.27)], .05); shell = grow(tunic(.72,.38,1.5,.27), .035)
    if SEAT(P): ap = smin([inter(shell, lambda p: np.maximum(p[:,1] + .06, p[:,2] - 1.40)), cap((-.16,-.10,.80), (-.18,-.46,.80), .20,.17), cap((.16,-.10,.80), (.18,-.46,.80), .20,.17)], .08)
    else: ap = smin([inter(grow(cone(.50,.46,1.5,.28,.10, sy=.90), .02), lambda p: np.maximum(p[:,1] + .06, p[:,2] - 1.40))], 0)
    strap = smin([chain([(s*.15,-.26,1.36), (s*.13,-.18,1.60)], [.035]*2, 0) for s in (1,-1)], 0)
    scarf = smin([ell((0,-.01,1.62), (.31,.28,.095)), ell((-.06,-.31,1.55), (.075,.06,.10)), ell((.07,-.32,1.51), (.07,.05,.12))], .04)
    return [('shirt', f, BL, BH, C['shirt'], .66, .3), ('apron', smin([ap, strap], .03), BL, BH, C['main'], .62, .3), ('scarf', scarf, BL, BH, C['tie'], .6, .2), ('fish', lambda p: fish(p, (0,-.375,1.17), .20), (-.3,-.6,1.0), (.3,-.2,1.35), C['heart'], .5)]
def wear_detective(P, C):
    coat = smin([skirt(P, .66, .50, 1.36), tunic(.95,.35)], .06); cape = sub(cone(.98,.60,1.60,.25,.09, sy=.90), smin([cone(.80,.52,1.45,.24,.06, sy=.88), rbox((0,-.62,1.0), (.045,.4,.45), .04)], .02), .03)
    if P.get('arms') == 'up': cape = sub(cape, ell((-.62,-.05,1.25), (.40,.5,.36)), .05)
    bow = smin([ell((s*.11,-.345,1.50), (.105,.05,.075)) for s in (1,-1)] + [sph((0,-.365,1.50), .045)], .02)
    return [('coat', smin([coat, ell((0,0,1.60), (.31,.28,.09))], .05), BL, BH, C['mainL'], .7, .3), ('cape', cape, BL, BH, C['main'], .72, .4), ('bow', bow, (-.4,-.6,1.3), (.4,-.2,1.7), C['tie'], .5)]
def wear_cat(P, C):
    f = smin([skirt(P, .55, .60), torso()], .04)
    col = smin([ell((s*.15,-.17,1.53), (.17,.14,.07), ) for s in (1,-1)] + [ell((0,.12,1.55), (.30,.20,.07))], .04)
    bow = smin([xf(ell((0,0,0), (.12,.055,.08)), Matrix.Translation((s*.115,-.345,1.42)) @ R_('Y', -s*14)) for s in (1,-1)] + [sph((0,-.375,1.42), .05)] + [cap((s*.02,-.36,1.40), (s*.09,-.41,1.24), .035,.045) for s in (1,-1)], .02)
    return [('dress', f, BL, BH, C['dress'], .62, .3), ('collar', col, BL, BH, C['shirt'], .66, .3), ('bow', bow, (-.4,-.6,1.1), (.4,-.2,1.7), C['tie'], .5)]

BASE = dict(skin='#FFDFC9', blush='#FF8A78', hair='#8E5C48', eye='#33241F', dress='#F68E7A', shirt='#FFF6E6', sock='#FFFFFF', shoe='#B9A3F0',
            star='#FFD866', tie='#8FD9C0', mouth='#B5432F', tongue='#FF9C8E', heart='#FFF4CC')
# arm: 소매 색(short는 어깨만), leg: 바지 색(없으면 맨다리), pants: 바지가 내려오는 정도, boot: 장화
CAST = {
 'girl': dict(col={}, hair=hair_girl, wear=wear_girl, arm='shirt', star=True),
 'mint': dict(col=dict(hair='#5B4A54', main='#9FDCC6', short='#7F9FD6', shoe='#F68E7A', skin='#FFDCC2'), hair=hair_mint, wear=wear_mint, arm='main', long=True, leg='short', pants=.80),
 'bunny': dict(col=dict(hair='#D79A62', main='#FFF7F1', pink='#FFC2C6', shoe='#F9A9B0', skin='#FFE2CF', cuff='#FFF7F1'), hair=hair_bunny, wear=wear_bunny, arm='main', long=True, leg='main', pants=1.6),
 'frog': dict(col=dict(hair='#6B4A3A', main='#9AD68F', tie='#FFD866', shoe='#FFD15C', skin='#F3C7A2', blush='#F58670'), hair=hair_frog, wear=wear_frog, arm='main', long=True, boot=True, gloss=True),
 'puff': dict(col=dict(hair='#4A342F', skin='#B87D58', blush='#E5684E', eye='#241714', dress='#FFCF5E', shirt='#D9CCF7', tie='#F68E7A', shoe='#8FD9C0', mouth='#8E2F22', tongue='#F0897B'), hair=hair_puff, wear=wear_puff, arm='shirt', leg='dress', pants=1.35),
 'baker': dict(col=dict(hair='#E08A4C', hat='#FFFCF5', main='#C98A5C', shirt='#FFFBF2', tie='#F47C66', pants='#7C6A78', shoe='#8E6B5A', skin='#FFE0CB', heart='#FFE3A8'), hair=hair_baker, wear=wear_baker, arm='shirt', long=True, leg='pants', pants=1.35),
 'detective': dict(col=dict(hair='#E9BE74', main='#C99A78', mainL='#EBCFAF', mainD='#B07F60', tie='#F47C66', shoe='#7A5644', tights='#FFF3E2', skin='#FFE3D0'), hair=hair_detective, wear=wear_detective, arm='mainL', long=True, leg='tights', pants=2),
 'cat': dict(col=dict(hair='#5A4C78', dress='#C3B0F2', shirt='#FFFBF6', pink='#FFB9C0', tie='#FFD866', shoe='#5A4C78', skin='#FFE1CF', sock='#FFFBF6'), hair=hair_cat, wear=wear_cat, arm='dress'),
}

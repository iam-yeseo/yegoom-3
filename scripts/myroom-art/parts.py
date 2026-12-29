"""갈아입는 부품: 머리 모양 4, 옷 4, 액세서리 3. people.py의 부품 함수로 만들고, 완성형 8종과 뼈대·자세를 함께 쓴다.
조합 이름은 '머리+옷+액세서리'(없으면 none). 예: bob+sailor+cherry. 피부색은 하나로 두어 머리 층과 몸 층이 어느 조합에서도 이어진다.
머리는 어느 방향에서도 몸 위에 겹치도록, 몸 뒤로 넘어가는 가닥이 없게 만든다(층을 나눠 그릴 수 있어야 한다)."""
from people import *
from people import CAST as CAST_
from girl import star, on_face
SKIN=dict(skin='#FFE0CB')
# ---------- 머리 ----------
def hair_bob(C):
    f=smin([bob(),fringe([(-.74,.12,.20),(-.50,.15,.215),(-.24,.17,.22),(.04,.18,.22),(.32,.17,.22),(.58,.15,.21),(.78,.11,.19)],(.0,-.30,.90),.80,0)],.032)
    side=[c([(s*.84,-.14,.34),(s*.94,-.12,-.10),(s*.93,-.16,-.44),(s*.78,-.34,-.62)],[.18,.21,.215,.12],.10) for s in (1,-1)]
    nape=[c([(x*.8,.68,.40),(x*1.04,.80,-.16),(x*1.02,.70,-.56),(x*.84,.50,-.74)],[.24,.29,.27,.14],.10) for x in (-.60,-.20,.20,.60)]
    return [('hair',smin([smin([f]+side,.06)]+nape,.045),LO-A([.1,0,.05]),HI+A([.1,.1,0]),C['hair'],.42)]
def hair_braids(C):
    f=smin([short(),fringe([(-.78,.10,.17),(-.58,.24,.19),(-.32,.38,.19),(-.10,.50,.15)],(-.02,-.42,.88),.62,-.02,.03),fringe([(.78,.10,.17),(.58,.24,.19),(.32,.38,.19),(.10,.50,.15)],(.02,-.42,.88),.62,.02,.03)],.03)
    B=[]; T=[]; E=[]
    for s in (1,-1):
        P=[(.90,-.02,-.16),(1.02,-.08,-.36),(1.07,-.15,-.56),(1.07,-.22,-.76),(1.02,-.28,-.95)]
        for i,(x,y,z) in enumerate(P):
            r=.215-.017*i; B+=[e((s*(x+q*.075),y-.02,z+.02),(r*.80,r*.92,r*.74),('Y',s*q*34)) for q in (1,-1)]
        T.append(e((s*.975,-.31,-1.09),(.115,.115,.065),('Y',s*18))); E.append(c([(s*.96,-.32,-1.14),(s*.92,-.36,-1.30)],[.105,.045],.04))
    side=[c([(s*.82,-.24,.34),(s*.92,-.14,.04),(s*.90,-.04,-.18)],[.15,.17,.15],.08) for s in (1,-1)]
    lo,hi=HEAD+A([-1.45,-1.1,-1.55]),HI+A([.2,0,0])
    return [('hair',smin([smin([f]+side,.05),smin(B,.028)],.03),lo,hi,C['hair'],.46),('ends',smin(E,0),lo,hi,C['hair'],.5),('tie',smin(T,0),lo,hi,C['tie'],.5)]
def hair_curl(C):
    """잔곱슬: 머리 겉에 동그란 곱슬을 고르게 붙인다. 겉 크기는 다른 머리와 같아 머리띠가 맞는다."""
    N=230; q=[]
    for i in range(N):
        z=1-2*(i+.5)/N; r=math.sqrt(1-z*z); a=i*2.39996; q.append((r*math.cos(a)*.95,r*math.sin(a)*.86+.08,z*.86+.12))
    keep=[p for p in q if not (p[1]<-.10 and p[2]<.44) and p[2]>-.62 and not (abs(p[0])>.78 and p[1]<.12 and p[2]<-.10)]
    row=[(x,-math.sqrt(max(0,1-x**2-.18))*.86+.05,z) for x,z in ((-.70,.30),(-.50,.40),(-.28,.45),(-.05,.47),(.18,.46),(.40,.42),(.62,.34),(-.60,.56),(-.38,.64),(-.14,.68),(.10,.68),(.34,.65),(.56,.57))]
    side=[(s*x,y,z) for s in (1,-1) for x,y,z in ((.84,-.30,.22),(.92,-.18,.02),(.93,-.10,-.18),(.88,-.34,.44))]
    f=smin([short()]+[sph(HEAD+A(p),.150+.022*((i*7)%3)) for i,p in enumerate(keep+row+side)],.024)
    return [('hair',f,LO,HI,C['hair'],.55)]
def hair_pony(C):
    f=smin([short(),fringe([(-.76,.16,.18),(-.52,.24,.21),(-.24,.32,.22),(.08,.40,.23),(.42,.40,.22),(.70,.26,.18)],(.34,-.30,.92),.66,.02,.03)],.03)
    side=[c([(s*.84,-.24,.34),(s*.95,-.28,-.10),(s*.88,-.38,-.48)],[.13,.12,.035],.06) for s in (1,-1)]
    tail=smin([c([(.30,.34,1.00),(.56,.36,1.36),(.98,.30,1.44),(1.36,.22,1.00),(1.46,.12,.44),(1.30,.04,-.04)],[.17,.26,.32,.32,.24,.05],.14),c([(.56,.40,1.30),(1.02,.46,1.26),(1.26,.40,.74),(1.16,.30,.26)],[.20,.28,.25,.05],.12)],.05)
    tie=smin([e((.40+.17*math.cos(k*math.pi/4),.34+.17*math.sin(k*math.pi/4),1.09-.10*math.cos(k*math.pi/4)),(.115,.115,.115)) for k in range(8)],.03)
    lo,hi=LO,HEAD+A([1.85,1.2,1.95])
    return [('hair',smin([smin([f]+side,.045),tail],.02),lo,hi,C['hair'],.42),('tie',tie,HEAD+A([-.3,-.2,.8]),HEAD+A([.8,.8,1.4]),C['tie'],.55,.3)]
# ---------- 옷 ----------
def wear_sailor(P,C):
    b=smin([torso(),tunic(.78,.385,1.50,.27)],.05); sh=grow(b,.034)
    v=lambda p: np.abs(p[:,0])-(p[:,2]-1.10)*.62
    band=lambda a,z,top: (lambda p: np.maximum(np.maximum(a-v(p),v(p)-z),top-p[:,2]))
    front=lambda a,z: inter(lambda p: band(a,z,1.08)(p)*.8,lambda p: p[:,1]+.02)
    bk=lambda g_: (lambda p: np.maximum(np.maximum(np.abs(p[:,0])-.29-g_,1.10-g_-p[:,2]),-p[:,1]-.02))
    col=inter(sh,smin([front(.0,.20),bk(0)],0)); ln1=inter(grow(b,.046),smin([front(.125,.155),lambda p: np.maximum(bk(-.035)(p),-bk(-.065)(p))],0))
    bow=smin([xf(ell((0,0,0),(.105,.05,.070)),Matrix.Translation((s*.10,-.405,1.12))@R_('Y',-s*16)) for s in (1,-1)]+[sph((0,-.435,1.12),.046)]+[cap((s*.02,-.42,1.10),(s*.085,-.45,.95),.032,.040) for s in (1,-1)],.02)
    return [('top',b,BL,BH,C['shirt'],.66,.3),('collar',col,BL,BH,C['main'],.66,.3),('cord',ln1,BL,BH,'#FFFDF6',.6),('bow',bow,(-.4,-.7,.8),(.4,-.2,1.4),C['tie2'],.5)]
def wear_dungaree(P,C):
    hips=smin([cap((-.14,0,.70),(.14,0,.70),.285),cap((0,0,.78),(0,0,1.10),.335,.29)],.08)
    col=smin([ell((s*.13,-.20,1.49),(.14,.10,.055),) for s in (1,-1)],.02)
    return [('shirt',smin([torso(),col],.03),BL,BH,C['shirt'],.66,.3),('dress',smin([hips,bib()],.05),BL,BH,C['main'],.66,.3),
            ('pocket',rbox((0,-.40,1.25),(.105,.022,.080),.02),(-.3,-.6,1.0),(.3,-.2,1.5),C['mainP'],.66,.3),
            ('button',smin([ell((s*.17,-.40,1.42),(.045,.03,.045)) for s in (1,-1)],0),(-.3,-.5,1.3),(.3,-.3,1.5),C['tie2'],.4)]
def wear_pajama(P,C):
    f=smin([tunic(.66,.43,1.52,.28),rbox((0,-.385,.92),(.12,.05,.09),.03)],.035)
    col=smin([xf(ell((0,0,0),(.155,.075,.085)),Matrix.Translation((s*.135,-.225,1.46))@R_('Y',s*26)) for s in (1,-1)]+[ell((0,.10,1.50),(.30,.20,.07))],.03)
    at=[(-.23,1.22),(.25,1.08),(-.30,.86),(.30,.80),(.19,1.33)]; bk=[(-.17,1.20),(.18,1.28),(.04,.96),(-.26,.84),(.29,.88)]
    st=lambda pts,y: [inter(star((x,0,z),.052,2.0),lambda p,y=y: y*p[:,1]) for x,z in pts]
    stars=inter(grow(f,.014),smin(st(at,1)+st(bk,-1),0))
    btn=smin([ell((0,-y,z),(.036,.026,.036)) for y,z in ((.345,1.28),(.395,1.08))],0)
    return [('top',f,BL,BH,C['main'],.74,.4),('collar',col,BL,BH,C['shirt'],.7,.3),('cord',stars,BL,BH,'#FFE08A',.6),('button',btn,(-.2,-.7,.8),(.2,-.2,1.6),'#FFFDF6',.4)]
def wear_denim(P,C):
    tee=torso(); j=smin([tunic(.86,.400,1.50,.29)],0); gap=lambda p: np.maximum(np.abs(p[:,0])-.095-np.maximum(0,p[:,2]-1.18)*.55,p[:,1])
    hem=lambda p: np.maximum(grow(tunic(.86,.400,1.50,.29),.018)(p),p[:,2]-.93)
    jk=sub(smin([j,hem],.015),gap,.025); col=smin([xf(ell((0,0,0),(.165,.07,.075)),Matrix.Translation((s*.225,-.235,1.44))@R_('Y',s*40)@R_('X',14)) for s in (1,-1)]+[ell((0,.11,1.50),(.31,.21,.075))],.03)
    pk=smin([xf(rbox((0,0,0),(.070,.020,.030),.015),Matrix.Translation((s*.235,-.335,1.20))@R_('Z',s*32)) for s in (1,-1)],0)
    btn=smin([sph((s*.155,-.375+.02*(z>1.1),z),.026) for s in (1,) for z in (1.00,1.14)]+[xf(sph((0,-.028,-.004),.020),Matrix.Translation((s*.235,-.335,1.20))@R_('Z',s*32)) for s in (1,-1)],0)
    sk=skirt(P,.55,.53,1.10)
    return [('shirt',tee,BL,BH,C['shirt'],.66,.3),('skirt',sk,BL,BH,C['dress'],.66,.3),('coat',jk,BL,BH,C['main'],.74,.35),('collar',smin([col,pk],0),BL,BH,C['mainL'],.74,.35),('button',btn,(-.4,-.6,.8),(.4,-.1,1.5),'#F4C66C',.35)]
# ---------- 액세서리 (머리 좌표) ----------
def acc_none(C): return []
def acc_cherry(C):
    a,b=(-.74,-.66,.42),(-.49,-.83,.42)
    top=(-.52,-.70,.76); ch=[sph(HEAD+A(a),.125),sph(HEAD+A(b),.125)]
    st=smin([c([(a[0],a[1],a[2]+.10),(-.65,-.73,.66),top],[.022,.020,.026],0),c([(b[0],b[1],b[2]+.10),(-.49,-.82,.66),top],[.022,.020,.026],0)],0)
    lf=e((-.38,-.77,.80),(.135,.045,.075),('Z',-24),('Y',18)); lo,hi=HEAD+A([-1.0,-1.2,.15]),HEAD+A([-.1,-.3,1.08])
    return [('pin',smin(ch,0),lo,hi,'#EE6A62',.3,.05,.5),('pinhl',smin([sph(HEAD+A(a)+A([-.045,-.095,.055]),.026),sph(HEAD+A(b)+A([-.045,-.100,.055]),.026)],0),lo,hi,'#FFFFFF',.4),('pinstem',smin([st,lf],.01),lo,hi,'#7DBB8A',.5)]
def acc_glasses(C):
    def ring(s):
        P=[tuple(on_face(s*.36+.245*math.cos(t),-.10+.225*math.sin(t),.055)-HEAD) for t in (k*math.pi/12 for k in range(25))]; return c(P,[.026]*25,0)
    y=on_face(.12,-.05,.075)-HEAD; f=[ring(1),ring(-1),c([(-.125,y[1],-.05),(0,y[1]-.02,-.02),(.125,y[1],-.05)],[.024]*3,.02)]
    f+=[c([(s*.60,on_face(s*.60,-.06,.05)[1]-HEAD[1],-.06),(s*.90,-.42,-.03),(s*1.02,-.06,-.04)],[.022]*3,.02) for s in (1,-1)]
    return [('glass',smin(f,0),LO,HI,'#8A5A4A',.35,.05,.35)]
def acc_sprout(C):
    band=c([(1.03*math.cos(t),-.16+.10*math.sin(t),.06+1.02*math.sin(t)) for t in (math.radians(k) for k in range(4,177,9))],[.062]*20,.01)
    stem_=c([(0,-.06,1.06),(.01,-.07,1.20),(0,-.08,1.30)],[.036,.030,.028],.01); lf=[e((s*.165,-.09,1.40),(.19,.055,.105),('Y',-s*30)) for s in (1,-1)]
    ribs=[c([(s*.03,-.145,1.325),(s*.24,-.145,1.44)],[.012,.006],0) for s in (1,-1)]
    return [('band',band,HEAD+A([-1.3,-.6,-.2]),HEAD+A([1.3,.5,1.3]),'#FFFDF6',.6,.3),('sprout',smin([stem_]+[sub(l,r,.012) for l,r in zip(lf,ribs)],.02),HEAD+A([-.6,-.4,.9]),HEAD+A([.6,.3,1.7]),'#86CF9C',.5,.2)]
HAIR=dict(bob=(hair_bob,dict(hair='#6A483E')),braids=(hair_braids,dict(hair='#D99A55',tie='#F47C66')),curl=(hair_curl,dict(hair='#6B473B')),pony=(hair_pony,dict(hair='#C46A4C',tie='#8FD9C0')))
WEAR=dict(sailor=(wear_sailor,dict(shirt='#FFFDF8',main='#6A7EC2',tie2='#F47C66',short='#6A7EC2',shoe='#8E6B5A'),dict(arm='shirt',leg='short',pants=.80)),
          dungaree=(wear_dungaree,dict(shirt='#FFF6E6',main=('gingham','#FFFDF6','#BFE3CF','#84C9A8',5.4,(0,2)),mainP='#A9D9C0',tie2='#FFD866',shoe='#F9A797'),dict(arm='shirt',leg='main',pants=1.0)),
          pajama=(wear_pajama,dict(shirt='#FFFBF4',main='#A9A3E3',shoe='#FFF3DE'),dict(arm='main',long=True,leg='main',pants=1.75)),
          denim=(wear_denim,dict(shirt='#FFFDF6',main='#7FA6D9',mainL='#94B8E6',dress='#FFE3B0',shoe='#F47C66'),dict(arm='main',long=True)))
ACC=dict(none=acc_none,cherry=acc_cherry,glasses=acc_glasses,sprout=acc_sprout)
# 인사: 땋은 머리와 단발이 어깨 앞으로 내려와 팔을 더 벌린다. 서 있을 때는 팔꿈치를 뒤로, 고개를 돌리고 앉았을 때는 앞으로 뺀다
# (네 머리 모두 팔뚝과 손이 머리에 가려지지 않는다).
# 몸 층을 네 머리가 함께 쓰므로 머리마다 다르게 두지 않는다. 완성형 8종은 girl.py의 자세 그대로다.
WAVE=dict(wave=dict(aL=((-.94,.20,1.20),(-1.60,.05,1.82))),wave2=dict(aL=((-.94,.18,1.18),(-1.74,-.06,1.48))),
          sitwave=dict(aL=((-1.04,-.20,1.08),(-1.66,-.05,1.70))),sitwave2=dict(aL=((-1.04,-.20,1.06),(-1.72,-.05,1.46))))
def entry(h,w,a='none'):
    hf,hc=HAIR[h]; wf,wc,wk=WEAR[w]; return dict(col={**SKIN,**hc,**wc},hair=lambda C: hf(C)+ACC[a](C),wear=wf,poses=WAVE,**wk)
for h in HAIR:
    for w in WEAR:
        for a in ACC: CAST_[f'{h}+{w}+{a}']=entry(h,w,a)

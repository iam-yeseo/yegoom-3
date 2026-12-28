"""테마 물건 18종: 체리 다방, 한밤의 작업실, 유리 온실. 좌표와 부르는 법은 furniture.py와 같다
(x가 v축, y가 u축, 0도일 때 등받이는 -y 쪽. 책상은 -x 쪽이 벽이다). 앉는 자리의 높이는 처음부터 있던 소파·스툴과 같다."""
from furniture import *
from girl import star
FACE_F=lambda: Matrix.Rotation(math.radians(180),4,'Z')          # x-z 평면에 그린 것을 +y 쪽으로
red=lambda: mat('cherry','#EE6A62',.32,coat=.5)
redD=lambda: mat('cherryD','#D9574F',.35,coat=.4)
stem=lambda: mat('stem','#7DBB8A',.5)
leaf=lambda: mat('leafA','#7CCBA6',.5,sheen=.12,coat=.08)
leafL=lambda: mat('leafB','#97DABB',.5,sheen=.12,coat=.08)
navy=lambda: mat('navy','#6A76B6',.74,sheen=.5)
navyL=lambda: mat('navyL','#8793CE',.76,sheen=.5)
ink=lambda: mat('ink','#4D5690',.5,coat=.1)
oak=lambda: mat('oak','#B98A66',.5,sheen=.05,coat=.12)
oakD=lambda: mat('oakD','#9C7152',.55,sheen=.05,coat=.08)
moon=lambda: mat('moon','#FFE08A',.6,emit=.38)
rattan=lambda: mat('rattan','#E8C08B',.6,sheen=.15,coat=.05)
rattanD=lambda: mat('rattanD','#CFA06A',.6,sheen=.1)
sage=lambda: mat('sage','#A9CDAF',.72,sheen=.4)
sageL=lambda: mat('sageL','#CDE5CF',.72,sheen=.4)
terra=lambda: mat('terra','#EBA184',.6,sheen=.1)
def crescent(r,d=.10,cut=.80,off=.42,z=.18):
    """x-z 평면의 초승달. 모서리가 둥글다."""
    def f(p):
        a=np.sqrt(p[:,0]**2+p[:,2]**2)-r; b=np.sqrt((p[:,0]-off*r)**2+(p[:,2]-z*r)**2)-r*cut
        m=np.maximum(a,-b); q=np.stack([m+.05,np.abs(p[:,1])-d+.05],-1); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-.05
    return f
def plate(shape,z,h,r=.03):
    """위에서 본 2차원 모양 shape(x,y)을 두께 h로 눕힌다."""
    def f(p):
        q=np.stack([shape(p[:,0],p[:,1])+r,np.abs(p[:,2]-z)-h+r],-1); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-r
    return f
def put(o,M): o.matrix_local=M; return o
def leafat(g,M,k=1.0,m=None):
    """작은 잎 한 장. 끝이 +z."""
    return put(g.sdf(lambda p: sub(ell((0,0,.13),(.095,.035,.155)),cap((0,-.04,.02),(0,-.04,.24),.013,.005),.012)(p/k)*k,A3((-.14,-.08,-.06))*k,A3((.14,.08,.32))*k,m or leaf(),.010),M)
def aim(at,d,face_=(1,1,.5)):
    """끝이 d를 향하고 앞면이 보는 사람을 향하는 자리"""
    up=Vector(d).normalized(); n=Vector(face_); n=(n-up*n.dot(up)).normalized(); x=up.cross(n); return Matrix.Translation(at)@Matrix((x,-n,up)).transposed().to_4x4()

# ---------- 체리 다방 ----------
def cherrychair(at,turn=0):
    g=G('cherrychair',at,turn); w=wood()
    for x in (-1,1):
        for y in (-1,1): g.sdf(cap((x*.34,y*.31,.05),(x*.26,y*.25,.56),.055,.075),(x*.30-.2,y*.28-.2,-.05),(x*.30+.2,y*.28+.2,.7),w)
    g.sdf(cone(.46,.47,.75,.43,.12),(-.6,-.6,.35),(.6,.6,.85),gingham('gcoral','#FFFDF6','#FFD3C9','#F9A797',5.2),.018)
    for s in (1,-1): g.sdf(cap((s*.24,-.35,.55),(s*.26,-.46,1.10),.055),(s*.25-.15,-.6,.45),(s*.25+.15,-.2,1.2),w)
    ch=[ell((s*.285,-.47,1.22),(.305,.155,.295)) for s in (1,-1)]
    dent=smin([ell((s*.285,-.47,1.55),(.09,.12,.075)) for s in (1,-1)],0)
    g.sdf(sub(smin(ch,.02),dent,.05),(-.7,-.7,.85),(.7,-.25,1.6),red(),.016)
    g.sdf(smin([chain([(s*.285,-.47,1.46),(s*.22,-.47,1.70),(.03,-.47,1.90)],[.030,.026,.030],.02) for s in (1,-1)],.02),(-.45,-.6,1.35),(.45,-.35,2.0),stem(),.012)
    leafat(g,Matrix.Translation((.05,-.47,1.88))@Matrix.Rotation(math.radians(66),4,'Y')@FACE_F(),1.35)
    for s in (1,-1): g.sdf(ell((s*.36,-.325,1.33),(.045,.018,.06)),(s*.36-.1,-.4,1.2),(s*.36+.1,-.25,1.45),white(),.008,1)
    return g
def cafetable(at,turn=0):
    g=G('cafetable',at,turn); c=mat('cafe','#FFEBCF',.45,sheen=.05,coat=.15)
    top=lambda x,y: np.sqrt(x**2+y**2)-.66-.030*np.abs(np.cos(np.arctan2(y,x)*6))
    g.sdf(plate(top,.835,.055,.05),(-.85,-.85,.7),(.85,.85,.95),c,.016)
    g.sdf(plate(lambda x,y: np.sqrt(x**2+y**2)-.625,.745,.055,.03),(-.8,-.8,.65),(.8,.8,.85),coral(),.016)
    g.sdf(smin([cap((0,0,.12),(0,0,.74),.075,.085),ell((0,0,.44),(.125,.125,.10))],.06),(-.3,-.3,0),(.3,.3,.85),c,.014)
    g.sdf(smin([cap((.05*math.cos(a),.05*math.sin(a),.17),(.40*math.cos(a),.40*math.sin(a),.055),.075,.060) for a in (math.pi/4+k*math.pi/2 for k in range(4))],.08),(-.6,-.6,-.05),(.6,.6,.3),c,.016)
    return g
def tart_(k,at,c=None):
    """타르트 하나의 부품들: (이름, sdf, 색)"""
    x,y,z=at; r=.27*k
    sh=lambda p: np.maximum(np.sqrt((p[:,0]-x)**2+(p[:,1]-y)**2)-(r-.03*k+(p[:,2]-z)*.35)-.010*k*np.sin(np.arctan2(p[:,1]-y,p[:,0]-x)*18),np.abs(p[:,2]-z-.075*k)-.060*k)-.015*k
    return sh,ell((x,y,z+.135*k),(r*.92,r*.92,.035*k)),[(x+r*.50*math.cos(a+.4),y+r*.50*math.sin(a+.4),z+.185*k) for a in (i*2*math.pi/5 for i in range(5))]+[(x,y,z+.245*k)]
def cherrytart(at,turn=0):
    g=G('cherrytart',at,turn); g.sdf(cone(0,.30,.045,.36,.02),(-.45,-.45,-.03),(.45,.45,.1),white(),.012)
    sh,cu,ch=tart_(1.0,(0,0,.035)); B=((-.36,-.36,0),(.36,.36,.45))
    g.sdf(sh,*B,mat('crust','#D9A06A',.6,sheen=.2),.009); g.sdf(cu,*B,mat('custard','#FFE39A',.45,coat=.2),.010)
    g.sdf(smin([sph(q,.078) for q in ch],0),*B,red(),.008); g.sdf(smin([sph((q[0]+.022,q[1]+.022,q[2]+.060),.012) for q in ch],0),*B,white(),.005,1)
    leafat(g,aim((.02,-.02,.33),(-.35,.35,.75)),.52); leafat(g,aim((.0,.0,.33),(.15,-.40,.70)),.46,leafL()); return g
def showcase(at,turn=0):
    g=G('showcase',at,turn); X,Y,H=.98,.47,1.62; c=mat('case','#FFF6E4',.5,coat=.15); pk=mat('casep','#FBC3BA',.5,coat=.1); gl=mat('caseg','#E6F4F8',.25,sheen=0,coat=.6)
    g.box((0,0,.38),(X,Y,.31),.07,c)
    for i in range(4): g.box((-.72+i*.48,Y-.01,.38),(.205,.035,.22),.03,pk)
    for x in (-1,1):
        for y in (-.30,.30): g.sdf(cap((x*.82,y,.0),(x*.82,y,.10),.07),(x*.82-.12,y-.12,-.08),(x*.82+.12,y+.12,.2),woodD())
    g.box((0,-Y+.03,1.12),(X-.03,.03,.47),.02,gl);      # 뒤판
    for x in (-1,1):
        g.box((x*(X-.035),0,.86),(.022,Y-.05,.19),.02,gl); g.box((x*(X-.035),-.235,1.30),(.022,.20,.30),.02,gl)
        g.box((x*(X-.045),-Y+.045,1.12),(.045,.045,.48),.03,c); g.box((x*(X-.045),Y-.045,.86),(.045,.045,.20),.03,c); g.box((x*(X-.045),.0,1.05),(.045,Y-.02,.03),.025,c)
    g.box((0,-.20,1.09),(X-.07,.23,.025),.02,white()); g.box((0,-.24,H-.02),(X+.04,.27,.060),.05,c)
    aw=smin([ell((-.84+i*.28,.045,H-.085),(.150,.040,.105)) for i in range(7)],.012)
    g.sdf(inter(aw,lambda p: p[:,2]-H+.045),(-1.1,-.05,H-.3),(1.1,.15,H),pk,.012)
    # 위 칸: 타르트 셋, 아래 칸: 둥근 케이크와 조각 케이크
    cr,cu_=mat('crust','#D9A06A',.6,sheen=.2),mat('custard','#FFE39A',.45,coat=.2)
    T3=[tart_(.72,(x,-.17,1.115)) for x in (-.58,0,.58)]; B=((-.9,-.5,1.05),(.9,.2,1.5))
    g.sdf(smin([t[0] for t in T3],0),*B,cr,.012); g.sdf(smin([t[1] for t in T3],0),*B,cu_,.012); g.sdf(smin([sph(q,.060) for t in T3 for q in t[2]],0),*B,red(),.010)
    q=.17; ck=mat('casec','#FFFDF6',.6)
    g.sdf(cone(.70,.24,.90,.24,.05,c=(-.55,q)),(-.9,-.2,.6),(-.2,.5,1.05),ck,.012)
    g.sdf(smin([cone(.88,.25,.935,.24,.03,c=(-.55,q))]+[cap((-.55+.24*math.cos(a),q+.24*math.sin(a),.90),(-.55+.245*math.cos(a),q+.245*math.sin(a),.84-.03*(i%3)),.032) for i,a in enumerate(k*math.pi/6 for k in range(12))],.03),(-.9,-.2,.7),(-.2,.5,1.02),mat('caseb','#F9A797',.35,coat=.4),.011)
    g.sdf(sph((-.55,q,.97),.055),(-.7,0,.88),(-.4,.35,1.06),red(),.009)
    for i,x in enumerate((.10,.58)):
        g.box((x,q,.76),(.15,.19,.055),.02,mat('sponge','#FFDFA6',.8)); g.box((x,q,.83),(.15,.19,.022),.01,mat('jam','#F9A797',.5)); g.box((x,q,.885),(.15,.19,.040),.03,white()); g.sdf(sph((x,q+.07,.955),.050),(x-.1,q-.05,.88),(x+.1,q+.2,1.03),red(),.009)
    return g
def tulip(at,turn=0):
    g=G('tulip',at,turn); gr=mat('tulipg','#8FCF9F',.5,sheen=.1,coat=.1)
    g.sdf(cone(0,.34,.10,.27,.045),(-.5,-.5,-.04),(.5,.5,.2),mat('tulipb','#FFF3DE',.5,coat=.1),.016)
    g.sdf(chain([(0,0,.08),(-.03,.03,.55),(.03,-.03,1.0),(0,0,1.40)],[.055,.050,.046,.050],.05),(-.25,-.25,0),(.25,.25,1.55),gr,.014)
    S=Vector((-1,1,0)).normalized()
    for s,z,h in ((1,.10,2.5),(-1,.12,2.0)): leafat(g,aim(tuple(S*s*.03+Vector((0,0,z))),tuple(S*s*.50+Vector((0,0,.92)))),h,gr)
    out=mat('tulipo','#FA8B86',.5,sheen=.1,coat=.15,emit=.10); inn=mat('tulipi','#FFE9A8',.6,emit=.7)
    P=[xf(smin([ell((0,0,-.06),(.225,.075,.30)),cap((0,.01,.12),(0,.035,.345),.10,.035)],.10),Matrix.Rotation(a,4,'Z')@Matrix.Translation((0,.215,1.70))@Matrix.Rotation(math.radians(-6),4,'X')) for a in (k*math.pi/3+math.pi/12 for k in range(6))]
    cup=smin([smin(P,.018),ell((0,0,1.54),(.27,.27,.20))],.05)
    g.sdf(sub(cup,ell((0,0,1.98),(.200,.200,.42)),.02),(-.5,-.5,1.2),(.5,.5,2.2),out,.015); g.sdf(sph((0,0,1.74),.15),(-.3,-.3,1.5),(.3,.3,1.95),inn,.012)
    return g
# ---------- 한밤의 작업실 ----------
def navysofa(at,turn=0):
    g=G('navysofa',at,turn); a,b=navy(),navyL()
    g.sdf(rbox((0,-.02,.38),(1.18,.60,.20),.10),(-1.3,-.8,.1),(1.3,.8,.8),a)
    back=smin([rbox((0,-.46,1.02),(1.10,.17,.62),.15),ell((0,-.46,1.55),(.78,.17,.30))],.14)
    pin=[(x,z) for z,xs in ((1.52,(-.40,0,.40)),(1.22,(-.70,-.24,.24,.70)),(.94,(-.46,0,.46))) for x in xs]
    g.sdf(sub(back,smin([ell((x,-.28,z),(.075,.055,.075)) for x,z in pin],0),.10),(-1.3,-.8,.3),(1.3,-.1,2.0),a,.018)
    g.sdf(smin([sph((x,-.315,z),.036) for x,z in pin],0),(-.9,-.45,.8),(.9,-.2,1.7),gold(),.010)
    for s in (1,-1):
        wing=smin([rbox((s*1.13,-.30,1.06),(.115,.30,.52),.11),ell((s*1.13,-.34,1.46),(.115,.24,.22)),rbox((s*1.11,.08,.60),(.155,.54,.30),.12)],.12)
        g.sdf(wing,(s*1.12-.35,-.85,.15),(s*1.12+.35,.85,1.85),a,.018)
    g.sdf(smin([rbox((x,.14,.60),(.465,.50,.135),.105) for x in (-.48,.48)],0),(-1.1,-.5,.3),(1.1,.8,.9),b)
    for x in (-1,1):
        for y in (-.48,.48): g.sdf(cap((x*1.0,y,.03),(x*.96,y,.22),.045,.075),(x*.98-.15,y-.15,-.05),(x*.98+.15,y+.15,.35),oakD())
    M=Matrix.Translation((-.60,-.10,1.00))@Matrix.Rotation(math.radians(16),4,'X')@FACE_F()
    put(g.sdf(crescent(.27,.10,.74,.50,.24),(-.4,-.2,-.4),(.4,.2,.4),mat('moonp','#FFE08A',.75,sheen=.4),.014),M)
    th=grow(smin([rbox((1.11,.20,.60),(.155,.26,.30),.12)],0),.030)                    # 팔걸이에 걸친 담요
    g.sdf(inter(th,lambda p: np.maximum(.52-p[:,2]+.03*np.sin(p[:,1]*40),np.abs(p[:,1]-.22)-.20)),(.8,-.1,.3),(1.4,.6,1.1),two('throw','#EDE6FD','#CFC0F6',7,1),.014)
    return g
def writingdesk(at,turn=0):
    g=G('writingdesk',at,turn); w,d=oak(),oakD(); l=mat('oakL','#CDA07C',.5,sheen=.05,coat=.12); X,Y,H=.60,1.25,1.36
    g.box((0,0,H-.06),(X,Y,.075),.05,w)
    g.box((-.03,.80,.68),(X-.08,.40,.58),.05,w)
    for z in (1.02,.64,.28): g.box((X-.10,.80,z),(.045,.33,.15),.04,l); g.sdf(sph((X-.035,.80,z),.045),(X-.12,.7,z-.1),(X+.05,.9,z+.1),gold(),.010)
    for x in (-1,1): g.sdf(smin([cap((x*(X-.12),-Y+.13,.05),(x*(X-.12),-Y+.13,H-.14),.055,.080),ell((x*(X-.12),-Y+.13,.62),(.10,.10,.08))],.05),(x*(X-.12)-.18,-Y-.02,-.05),(x*(X-.12)+.18,-Y+.32,H),w)
    g.box((-X+.07,-.22,.95),(.04,.68,.26),.03,d)
    g.box((-X+.13,0,H+.22),(.11,Y-.06,.035),.025,w)                                    # 뒤쪽 낮은 칸막이
    for y in (-Y+.08,-.42,.42,Y-.08): g.box((-X+.13,y,H+.12),(.105,.030,.12),.02,w)
    pw=mat('page','#FFFBF0',.75); ln_=mat('pagel','#F2A493',.7); tx=mat('pagei','#6A76B6',.6)
    for i,(y,z,a) in enumerate(((-.88,.075,0),(-.74,.075,0),(-.60,.13,0))): g.box((-X+.14,y,H+.02+z*.6),(.09,.055,.055),.02,[mat('env1','#C9C3EE',.7),mat('env2','#FFE08A',.7),pw][i],3)
    for i,(a,x,y) in enumerate(((-9,.10,-.04),(4,.12,.02))):                            # 원고지
        M=Matrix.Translation((x,y,H+.022+i*.012))@Matrix.Rotation(math.radians(a),4,'Z'); put(g.box((0,0,0),(.27,.37,.008),.006,pw,2),M)
    for k in range(6): put(g.box((0,0,0),(.003,.32,.003),.001,ln_,1),M@Matrix.Translation((-.20+k*.08,0,.010)))
    for k in range(9): put(g.box((0,0,0),(.20,.003,.003),.001,ln_,1),M@Matrix.Translation((0,-.32+k*.08,.010)))
    for k in range(4):
        for j in range([7,8,5,3][k]): put(g.sdf_once('glyph',ell((0,0,0),(.017,.020,.006)),(-.03,-.03,-.01),(.03,.03,.01),tx,(0,0,0),0,.004),M@Matrix.Translation((-.16+k*.08,-.28+j*.08,.012)))
    g.sdf(cap((.26,.22,H+.06),(.02,.40,H+.10),.022,.018),(-.1,.1,H),(.4,.55,H+.2),ink(),.008); g.sdf(cap((.30,.19,H+.045),(.26,.22,H+.06),.006,.020),(.2,.1,H),(.4,.3,H+.12),gold(),.006,1)
    return g
def moonlamp(at,turn=0):
    g=G('moonlamp',at,turn); go=mat('brass','#F2CF86',.35,coat=.35)
    g.sdf(smin([cone(0,.34,.10,.28,.045),ell((0,0,.12),(.14,.14,.07))],.05),(-.5,-.5,-.04),(.5,.5,.3),ink(),.016)
    S=Vector((-1,1,0)).normalized(); q=lambda s,z: tuple(S*s+Vector((0,0,z)))
    g.sdf(chain([q(0,.10),q(-.02,.60),q(-.03,1.16)],[.034,.030,.034],.02),(-.2,-.2,.05),(.2,.2,1.25),go,.010)
    M=toward(0,1.62,0); put(g.sdf(crescent(.52,.13,.80,.40,.22),(-.62,-.2,-.62),(.62,.2,.62),moon(),.016),M)
    smile(g,0,0,.72,front=M@Matrix.Translation((-.33,-.135,-.10))@Matrix.Rotation(math.radians(-4),4,'Y'))
    put(g.sdf(cap((.115,0,.44),(.115,0,.14),.008),(.05,-.05,.05),(.2,.05,.5),go,.005,1),M); put(g.sdf(thin(star((0,0,0),.12),.035),(-.2,-.1,-.2),(.2,.1,.2),mat('moonst','#FFC94F',.4,coat=.2,emit=.15),.009),M@Matrix.Translation((.115,0,.02)))
    return g
def inkbottle(at,turn=0):
    g=G('inkbottle',at,turn); b=mat('inkg','#5C67A8',.18,sheen=0,coat=.8)
    g.sdf(smin([rbox((0,0,.135),(.165,.165,.13),.055),cone(.22,.095,.36,.09,.02)],.04),(-.25,-.25,-.03),(.25,.25,.45),b,.008)
    g.sdf(cone(.325,.115,.385,.115,.02),(-.2,-.2,.28),(.2,.2,.45),gold(),.007)
    for a in (0,90): put(g.box((0,0,0),(.095,.006,.07),.005,cream(),2),Matrix.Rotation(math.radians(a),4,'Z')@Matrix.Translation((0,.168 if a==0 else -.168,.13)))
    put(g.sdf(heartf(.040),(-.08,-.05,-.07),(.08,.05,.07),coral(),.005),Matrix.Translation((0,.172,.13))@FACE_F()); put(g.sdf(heartf(.040),(-.08,-.05,-.07),(.08,.05,.07),coral(),.005),Matrix.Translation((.172,0,.13))@Matrix.Rotation(math.radians(90),4,'Z'))
    # 깃펜
    M=aim((-.01,.01,.30),(-.34,.34,.80)); fw=mat('quill','#FFFDF8',.8,sheen=.4)
    fe=sub(ell((.02,0,.42),(.095,.022,.27)),smin([xf(ell((0,0,0),(.09,.1,.010)),Matrix.Translation((.10,0,z))@Matrix.Rotation(math.radians(-38),4,'Y')) for z in (.30,.42,.54)],0),.01)
    put(g.sdf(fe,(-.12,-.06,.1),(.16,.06,.75),fw,.007),M); put(g.sdf(cap((0,0,-.05),(.02,0,.62),.011,.005),(-.04,-.03,-.1),(.06,.03,.7),mat('quills','#E9D3B4',.5),.005,1),M)
    return g
def moonrug(at,turn=0):
    g=G('moonrug',at,turn); ci=lambda r,w=0,n=0: (lambda x,y: np.sqrt(x**2+y**2)-r-w*np.abs(np.sin(np.arctan2(y,x)*n/2)))
    B=((-1.4,-1.4,-.05),(1.4,1.4,.14))
    for i,(r,z,c,w,n) in enumerate(((1.24,.022,'#EDE6FD',.045,28),(1.13,.036,'#B4B7E4',0,0),(.94,.047,'#949ED6',0,0),(.74,.058,'#7480BE',0,0))): g.sdf(plate(ci(r,w,n),z,.03,.025),*B,mat('halo%d'%i,c,.92,sheen=.5),.018)
    a=math.radians(135); cr=crescent(.42,.5,.80,.42,.20)
    def flat(p):                                                                        # 보는 사람에게 바로 선 달
        x=p[:,0]*math.cos(a)+p[:,1]*math.sin(a); y=-(p[:,0]+p[:,1])/math.sqrt(2); m=cr(np.stack([x,np.zeros_like(x),y],-1)); q=np.stack([m+.02,np.abs(p[:,2]-.088)-.016+.01],-1); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-.01
    g.sdf(flat,(-.6,-.6,.05),(.6,.6,.13),mat('rugmoon','#FFEBB0',.9,sheen=.5),.012)
    st=mat('rugstar','#FFFBEA',.9,sheen=.4)
    for x,y,k in ((.36,-.20,.13),(.08,-.50,.09),(-.36,.56,.10),(1.00,.10,.10),(-.98,.26,.11),(.30,.98,.09),(-.22,-1.0,.11)): g.sdf(plate(lambda X,Y,x=x,y=y,k=k: np.abs(X-x)**.62*k**.38+np.abs(Y-y)**.62*k**.38-k,.066,.030,.008),(x-.16,y-.16,.0),(x+.16,y+.16,.12),st,.008,1)
    return g
# ---------- 유리 온실 ----------
def weave(f,kx=30,kz=30,d=.012,ax=(0,2)): return lambda p: f(p)-d*np.sin(p[:,ax[0]]*kx)*np.sin(p[:,ax[1]]*kz)
def rattanbench(at,turn=0):
    g=G('rattanbench',at,turn); r,d=rattan(),rattanD()
    g.sdf(weave(rbox((0,0,.36),(1.12,.56,.14),.07),26,26,.010),(-1.25,-.7,.15),(1.25,.7,.6),r,.018)
    arch=lambda p: np.maximum(ell((0,0,.60),(1.10,1,.80))(np.stack([p[:,0],np.zeros(len(p)),p[:,2]],-1)),np.maximum(np.abs(p[:,1]+.50+.10*(p[:,2]-.5))-.045,.44-p[:,2]))-.015
    g.sdf(weave(arch,24,24,.014),(-1.25,-.85,.35),(1.25,-.3,1.55),r,.016)
    rim=[(1.12*math.cos(t),-.50-.10*(.60+.80*math.sin(t)-.5),.58+.82*math.sin(t)) for t in (math.radians(k) for k in range(0,181,5))]
    g.sdf(chain(rim,[.060]*len(rim),.02),(-1.35,-.85,.4),(1.35,-.3,1.6),d,.016)
    for s in (1,-1):                                                                    # 둥근 고리 팔걸이
        lo=[(s*1.12,-.50,.62),(s*1.17,-.30,.92),(s*1.18,.02,1.00),(s*1.17,.34,.92),(s*1.14,.54,.66),(s*1.10,.54,.36)]
        g.sdf(chain(lo,[.062]*6,.04),(s*1.15-.25,-.75,.2),(s*1.15+.25,.75,1.2),d,.016)
        g.sdf(smin([cap((s*1.13,y,.42),(s*1.17,y*.92,.94-.10*abs(y)),.026) for y in (-.18,.02,.22)],0),(s*1.15-.15,-.35,.3),(s*1.15+.15,.4,1.05),r,.012,1)
        for y in (-.42,.42): g.sdf(smin([cap((s*.98,y,.03),(s*.96,y,.34),.055,.065)],0),(s*.97-.15,y-.15,-.05),(s*.97+.15,y+.15,.45),d)
    g.sdf(smin([rbox((0,.10,.58),(1.00,.44,.13),.115)],0),(-1.15,-.5,.35),(1.15,.7,.8),sage(),.018)
    g.sdf(smin([cap((s,.545,.60),(s+.26,.545,.60),.012) for s in np.arange(-.86,.75,.36)],0),(-1,.5,.5),(1,.62,.7),sageL(),.008,1)
    M=Matrix.Translation((.56,-.14,.98))@Matrix.Rotation(math.radians(18),4,'X')@FACE_F()
    put(g.sdf(ell((0,0,0),(.27,.105,.27)),(-.38,-.2,-.38),(.38,.2,.38),mat('leafp','#7FC08F',.75,sheen=.4),.012),M)          # 새싹을 수놓은 둥근 쿠션
    put(g.sdf(inter(smin([cap((0,0,-.13),(0,0,.0),.018)]+[xf(ell((0,0,.085),(.050,.2,.095)),Matrix.Rotation(math.radians(q),4,'Y')) for q in (-48,48)],.01),grow(ell((0,0,0),(.27,.105,.27)),.012)),(-.3,-.2,-.2),(.3,0,.2),mat('leafq','#F2F8E8',.8,sheen=.3),.009),M)
    M=Matrix.Translation((-.60,-.13,.95))@Matrix.Rotation(math.radians(18),4,'X')@Matrix.Rotation(math.radians(-8),4,'Y'); put(g.sdf(rbox((0,0,0),(.25,.105,.22),.095),(-.4,-.25,-.35),(.4,.25,.35),mat('pillc','#FFF6E2',.8,sheen=.4),.014),M)
    return g
def pot(g,x,y,z,r=.17,h=.24,m=None): g.sdf(smin([cone(z,r*.72,z+h,r,.03,c=(x,y)),cone(z+h-.06,r*1.08,z+h+.01,r*1.10,.025,c=(x,y))],.015),(x-.28,y-.28,z-.05),(x+.28,y+.28,z+h+.1),m or terra(),.011); g.sdf(ell((x,y,z+h),(r*.92,r*.92,.03)),(x-.25,y-.25,z+h-.06),(x+.25,y+.25,z+h+.06),mat('soil','#9A6B52',.9),.011,1)
def plantstand(at,turn=0):
    g=G('plantstand',at,turn); w=mat('stand','#FFFBF2',.55,coat=.1); X=.94; S=[(.34,.36),(.0,.76),(-.34,1.16)]
    for y,z in S:
        for k in (-1,0,1): g.box((0,y+k*.108,z),(X,.047,.035),.022,w,3)
        g.box((0,y,z-.05),(X-.06,.13,.03),.02,w,2)
    for s in (1,-1):
        g.sdf(smin([cap((s*(X-.10),.48,.03),(s*(X-.10),-.42,1.14),.040),cap((s*(X-.10),-.46,.03),(s*(X-.10),-.46,1.16),.040)]+[cap((s*(X-.10),y+.12,z-.06),(s*(X-.10),-.46,z-.06),.030) for y,z in S],0),(s*(X-.10)-.1,-.6,-.05),(s*(X-.10)+.1,.6,1.3),w,.013)
    gA,gB=leaf(),leafL(); cr,co=mat('potc','#FFE3BC',.55,coat=.1),mat('potb','#BBDDF6',.5,coat=.15)
    # 앞줄: 선인장과 다육, 가운데: 튤립과 잎, 뒷줄: 덩굴과 큰 잎
    pot(g,-.52,.34,.395,.17,.20,cr); g.sdf(smin([ell((-.52,.34,.80),(.115,.115,.22)),chain([(-.52,.36,.76),(-.35,.38,.78),(-.34,.38,.90)],[.05,.055,.055],.03)],.03),(-.75,.1,.55),(-.2,.6,1.1),mat('cact','#8CC9A0',.6,sheen=.2),.012); g.sdf(smin([ell((-.52+.045*math.cos(k*1.257),.34+.045*math.sin(k*1.257),1.02),(.04,.04,.022)) for k in range(5)],.01),(-.7,.2,.95),(-.4,.5,1.1),mat('cfl','#FFB3BE',.6),.008,1)
    pot(g,.44,.34,.395,.19,.17,terra())
    for i in range(12):
        a=i*2.4; r=.03+.011*i; leafat(g,aim((.44+r*math.cos(a),.34+r*math.sin(a),.57),(math.cos(a)*(.2+i*.07),math.sin(a)*(.2+i*.07),.55)),.62-.012*i,mat('succ','#A7D8C0',.6,sheen=.2) if i%2 else mat('succ2','#C5E6CF',.6,sheen=.2))
    pot(g,-.10,0,.795,.17,.22,co)
    for i,(dx_,dy_,h,c) in enumerate(((-.07,.05,.34,'#FF9F98'),(.08,-.03,.40,'#FFD866'),(.02,.09,.27,'#FFFBF2'))):
        q=(-.10+dx_*1.5,dy_*1.5,1.03+h); g.sdf(cap((-.10+dx_*.4,dy_*.4,1.0),q,.016),(-.4,-.3,.95),(.2,.3,1.5),stem(),.009,1); g.sdf(sub(smin([ell((q[0]+.022*math.cos(k*2.09),q[1]+.022*math.sin(k*2.09),q[2]+.035),(.048,.048,.080)) for k in range(3)],.02),ell((q[0],q[1],q[2]+.13),(.045,.045,.06)),.01),(q[0]-.12,q[1]-.12,q[2]-.08),(q[0]+.12,q[1]+.12,q[2]+.15),mat('tl'+c,c,.5,coat=.1),.009)
    for a in (.4,2.4,4.4): leafat(g,aim((-.10,0,1.0),(math.cos(a)*.35,math.sin(a)*.35,.7)),.95,gB)
    pot(g,-.55,-.34,1.195,.18,.24,terra())
    for i in range(9): a=i*2.39; t=.25+.10*(i%4); leafat(g,aim((-.55,-.34,1.42),(math.cos(a)*t,math.sin(a)*t,.75)),1.55-.07*i,gA if i%2 else gB)
    pot(g,.52,-.34,1.195,.18,.22,cr)
    for j,a in enumerate((.75,1.7,-.25,2.7)):
        P=[(.52,-.34,1.42),(.52+.16*math.cos(a),-.34+.16*math.sin(a),1.50),(.52+.27*math.cos(a),-.34+.27*math.sin(a),1.32),(.52+.29*math.cos(a),-.34+.29*math.sin(a),1.08-.10*(j%2))]; g.sdf(chain(P,[.018]*4,.02),(.1,-.75,.9),(.95,.1,1.6),stem(),.011,1)
        for k in range(1,4):
            for s in (1,-1): leafat(g,aim(P[k],(math.cos(a+s*1.1)*.5,math.sin(a+s*1.1)*.5,-.15 if k>1 else .4)),.60,gB if (k+j)%2 else gA)
    for i in range(6): a=i*1.05; leafat(g,aim((.52,-.34,1.42),(math.cos(a)*.35,math.sin(a)*.35,.6)),.75,gA if i%2 else gB)
    return g
def lemontree(at,turn=0):
    g=G('lemontree',at,turn)
    g.sdf(sub(smin([cone(.0,.27,.46,.37,.06),cone(.36,.41,.50,.42,.05)],.03),cone(.42,.32,.8,.33,.03),.02),(-.55,-.55,-.05),(.55,.55,.6),mat('potw','#FFF9EE',.45,coat=.2),.014)
    for z in (.16,.28): g.sdf(lambda p,z=z: np.sqrt((np.sqrt(p[:,0]**2+p[:,1]**2)-(.27+.10*z/.46+.022))**2+(p[:,2]-z)**2)-.016,(-.5,-.5,.05),(.5,.5,.4),mat('potbl','#A9CBEF',.45,coat=.2),.010,1)
    g.sdf(ell((0,0,.42),(.33,.33,.06)),(-.4,-.4,.3),(.4,.4,.55),mat('soil','#9A6B52',.9)); g.sdf(chain([(0,0,.40),(.03,-.03,.75),(0,0,1.10)],[.060,.050,.055],.04),(-.2,-.2,.35),(.2,.2,1.2),oak(),.012)
    B=[(0,0,1.44,.40),(.26,-.26,1.34,.27),(-.26,.26,1.34,.27),(.22,.22,1.28,.27),(-.2,-.2,1.42,.30),(.10,-.12,1.70,.27),(-.14,.12,1.66,.25)]
    cr=smin([sph(b[:3],b[3]) for b in B],.08); g.sdf(lambda p: cr(p)-.022*np.sin(p[:,0]*19)*np.sin(p[:,1]*19)*np.sin(p[:,2]*19),(-.75,-.75,.9),(.75,.75,2.1),mat('lemonl','#86C98F',.6,sheen=.25),.018)
    F=Vector((1,1,.45)).normalized(); S=Vector((-1,1,0)).normalized(); U=F.cross(S)*-1; U=U if U.z>0 else -U; ye=mat('lemon','#FFDB57',.42,coat=.25)
    def on(s,u,push=0,R=Matrix.Identity(3)):                                             # 나무 겉면의 한 점. R이 없으면 0도일 때 보는 사람 쪽
        f=R@F; q=Vector((0,0,1.45))+R@S*s+U_(R)*u+f*1.0
        for _ in range(60):
            d=float(cr(A3([tuple(q)]))[0]);
            if d<.004: break
            q-=f*d*.9
        return q+f*push
    U_=lambda R: R@U; fw=mat('petalw','#FFFDF6',.7)
    # 돌려도 앞에 열매와 꽃이 보인다. 첫 줄이 0도의 앞쪽이고, 0도에서는 그것만 단다(승인된 그림 그대로)
    for k,(fruit,bloom) in enumerate((
        (((-.30,.16,14),(.10,.30,-10),(.34,-.02,20),(-.06,-.06,0),(-.42,-.16,-18),(.18,-.30,8)),((-.14,.42),(.40,.22),(.02,-.24),(-.24,-.02))),
        (((-.12,.26,-12),(.16,.04,16),(-.18,-.14,8),(.08,-.32,-6)),((.12,.38),(-.02,-.02))),
        (((.26,.20,12),(-.12,.32,-8),(-.32,-.04,18),(.06,.00,-4),(.30,-.22,10),(-.14,-.30,-14)),((.04,.46),(-.34,.24),(.24,-.02),(-.04,-.18))),
        (((.14,.28,10),(-.16,.08,-16),(.12,-.10,6),(-.10,-.30,14)),((-.10,.40),(.02,.08))))[:None if turn else 1]):
        R=Matrix.Rotation(k*math.pi/2,3,'Z'); u_=U_(R); s_=R@S; f_=R@F; on_=lambda s,u,push: on(s,u,push,R)
        for i,(s,u,lean) in enumerate(fruit): put(g.sdf(smin([ell((0,0,0),(.088,.088,.108)),cap((0,0,-.09),(0,0,-.128),.030,.016)],.03),(-.15,-.15,-.18),(.15,.15,.15),ye,.010),Matrix.Translation(on_(s,u,.03))@Matrix.Rotation(math.radians(lean),4,'X')); leafat(g,aim(tuple(on_(s,u,.05)+u_*.10),tuple(s_*(.5 if i%2 else -.5)+u_*.35)),.62,leafL())
        for s,u in bloom:
            q=on_(s,u,.015); g.sdf(smin([ell(tuple(q+s_*.034*math.cos(j*1.257)+u_*.034*math.sin(j*1.257)),(.030,.030,.030)) for j in range(5)],.01),tuple(q-Vector((.1,.1,.1))),tuple(q+Vector((.1,.1,.1))),fw,.008,1); g.sdf(sph(tuple(q+f_*.022),.018),tuple(q-Vector((.06,.06,.06))),tuple(q+Vector((.06,.06,.06))),mat('petalc','#FFD25E',.6),.006,1)
    return g
def mister(at,turn=0):
    g=G('mister',at,turn); b=mat('mistb','#BFE3CB',.22,sheen=0,coat=.7); h=mat('misth','#FFFDF6',.45,coat=.2)
    g.sdf(smin([cone(0,.155,.27,.150,.05),cone(.24,.09,.36,.052,.03)],.05),(-.25,-.25,-.04),(.25,.25,.45),b,.008); g.sdf(cone(.335,.066,.40,.064,.012),(-.12,-.12,.3),(.12,.12,.44),gold(),.006)
    g.sdf(smin([rbox((0,.035,.455),(.050,.115,.042),.028),cap((0,.14,.455),(0,.175,.455),.026,.020)],.02),(-.12,-.15,.36),(.12,.25,.55),h,.007)
    g.sdf(chain([(0,.075,.425),(0,.100,.355),(0,.082,.295)],[.018,.017,.015],.01),(-.05,.03,.25),(.05,.15,.46),coral(),.006,1)
    for q in (Matrix.Translation((0,.156,.10))@FACE_F(),Matrix.Translation((.156,0,.10))@Matrix.Rotation(math.radians(90),4,'Z')): leafat(g,q,.55)
    return g
def leafrug(at,turn=0):
    """몬스테라 잎 모양 러그. 잎끝이 +y(+u)."""
    g=G('leafrug',at,turn)
    def outline(k=1.0):
        def f(x,y):
            X,Y=x/1.02,(y+.10)/1.32; a=np.arctan2(np.abs(X),Y); r=np.sqrt(X**2+Y**2)
            R=1.0+.12*np.cos(a)-.05*np.cos(3*a)-.42*np.exp(-((a-np.pi)/.26)**2)+.10*np.exp(-(a/.22)**2)
            for c,w,d in ((.62,.070,.30),(1.08,.075,.36),(1.56,.080,.34),(2.05,.080,.26)): R=R-d*np.exp(-((a-c)/w)**2)
            return (r-R*k)*.62
        return f
    B=((-1.35,-1.7,-.05),(1.35,1.7,.14)); g.sdf(plate(outline(1.0),.022,.034,.025),*B,mat('lrA','#7FC29B',.92,sheen=.5),.016); g.sdf(plate(outline(.90),.036,.032,.02),*B,mat('lrB','#A3D8B4',.92,sheen=.5),.016)
    v=[chain([(0,-1.10,.075),(0,0,.075),(0,1.18,.075)],[.040,.034,.012],0)]+[cap((0,y0,.075),(s*x1,y1,.072),.022,.010) for s in (1,-1) for y0,x1,y1 in ((-.62,.66,-.50),(-.24,.74,.02),(.16,.66,.50),(.52,.44,.92))]
    g.sdf(smin(v,.02),*B,mat('lrV','#E6F5E4',.92,sheen=.4),.012); return g

# ---------- 벽 장식 (처음에는 오른쪽 벽) ----------
WALLP.update(menuboard=(3.4,3.0),starmap=(3.6,3.1),ivy=(3.4,3.5))
def menuboard():
    u,z=WALLP['menuboard']; g=G('menuboard',(0,u,z)); Y,Z=.62,.80; w=wood()
    g.box((.06,0,0),(.055,Y,Z),.05,w); g.box((.115,0,0),(.012,Y-.09,Z-.09),.01,mat('chalk','#6C8F80',.85),2)
    g.sdf(smin([cap((.05,s*.40,Z-.02),(.05,0,Z+.32),.016) for s in (1,-1)],0),(-.02,-.5,.6),(.12,.5,1.2),mat('string','#D9A877',.7),.010,1); g.sdf(sph((.07,0,Z+.33),.050),(-.02,-.1,1.0),(.2,.1,1.25),gold(),.010)
    ch=mat('chalkw','#FFFBF0',.9); cp=mat('chalkp','#FFB9B0',.9); cy=mat('chalky','#FFE39A',.9); x=.134
    # 찻잔과 김
    g.sdf(smin([chain([(x,-.42,.40),(x,-.40,.20),(x,-.12,.20),(x,-.10,.40),(x,-.42,.40)],[.017]*5,0),chain([(x,-.10,.35),(x,-.01,.33),(x,-.02,.24),(x,-.11,.24)],[.015]*4,0)]+[chain([(x,y,.48),(x,y+.025,.53),(x,y-.02,.58),(x,y+.01,.63)],[.012]*4,0) for y in (-.33,-.20)],0),(.09,-.55,.1),(.18,.1,.7),ch,.007,1)
    g.sdf(smin([sph((x,.17,.27),.062),sph((x,.34,.25),.062)],0),(.05,.05,.15),(.22,.45,.35),cp,.008,1); g.sdf(chain([(x,.18,.33),(x,.24,.50),(x,.33,.31)],[.012]*3,0),(.09,.1,.25),(.18,.45,.6),ch,.007,1)
    L=[]
    for i,z0 in enumerate((.02,-.17,-.36)): L+=[cap((x,-.42,z0),(x,[-.02,.06,-.08][i],z0),.018),cap((x,.26,z0),(x,.42,z0),.018)]
    g.sdf(smin(L,0),(.09,-.55,-.5),(.18,.55,.1),ch,.007,1); g.sdf(chain([(x,-.44,-.56),(x,-.22,-.52),(x,0,-.56),(x,.22,-.52),(x,.44,-.56)],[.014]*5,.02),(.09,-.55,-.65),(.18,.55,-.45),cy,.007,1)
    g.box((.15,0,-Z+.02),(.09,Y-.06,.030),.02,w); g.sdf(smin([cap((.17,-.20,-Z+.075),(.17,-.05,-Z+.075),.024)],0),(.1,-.3,-.85),(.24,.05,-.65),ch,.007,1); g.sdf(cap((.17,.06,-Z+.075),(.17,.16,-Z+.075),.024),(.1,0,-.85),(.24,.25,-.65),cp,.007,1)
    return g
def starmap():
    u,z=WALLP['starmap']; g=G('starmap',(0,u,z)); Y,Z=.86,.62; x=.082; go=mat('mapg','#FFE08A',.5,emit=.25); wt=mat('mapw','#FFFDF0',.5,emit=.35)
    g.sdf(lambda p: rbox((.05,0,0),(.022,Y,Z),.015)(np.stack([p[:,0]-.010*np.sin(p[:,1]*5+1),p[:,1],p[:,2]],-1)),(-.02,-1,-.8),(.14,1,.8),mat('mapn','#6A76B6',.85,sheen=.1),.014)
    for s in (1,-1): g.sdf(smin([cap((.07,-Y-.05,s*Z),(.07,Y+.05,s*Z),.050)]+[sph((.07,q*(Y+.09),s*Z),.070) for q in (1,-1)],0),(-.03,-1.1,s*Z-.12),(.18,1.1,s*Z+.12),oak(),.012)
    g.sdf(smin([cap((.05,s*.5,Z+.02),(.05,0,Z+.34),.014) for s in (1,-1)],0),(0,-.6,.6),(.1,.6,1.05),mat('string','#D9A877',.7),.010,1); g.sdf(sph((.07,0,Z+.35),.050),(-.02,-.1,.85),(.15,.1,1.1),gold(),.010)
    ring=lambda r,t: (lambda p: np.sqrt((np.sqrt(p[:,1]**2+(p[:,2]-.06)**2)-r)**2+(p[:,0]-x)**2)-t)
    g.sdf(smin([ring(.44,.009),ring(.30,.007)],0),(.05,-.6,-.5),(.12,.6,.6),mat('mapr','#A7B0E2',.7),.006,1)
    A_=[(-.66,.34),(-.42,.42),(-.22,.24),(.02,.30),(.10,.06),(-.12,-.04),(-.22,.24)]; B_=[(.34,.40),(.56,.24),(.48,-.02),(.68,-.18)]
    for P in (A_,B_): g.sdf(chain([(x,y,q) for y,q in P],[.009]*len(P),0),(.05,-.8,-.4),(.12,.8,.55),go,.006,1)
    for i,(y,q) in enumerate(A_[:-1]+B_): put(g.sdf(thin(star((0,0,0),.028+.022*(i%3==0),.0),.02),(-.13,-.06,-.13),(.13,.06,.13),wt,.006,1),Matrix.Translation((x+.01,y,q))@Matrix.Rotation(math.radians(90),4,'Z'))
    for i,o in enumerate((.95,.62,0,-.62,-.95)):                                          # 달의 모습 다섯
        y=-.44+i*.22; di=ell((x,y,-.42),(.030,.070,.070)); g.sdf(di if o==0 else sub(di,ell((x+.02,y+o*.075,-.42),(.06,.072,.072)),.006),(.03,y-.1,-.52),(.13,y+.1,-.32),mat('mapm','#FFF3C4',.6,emit=.35),.007,1)
    return g
def ivy():
    u,z=WALLP['ivy']; g=G('ivy',(0,u,z)); gA,gB=leaf(),leafL(); st=stem()
    half=lambda f: inter(f,lambda p: .02-p[:,0])
    g.sdf(half(smin([ell((.02,0,.0),(.30,.42,.30)),cone(.02,.42,.10,.43,.03,c=(.02,0))],.04)),(-.05,-.6,-.4),(.6,.6,.2),mat('ivyp','#FFF3DE',.55,coat=.15),.014)
    g.sdf(smin([lambda p: np.sqrt((np.sqrt((p[:,0]-.02)**2+p[:,1]**2)-.41)**2+(p[:,2]+.0)**2)-.020],0),(0,-.6,-.1),(.6,.6,.1),coral(),.010,1)
    V=[(-.34,-.30,.62),(-.16,-.10,1.12),(.06,.06,.86),(.26,.22,1.28),(.38,.40,.72),(-.30,-.56,.92)]
    for j,(y0,y1,L) in enumerate(V):
        P=[(.12,y0*.8,.10),(.36,y0,.13),(.42,y0*.6+y1*.4,-.12),(.26,y1,-.12-L*.5),(.20,y1+.05*math.sin(j*2),-.12-L)]; g.sdf(chain(P,[.018,.018,.017,.015,.010],.03),(0,-.8,-1.5),(.6,.8,.3),st,.012,1)
        n=int(3+L*5)
        for k in range(n):
            t=k/(n-1)*3.0+1; i=min(int(t),3); w=t-i; q=tuple(A3(P[i])*(1-w)+A3(P[i+1])*w); s=1 if k%2 else -1
            leafat(g,aim((q[0]+.02,q[1],q[2]),(.10,s*.62,-.30 if k else .3),(1,.35,.55)),.80-.05*(k%3),gA if (k+j)%3 else gB)
    for i in range(11): a=math.radians(-80+i*16); leafat(g,aim((.18*math.cos(a)+.05,.26*math.sin(a),.08),(math.cos(a)*.45,math.sin(a)*.55,.62)),1.0-.04*(i%3),gB if i%2 else gA)
    return g
THEMES=dict(cherry='cherrychair cafetable showcase cherrytart tulip menuboard',night='navysofa writingdesk starmap moonlamp inkbottle moonrug',glass='rattanbench plantstand lemontree mister ivy leafrug')

# ---------- 바닥 6 ----------
def slab(g,n,t,c): g.box((n/2,n/2,-.27),(n/2+t,n/2+t,.17),.12,mat('slab',c,.6))
def rug_(g,n,c,k=34,s=.18): bump(c,k,s); g.box((n/2,n/2,-.05),(n/2-.01,n/2-.01,.055),.05,c)
def herring(g,n,t):
    """헤링본. 폭 1/4칸, 길이 한 칸 널을 엇갈려 짠다"""
    slab(g,n,t,'#A87C5C'); tones=['#C89B78','#BE8F6C','#D0A582','#C4966F']; w=.25; N=int(n/w); L=4
    def bar(x0,y0,dx_,dy_,k):
        a,b,c,d=max(x0,0),max(y0,0),min(x0+dx_,N),min(y0+dy_,N)
        if c>a and d>b: g.box(((a+c)/2*w,(b+d)/2*w,-.05),((c-a)/2*w-.007,(d-b)/2*w-.007,.05),.016,mat('hb%d'%(k%4),tones[k%4],.45,sheen=.02,coat=.16),2)
    for y in range(N):
        for j in range(-N//(2*L)-1,N//(2*L)+2): bar(y+2*L*j,y,L,1,y*3+j)
    for x in range(N):
        for j in range(-N//(2*L)-1,N//(2*L)+2): bar(x,x-2*L+1+2*L*j,1,L,x*5+j+1)
def terrazzo(g,n,t):
    slab(g,n,t,'#F0DEC0'); k=2 if n%2==0 else 1; m=[mat('tz%d'%i,c,.36,sheen=.02,coat=.22) for i,c in enumerate(('#FBECD2','#F9E7C8'))]
    for i in range(int(n/k)):
        for j in range(int(n/k)): g.box((k*(i+.5),k*(j+.5),-.05),(k/2-.010,k/2-.010,.05),.03,m[(i+j)%2],3)
    cs=['#F7A898','#F8CE7E','#B9DCC6','#C99A78','#F4C1B4','#FFFFFF']; sh=[(.075,.045),(.050,.036),(.060,.060),(.040,.026)]
    rnd=np.random.RandomState(7)
    for i in range(n*4):
        for j in range(n*4):
            if rnd.rand()<.48: continue
            q=rnd.randint(4); a,b=sh[q]; f=lambda p,a=a,b=b: np.maximum(np.maximum(np.abs(p[:,0])*.80+np.abs(p[:,1])*.60-a,np.abs(p[:,1]+p[:,0]*.35)-b),np.abs(p[:,2])-.010)-.008
            g.sdf_once('chip%d'%q,f,(-.16,-.14,-.03),(.16,.14,.03),mat('tc%d'%(rnd.randint(6)),cs[rnd.randint(6)],.38,coat=.2) if 0 else (lambda c: mat('tc'+c,c,.38,coat=.2))(cs[rnd.randint(6)]),((i+.5+rnd.rand()*.5-.25)/4,(j+.5+rnd.rand()*.5-.25)/4,-.001),int(rnd.rand()*360),.012)
def planks(g,n,t,base,tones,a,rough,coat,knots=None):
    slab(g,n,t,base); rnd=np.random.RandomState(3)
    for i in range(int(round(n/a))):
        cut=[0]; y=2.0+((i*37)%30)/12
        while y<n-1.0: cut.append(y); y+=2.6+((i*13)%16)/9
        cut.append(n)
        for q in range(len(cut)-1):
            y0,y1=cut[q],cut[q+1]; k=(i*5+q*3)%len(tones); g.box((a*(i+.5),(y0+y1)/2,-.05),(a/2-.008,(y1-y0)/2-.008,.05),.018,mat('pk%d'%k,tones[k],rough,sheen=.02,coat=coat),3)
        if knots:
            for _ in range(int(n/3)): g.sdf_once('knot',ell((0,0,0),(.020,.060,.006)),(-.04,-.1,-.02),(.04,.1,.02),knots,(a*(i+.3+.4*rnd.rand()),.3+rnd.rand()*(n-.6),.0),0,.008)
def oakfloor(g,n,t): planks(g,n,t,'#7E5A45',['#A67A5E','#9C7055','#AF8468','#A1765A'],.5,.5,.12)
def birch(g,n,t): planks(g,n,t,'#E3D2B4',['#FBF1DD','#F7EAD2','#FDF5E5','#F9EDD8'],1/3 if n%1==0 else .5,.5,.10,mat('knotm','#D9BE98',.7))
def inkcarpet(g,n,t):
    slab(g,n,t,'#515B98'); c=mat('icar','#6E79BA',.95,sheen=.6); rug_(g,n,c); e=mat('icarE','#A3ABDE',.95,sheen=.6); bump(e,34,.18)
    for x0,y0,x1,y1 in ((.42,.42,n-.42,.42),(.42,n-.42,n-.42,n-.42),(.42,.42,.42,n-.42),(n-.42,.42,n-.42,n-.42)): g.box(((x0+x1)/2,(y0+y1)/2,.003*(x0==x1)),((x1-x0)/2+.055,(y1-y0)/2+.055,.016),.016,e,3)
    s=mat('istar','#FFF0BF',.9,sheen=.4); k=.13; f=lambda p: np.maximum(np.abs(p[:,0])**.62*k**.38+np.abs(p[:,1])**.62*k**.38-k,np.abs(p[:,2])-.014); d=ell((0,0,0),(.030,.030,.014))
    for i in range(n):
        for j in range(n):
            if 0<i<n-1 and 0<j<n-1:
                h=(i*3+j*5)%7
                if h==2: g.sdf_once('ist',f,(-.16,-.16,-.04),(.16,.16,.04),s,(i+.5,j+.5,.008),0,.008)
                if h in(0,5): g.sdf_once('isd',d,(-.05,-.05,-.03),(.05,.05,.03),s,(i+.3+h*.08,j+.6,.006),0,.008)
def glazed(g,n,t):
    slab(g,n,t,'#F3EFDD'); g.box((n/2,n/2,-.075),(n/2-.01,n/2-.01,.05),.02,mat('grout','#FBF7E8',.8)); tones=['#A9D6C3','#B9E0CF','#9ECDB9','#C6E7D8','#B1DAC8']; rnd=np.random.RandomState(5)
    for i in range(n*2):
        cut=[0]+[y for y in np.arange(.5 if i%2 else 1.0,n-.01,1.0)]+[n]
        for q in range(len(cut)-1):
            y0,y1=cut[q],cut[q+1]; k=rnd.randint(5); g.box((.5*(i+.5),(y0+y1)/2,-.045),(.25-.020,(y1-y0)/2-.020,.05),.03,mat('gb%d'%k,tones[k],.16,sheen=0,coat=.7),3)
# ---------- 벽지 6 ----------
def walls_(g,n,t,H,up,low,rail=1.55,trim='#FFFDF8',low2=None,up2=None):
    L=n/2; base=mat('base',trim,.6)
    g.box((-t/2,n/2,H/2-.05),(t/2,(n+t)/2,H/2+.05),.07,up2 or up); g.box((n/2,-t/2,H/2-.05),(n/2,t/2,H/2+.05),.07,up)
    if low: g.box((.012,L,rail/2-.015),(.022,L-.01,rail/2-.015),.01,low2 or low,2); g.box((L,.012,rail/2-.015),(L-.01,.022,rail/2-.015),.01,low,2)
    for z,d,h in (((rail,.03,.055),) if low else ())+((.16,.04,.16),): g.box((d,L,z),(d+.015,L-.01,h),.04,base); g.box((L,d,z),(L-.01,d+.015,h),.04,base)
def both(g,name,f,lo,hi,mt,along,z,res=.014,off=.004): g.sdf_once(name,f,lo,hi,mt,(along,off,z),0,res); g.sdf_once(name,f,lo,hi,mt,(off,along,z),90,res)
def pan(g,a,z,w,h,m,d=.036,r=.012): g.box((a,d,z),(w,.012,h),r,m,2); g.box((d,a,z),(.012,w,h),r,m,2)
def STEP(n,k):
    """되풀이 간격. k에 가깝고 벽 길이 n이 딱 나누어떨어지는 값(8~12칸 어디서도 양 끝 여백이 같다)"""
    return n/max(1,int(n/k+.5))
def EV(n,k): s=STEP(n,k); return [(i+.5)*s for i in range(int(round(n/s)))]
def p_cherry(g,n,t,H):
    C_=('#FFF8F1','#FFE3DB','#FCCFC5'); walls_(g,n,t,H,gingham('pck',*C_,1.25,(0,2)),mat('pcl','#F9B7AB',.75,sheen=.05),up2=gingham('pck2',*C_,1.25,(1,2)))
    ch=smin([ell((s*.075,0,-.05-.03*(s>0)),(.062,.030,.062)) for s in (1,-1)],0); st=smin([chain([(s*.075,.005,-.01),(s*.03,.01,.09),(.0,.01,.13)],[.012]*3,0) for s in (1,-1)]+[ell((.065,.006,.125),(.055,.018,.028))],0)
    for i,a in enumerate(EV(n,.8)):
        for k in range(3):
            z=2.0+k*1.6+(.8 if i%2 else 0)
            if z<H-.3: both(g,'pch',ch,(-.2,-.05,-.18),(.2,.05,.06),red(),a,z,.009); both(g,'pcs',st,(-.15,-.03,-.05),(.17,.05,.18),stem(),a,z,.008)
        pan(g,a,.86,.30,.46,mat('pcp','#FCC8BE',.75))
def p_tile(g,n,t,H):
    walls_(g,n,t,H,mat('ptw','#FFF1D8',.82,sheen=.05),None); k=.5; T_=mat('ptt','#FFFAEE',.22,sheen=0,coat=.5); T2=mat('ptt2','#FDDCD2',.22,sheen=0,coat=.5); top=.34+k*6
    g.box((.004,n/2,(.3+top)/2),(.012,n/2-.01,(top-.3)/2),.01,mat('ptg','#F3DFC4',.8),2); g.box((n/2,.004,(.3+top)/2),(n/2-.01,.012,(top-.3)/2),.01,mat('ptg','#F3DFC4',.8),2)
    for i,a in enumerate(EV(n,k)):
        for j in range(6): pan(g,a,.34+k*(j+.5),k/2-.014,k/2-.014,T2 if (i+j*3)%8==3 else T_,.024,.02)
    b=mat('ptb','#F68E7A',.35,coat=.3); g.box((.03,n/2,top+.06),(.035,n/2-.01,.05),.03,b,3); g.box((n/2,.03,top+.06),(n/2-.01,.035,.05),.03,b,3)
    ht=heartf(.095,.32)
    for i,a in enumerate(EV(n,1.0)): both(g,'pth',ht,(-.17,-.05,-.17),(.17,.06,.17),mat('pthm','#FFDCD0',.7),a,top+.62+(.42 if i%2 else 0),.010)
def p_moonarch(g,n,t,H):
    walls_(g,n,t,H,mat('pmw','#AAB0E0',.82,sheen=.08),mat('pml','#8C95D0',.8,sheen=.05),trim='#F6F3FF'); W2,Z0,Z1=.50,2.02,3.72
    arch=lambda r,d: (lambda p: ext2(np.where(p[:,2]>0,np.sqrt(p[:,0]**2+np.maximum(p[:,2],0)**2)-r,np.maximum(np.abs(p[:,0])-r,-p[:,2]-(Z1-Z0)-(r-W2))),np.abs(p[:,1])-d)-.012)
    fr=mat('pmf','#FFFBF0',.6); sk=mat('pms','#5F6AAE',.6,sheen=.1); y=mat('pmy','#FFE08A',.5,emit=.35); w=mat('pmst','#FFFDF0',.5,emit=.35)
    cr=crescent(.20,.022,.80,.42,.20); s4=lambda p: np.maximum(np.abs(p[:,0])**.62*.09**.38+np.abs(p[:,2])**.62*.09**.38-.09,np.abs(p[:,1])-.018)
    for i,a in enumerate(EV(n,1.6)):
        both(g,'pma',arch(W2+.075,.030),(-.75,-.08,-2.1),(.75,.08,.75),fr,a,Z1,.018); both(g,'pmb',arch(W2,.022),(-.65,-.08,-2.0),(.65,.08,.65),sk,a,Z1,.018,.030)
        for q in ((0,-.60,.016,1.18),): pan(g,a,Z1+q[1],q[2],q[3]-.03,fr,.056,.008)
        pan(g,a,Z1-.70,W2,.018,fr,.056,.008)
        if i%2==0: both(g,'pmc',cr,(-.26,-.05,-.26),(.26,.06,.26),y,a+.24,Z1+.05,.010,.060)
        else: both(g,'pmc2',ell((0,0,0),(.17,.026,.17)),(-.2,-.05,-.2),(.2,.05,.2),y,a-.24,Z1+.08,.010,.058)
        for x,z in (((-.26,.12),(-.18,-.40),(.28,-.95),(-.28,-1.28)) if i%2==0 else ((.26,-.22),(-.28,-.38),(.20,-1.22),(-.20,-1.0))): both(g,'pmt',s4,(-.11,-.03,-.11),(.11,.03,.11),w,a+x,Z1+z,.008,.058)
        both(g,'pmz',rbox((0,0,0),(W2+.13,.06,.045),.03),(-.75,-.1,-.08),(.75,.1,.08),fr,a,Z0-.10,.018,.03)
    for a in EV(n,.8): pan(g,a,.86,.30,.46,mat('pmp','#99A2D9',.75))
def p_starpanel(g,n,t,H):
    walls_(g,n,t,H,mat('psw','#C3C8EE',.82,sheen=.08),mat('psl','#AEB5E4',.8,sheen=.05),trim='#FBF9FF'); m=mat('psm','#CDD2F4',.8,sheen=.05)
    for a in EV(n,.4): pan(g,a,(H+1.62)/2,.182,(H-1.62)/2-.05,m,.010,.012)
    y=mat('psy','#FFE08A',.5,coat=.1,emit=.12); w=mat('pswt','#FFFDF6',.6); A_=star((0,0,0),.055,.0); d=ell((0,0,0),(.032,.024,.032)); rnd=np.random.RandomState(11)
    for i,a in enumerate(EV(n,.4)):
        for k in range(4):
            z=2.0+k*.86+rnd.rand()*.5; q=rnd.randint(4)
            if z<H-.25 and q: both(g,'pss' if q>1 else 'psd',A_ if q>1 else d,(-.13,-.05,-.13),(.13,.05,.13),y if q==2 else w,a,z,.009,.026)
    for a in EV(n,.8): pan(g,a,.86,.30,.46,mat('psp','#BCC2EB',.75)); both(g,'psb',ell((0,0,0),(.05,.03,.05)),(-.07,-.05,-.07),(.07,.05,.07),y,a,.86,.010,.046)
def p_glass(g,n,t,H):
    walls_(g,n,t,H,mat('pgw','#DDF0EE',.30,sheen=0,coat=.4),mat('pgl','#BFD9C2',.75,sheen=.05)); fr=mat('pgf','#FFFEF9',.5,coat=.05); L=n/2; k=.8 if n!=9 and n!=11 else 1.0
    lf=[mat('pgb%d'%i,c,.6) for i,c in enumerate(('#C6E6D2','#B4DDC4','#D2EBD6'))]
    bush=smin([ell((-.22,0,.0),(.24,.020,.30)),ell((.16,0,-.04),(.26,.020,.24)),ell((0,0,.20),(.18,.020,.22))],.04); fern=smin([xf(ell((0,0,.26),(.075,.018,.27)),Matrix.Rotation(math.radians(q),4,'Y')) for q in (-58,-30,0,30,58)],.02)
    for i,a in enumerate(EV(n,k)):
        if i%3!=1: both(g,'pgbu',bush,(-.55,-.04,-.4),(.55,.04,.5),lf[i%3],a,1.92+.10*(i%2),.016,.006)
        else: both(g,'pgfe',fern,(-.65,-.04,-.1),(.65,.04,.65),lf[1],a,1.62,.014,.008)
        sh=mat('pgs','#FFFFFF',.3,emit=.15); g_=smin([cap((-.14,0,-.16),(.10,0,.16),.014),cap((-.02,0,-.18),(.14,0,.04),.010)],0)
        if i%2: both(g,'pgg',g_,(-.2,-.03,-.25),(.2,.03,.25),sh,a,3.35,.010,.006)
        else: both(g,'pgg',g_,(-.2,-.03,-.25),(.2,.03,.25),sh,a,4.35,.010,.006)
    for i in range(len(EV(n,k))+1):
        a=min(max(i*STEP(n,k),.05),n-.05); pan(g,a,(H+1.55)/2,.040,(H-1.55)/2,fr,.030,.02)
    for z in (2.72,3.86,H-.10): g.box((.026,L,z),(.012,L-.01,.036),.012,fr,2); g.box((L,.026,z),(L-.01,.012,.036),.012,fr,2)
    for a in EV(n,.4): g.box((a,.030,.86),(.150,.012,.56),.012,mat('pgp','#CBE2CC',.75),2); g.box((.030,a,.86),(.012,.150,.56),.012,mat('pgp','#CBE2CC',.75),2)
def p_sage(g,n,t,H):
    w=mat('pww','#C9DEC7',.95,sheen=.1); bump(w,7,.55); walls_(g,n,t,H,w,mat('pwl','#FFFBF0',.8,sheen=.05)); L=n/2
    for a in EV(n,.4): g.box((a,.030,.86),(.012,.012,.62),.01,mat('pwb','#EFE7D2',.7),2); g.box((.030,a,.86),(.012,.012,.62),.01,mat('pwb','#EFE7D2',.7),2)
    A_,B_=mat('pwa','#8FBF98',.7),mat('pwc','#A9D2AE',.7); lf=ell((0,0,.10),(.050,.018,.105))
    s_=STEP(n,1.6); wave_=lambda x: .05*math.sin(x*2*math.pi/s_)              # 한 토막이 물결 한 번
    vine=chain([(x,0,wave_(x)) for x in np.linspace(-s_/2,s_/2,17)],[.012]*17,0)
    for a in EV(n,1.6): both(g,'pwv',vine,(-s_/2-.05,-.03,-.1),(s_/2+.05,.03,.1),A_,a,H-.62,.010,.010)
    for i,a in enumerate(EV(n,.2)):
        z=H-.62+wave_(a%s_-s_/2); u=i%2; M='pwu%d'%u
        both(g,M,xf(lf,Matrix.Rotation(math.radians(28 if u==0 else 152),4,'Y')),(-.2,-.03,-.25),(.2,.03,.25),B_ if i%3 else A_,a,z,.010,.012)
def ext2(a,b): q=np.stack([a,b],-1); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)
import room as rm_
rm_.FLOORS.update(herring=herring,terrazzo=terrazzo,oak=oakfloor,ink=inkcarpet,glazed=glazed,birch=birch)
rm_.PAPERS.update(cherry=p_cherry,tile=p_tile,moonarch=p_moonarch,starpanel=p_starpanel,glass=p_glass,sage=p_sage)

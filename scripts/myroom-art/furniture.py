"""가구함에 새로 더한 가구·소품·벽 장식. 좌표는 room.py와 같다: x가 v축, y가 u축, 0도일 때 등받이는 -y(왼쪽 벽) 쪽.
푸딩 소파는 room.sofa(look='pudding'): 앉은 사람 그림을 함께 쓰므로 소파와 크기·모양이 같아야 한다."""
from room import *
A3=np.array
thin=lambda f,d=.045: (lambda p: smin([lambda q: np.maximum(f(q),np.abs(q[:,1])-d)],0)(p))      # 납작한 별
face=lambda: mat('inkface','#4A342F',.3,coat=.3)
def two(name,a,b,k,ax=0,rough=.72):
    """두 색 줄무늬"""
    m=bpy.data.materials.get(name)
    if m: return m
    m=mat(name,a,rough,sheen=.3); nt=m.node_tree; N,L=nt.nodes,nt.links; bs=N['Principled BSDF']
    tc=N.new('ShaderNodeTexCoord'); sp=N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'],sp.inputs[0])
    mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; mu.inputs[1].default_value=k; L.new(sp.outputs[ax],mu.inputs[0])
    fr=N.new('ShaderNodeMath'); fr.operation='FRACT'; L.new(mu.outputs[0],fr.inputs[0])
    gt=N.new('ShaderNodeMath'); gt.operation='GREATER_THAN'; gt.inputs[1].default_value=.5; L.new(fr.outputs[0],gt.inputs[0])
    mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.inputs[6].default_value=hexc(a); mx.inputs[7].default_value=hexc(b)
    L.new(gt.outputs[0],mx.inputs[0]); L.new(mx.outputs[2],bs.inputs['Base Color']); return m
def heartf(k,d=.5):
    def f(p):
        q=p/k; x,z=np.abs(q[:,0]),q[:,2]; return smin([ell((.42,0,.25),(.62,d,.62)),cap((.30,0,0),(0,0,-.78),.42,.12)],.1)(np.stack([x,q[:,1],z],-1))*k
    return f
def toward(n,z,lean=0):         # 보는 사람 쪽(+u +v)을 향한 자리
    F=Vector((1,1,0)).normalized(); return Matrix.Translation(F*n+Vector((0,0,z)))@Matrix.Rotation(math.radians(135),4,'Z')@Matrix.Rotation(math.radians(lean),4,'X')
def smile(g,n,z,s=1.0,lean=0,blush=True,front=None):
    """눈 두 개와 입, 볼. front가 없으면 보는 사람 쪽."""
    M=front or toward(n,z,lean)
    o=g.sdf(smin([ell((x*.13*s,0,.02*s),(.030*s,.022*s,.042*s)) for x in (1,-1)]+[chain([(-.045*s,0,-.035*s),(0,0,-.058*s),(.045*s,0,-.035*s)],[.011*s]*3,0)],0),(-.25*s,-.06*s,-.1*s),(.25*s,.06*s,.1*s),face(),.006*max(s,.8),1); o.matrix_local=M
    if blush:
        o=g.sdf(smin([ell((x*.21*s,.012*s,-.035*s),(.040*s,.018*s,.026*s)) for x in (1,-1)],0),(-.3*s,-.06*s,-.1*s),(.3*s,.06*s,.05*s),mat('blushy','#FFB4A6',.7),.008,1); o.matrix_local=M
def bread(w,z0,z1,r,d,y,rd=.05):
    """식빵 단면: 아래는 네모, 위는 두 봉우리"""
    def f(p):
        x,z=np.abs(p[:,0]),p[:,2]; q=np.stack([x-w,z-z1],-1)
        box=ln(np.maximum(np.stack([x-w,np.abs(z-(z0+z1)/2)-(z1-z0)/2],-1),0))+np.minimum(np.maximum(x-w,np.abs(z-(z0+z1)/2)-(z1-z0)/2),0)
        lobe=np.sqrt((x-w*.50)**2+((z-z1)/.82)**2)-r; b=np.minimum(box,lobe); h=np.maximum(.12-np.abs(box-lobe),0)/.12; b=b-h*h*.03
        e=np.stack([b+rd,np.abs(p[:,1]-y)-d+rd],-1); return ln(np.maximum(e,0))+np.minimum(e.max(-1),0)-rd
    return f

# ---------- 가구 ----------
def bed(at,turn=0):
    g=G('bed',at,turn); crust=mat('crust','#D9A06A',.6,sheen=.2); crumb=mat('crumb','#FFEBC8',.8,sheen=.2); lo,hi=(-1.3,-1.7,-.05),(1.3,1.7,2.1)
    g.sdf(sub(bread(.94,.10,1.18,.60,.13,-1.42),bread(.80,.0,1.16,.48,.05,-1.29,.03),.02),lo,(1.3,-1.1,2.1),crust,.022); g.sdf(bread(.80,.2,1.16,.48,.05,-1.31,.03),lo,(1.3,-1.1,2.1),crumb,.022)
    g.sdf(sub(bread(.94,.10,.46,.52,.11,1.44),bread(.80,.0,.45,.41,.05,1.55,.03),.02),(-1.3,1.2,-.05),(1.3,1.75,1.2),crust,.022); g.sdf(bread(.80,.16,.45,.41,.05,1.52,.03),(-1.3,1.2,-.05),(1.3,1.75,1.2),crumb,.022)
    g.box((0,0,.26),(.92,1.36,.15),.08,crust)
    g.sdf(rbox((0,-.02,.52),(.86,1.33,.20),.13),(-1,-1.45,.25),(1,1.45,.8),white(),.022)
    def quilt(p): return smin([rbox((0,.42,.55),(.97,.93,.235),.15),ell((0,.4,.72),(.8,.8,.12))],.1)(p)-.010*np.sin(p[:,0]*11)*np.sin(p[:,1]*11)
    g.sdf(quilt,(-1.15,-.65,.2),(1.15,1.5,1.0),mat('quilt','#FFC9BE',.8,sheen=.45),.020)
    g.sdf(rbox((0,-.42,.70),(.965,.17,.125),.11),(-1.1,-.7,.5),(1.1,-.15,.9),white(),.018)
    M=Matrix.Translation((0,-.92,.84))@Matrix.Rotation(math.radians(16),4,'X')
    o=g.sdf(smin([rbox((0,0,0),(.64,.31,.17),.155),ell((0,0,.05),(.54,.26,.18))],.06),(-.75,-.45,-.3),(.75,.45,.35),mat('butter','#FFE48F',.6,sheen=.2),.018); o.matrix_local=M
    return g
def nap(at,turn=0):
    g=G('nap',at,turn); w=wood(); X,Y,H=.56,1.16,1.16
    g.box((0,0,H-.06),(X,Y,.075),.06,w); g.box((0,0,H-.22),(X-.09,Y-.12,.09),.03,woodD())
    for x in (-1,1):
        for y in (-1,1): g.sdf(cap((x*(X-.11),y*(Y-.13),.05),(x*(X-.13),y*(Y-.15),H-.14),.065,.085),(x*(X-.12)-.15,y*(Y-.14)-.15,-.05),(x*(X-.12)+.15,y*(Y-.14)+.15,H),w)
    f=sub(rbox((0,-.66,H-.20),(X+.055,.58,.29),.07),smin([rbox((0,-.60,H-.36),(X-.0,.60,.30),.05)],0),.02)
    g.sdf(lambda p: f(p)-.012*np.sin(p[:,1]*13)*(p[:,2]<H-.05),(-.75,-1.35,.4),(.75,.0,1.4),two('nblanket','#D9CCF9','#BBA6EE',3.4,1),.018)
    M=Matrix.Translation((.02,.46,H+.12))@Matrix.Rotation(math.radians(-7),4,'Z')
    o=g.sdf(smin([rbox((0,0,0),(.34,.44,.10),.095),ell((0,0,.02),(.27,.36,.13))],.05),(-.45,-.55,-.2),(.45,.55,.25),white(),.016); o.matrix_local=M
    return g
def closet(at,turn=0):
    g=G('closet',at,turn); X,Y,H=.90,.46,2.72; c=mat('choco','#BE8B6C',.42,sheen=.05,coat=.2); t=mat('chocoT','#CC9C7E',.40,sheen=.05,coat=.25); d=mat('chocoD','#A87657',.5)
    g.box((0,-.02,H/2+.10),(X,Y-.02,H/2-.06),.08,c)
    for s in (1,-1):
        g.box((s*.445,Y-.03,H/2+.10),(.425,.045,H/2-.16),.05,d)
        for i in range(2):
            for j in range(4): g.box((s*(.245+i*.40),Y+.005,.42+j*.62),(.175,.060,.275),.055,t)
        g.sdf(sph((s*.075,Y+.10,1.36),.062),(s*.075-.1,Y,1.2),(s*.075+.1,Y+.2,1.5),gold(),.012)
        for y in (-.30,.30): g.sdf(ell((s*.74,y,.05),(.11,.11,.09)),(s*.74-.15,y-.15,-.06),(s*.74+.15,y+.15,.2),d)
    top=H+.10; drip=[cap((x,Y+.015,top-.06),(x,Y+.03,top-l),.075,.085) for x,l in ((-.80,.22),(-.60,.42),(-.40,.20),(-.20,.33),(.0,.18),(.20,.46),(.40,.24),(.60,.34),(.80,.20))]
    side=[cap((s*(X+.0),y,top-.06),(s*(X+.02),y,top-l),.07,.08) for s in (1,-1) for y,l in ((-.36,.22),(-.18,.36),(.0,.20),(.18,.40),(.36,.24))]
    g.sdf(smin([rbox((0,-.0,top-.02),(X+.06,Y+.05,.10),.09)]+drip+side,.07),(-1.1,-.65,2.2),(1.1,.7,3.0),mat('glaze','#FFB5BE',.35,sheen=.1,coat=.4),.020)
    for i,(x,y,k) in enumerate([(-.62,.10,0),(-.30,-.22,1),(-.05,.18,2),(.28,-.10,0),(.55,.20,1),(.68,-.24,2),(-.72,-.26,2),(.10,-.30,0)]):
        a=i*1.1; g.sdf(cap((x-.05*math.cos(a),y-.05*math.sin(a),top+.09),(x+.05*math.cos(a),y+.05*math.sin(a),top+.09),.022),(x-.1,y-.1,top),(x+.1,y+.1,top+.15),[white(),mat('spA','#FFE08A',.5),mint()][k],.010,1)
    return g
def fridge(at,turn=0):
    g=G('fridge',at,turn); X,H=.50,1.92; w=mat('milk','#FFFDF7',.42,sheen=.05,coat=.2); b=mat('milkB','#BBDDF6',.42,sheen=.05,coat=.2); D=mat('seam','#E4DCD2',.6)
    g.box((0,-.02,H/2+.06),(X,X-.02,H/2),.09,w)
    g.box((0,X-.03,.68),(X-.02,.055,.56),.07,b); g.box((0,X-.03,1.58),(X-.02,.055,.30),.07,w); g.box((0,X-.045,1.26),(X-.03,.045,.05),.01,D,2)
    z0=H-.02; zr=H+.50
    def roof(p):
        n=math.hypot(X,zr-z0); a=(np.abs(p[:,1])*(zr-z0)+(p[:,2]-zr)*X)/n; return np.maximum.reduce([a+.05,z0-p[:,2]+.05,np.abs(p[:,0])-X+.055])*1.0-.05
    g.sdf(roof,(-.65,-.65,z0-.1),(.65,.65,zr+.1),b,.018); g.box((0,0,zr+.05),(X-.01,.045,.12),.035,w)
    for z,l in ((1.56,.13),(.92,.19)): g.sdf(cap((-.36,X+.085,z-l),(-.36,X+.085,z+l),.040),(-.5,X-.02,z-l-.1),(-.25,X+.18,z+l+.1),gold(),.012)
    o=g.sdf(heartf(.17,.22),(-.25,-.1,-.2),(.25,.1,.2),coral(),.010); o.matrix_local=Matrix.Translation((.06,X+.03,.64))@Matrix.Rotation(math.radians(180),4,'Z')
    smile(g,0,0,1.0,front=Matrix.Translation((.05,X+.032,1.60))@Matrix.Rotation(math.radians(180),4,'Z'))
    for x in (-1,1):
        for y in (-1,1): g.sdf(ell((x*.36,y*.36,.045),(.09,.09,.07)),(x*.36-.12,y*.36-.12,-.05),(x*.36+.12,y*.36+.12,.15),D)
    return g
def books2(at,turn=0):
    g=G('books2',at,turn); l=mat('lavB','#CFC0F6',.5,coat=.08); d=mat('lavD','#B7A3EC',.5); X,Y,H=1.10,.42,1.26
    for x in (-X+.06,0,X-.06): g.box((x,0,H/2+.03),(.06,Y,H/2-.05),.035,l)
    g.box((0,-Y+.02,H/2+.03),(X-.01,.035,H/2-.045),.02,cream())
    for z in (.10,.66): g.box((0,0,z),(X-.04,Y-.015,.05),.03,l)
    g.box((0,0,H-.045),(X+.04,Y+.03,.065),.055,l)
    for x in (-1,1):
        for y in (-.27,.27): g.sdf(cap((x*.95,y,0),(x*.95,y,.08),.065),(x*.95-.1,y-.1,-.08),(x*.95+.1,y+.1,.2),d)
    P=['#F9A797','#FFE08A','#A5DFCB','#BBDDF6','#FFF3DE','#F4B6D2']
    def row(x0,z,seq):
        x=x0
        for i,(c,h,t) in enumerate(seq): g.box((x+t,.04,z+h/2),(t-.004,.25,h/2),.025,mat('bb'+P[c],P[c],.6)); x+=2*t
    row(-.96,.15,[(0,.40,.06),(1,.34,.05),(3,.42,.065),(2,.36,.05),(5,.40,.055)]); row(.42,.71,[(2,.38,.06),(4,.32,.05),(0,.40,.06),(1,.36,.055)])
    g.box((.36,.06,.32),(.25,.26,.17),.06,mat('bskt','#FFE3BC',.6)); g.box((.36,.32,.36),(.09,.015,.03),.012,woodD(),2)
    o=g.sdf(smin([sph((0,0,.16),.17),ell((.10,0,.33),(.045,.05,.13)),ell((-.10,0,.33),(.045,.05,.13))],.04),(-.3,-.25,-.05),(.3,.25,.55),white(),.012); o.matrix_local=Matrix.Translation((-.62,.10,.70))
    smile(g,0,0,.62,front=Matrix.Translation((-.62,.265,.88))@Matrix.Rotation(math.radians(180),4,'Z'))
    for x,c in ((-.24,'#F9A797'),(-.33,'#FFE08A')): g.box((x,.02,.86),(.04,.22,.15),.025,mat('bb'+c,c,.6))
    return g
def macaron(at,turn=0):
    g=G('macaron',at,turn); p=mat('maca','#F8BFD3',.55,sheen=.1,coat=.1)
    g.sdf(smin([cone(.66,.70,.80,.66,.075)],0),(-.85,-.85,.5),(.85,.85,.95),p,.018); g.sdf(cone(.44,.64,.57,.70,.06),(-.85,-.85,.3),(.85,.85,.7),p,.018)
    ruf=lambda p_: np.sqrt((np.sqrt(p_[:,0]**2+p_[:,1]**2)-.60-.022*np.sin(np.arctan2(p_[:,1],p_[:,0])*22))**2+((p_[:,2]-.615)*1.6)**2)-.095
    g.sdf(smin([ruf,cone(.57,.58,.66,.58,.02)],.03),(-.85,-.85,.45),(.85,.85,.78),mat('macaC','#FFF6E4',.7),.016)
    g.sdf(smin([cap((0,0,.08),(0,0,.50),.13,.17),cone(.0,.42,.13,.34,.05)],.12),(-.5,-.5,-.04),(.5,.5,.6),mat('macaL','#FFFBF2',.5,coat=.1),.018)
    return g
def lamp(at,turn=0):
    g=G('lamp',at,turn); hat=mat('mush','#F68E7A',.42,sheen=.1,coat=.25); glow=mat('glow','#FFE7B0',.6,emit=1.15)
    dome=sub(ell((0,0,1.36),(.60,.60,.50)),rbox((0,0,.90),(1,1,.42),.02),.05); g.sdf(dome,(-.75,-.75,1.1),(.75,.75,2.0),hat,.018)
    g.sdf(ell((0,0,1.33),(.50,.50,.12)),(-.6,-.6,1.1),(.6,.6,1.5),glow,.018)
    dots=[]
    for az,el,r in ((45,58,.115),(8,34,.085),(82,34,.09),(118,60,.08),(-30,62,.08),(45,22,.07),(-42,26,.07),(135,24,.07),(225,70,.09)):
        a,b=math.radians(az),math.radians(el); q=A3([.60*math.cos(b)*math.cos(a),.60*math.cos(b)*math.sin(a),1.36+.50*math.sin(b)]); dots.append(sph(tuple(q),r))
    g.sdf(inter(smin(dots,0),grow(dome,.018)),(-.75,-.75,1.1),(.75,.75,2.0),white(),.014)
    g.sdf(smin([cap((0,0,.12),(0,0,1.25),.135,.105),cone(0,.38,.13,.30,.055),ell((0,0,.62),(.18,.18,.14))],.10),(-.5,-.5,-.04),(.5,.5,1.4),cream(),.018)
    smile(g,.185,.62,.85); return g
def cloudpot(at,turn=0):
    g=G('cloudpot',at,turn); c=mat('cloud','#FFFEFB',.75,sheen=.4)
    g.sdf(smin([ell((0,0,.27),(.40,.40,.27)),ell((.26,-.26,.24),(.24,.24,.21)),ell((-.26,.26,.24),(.24,.24,.21)),ell((.22,.20,.22),(.26,.26,.20)),ell((-.05,-.05,.40),(.29,.29,.20)),ell((-.2,-.2,.24),(.28,.28,.22))],.10),(-.65,-.65,-.05),(.65,.65,.7),c,.018)
    g.sdf(ell((-.04,-.04,.555),(.20,.20,.06)),(-.3,-.3,.45),(.3,.3,.66),mat('soil','#9A6B52',.9),.014)
    smile(g,.548,.235,1.0,0)
    S=Vector((-1,1,0)).normalized(); F=Vector((1,1,0)).normalized(); Z=Vector((0,0,1)); la,lb=mat('leafA','#7CCBA6',.5,sheen=.12,coat=.08),mat('leafB','#97DABB',.5,sheen=.12,coat=.08)
    for i,(s,h,le) in enumerate([(0,.40,0),(.15,.27,42),(-.15,.29,-44),(.07,.15,68),(-.08,.17,-66)]):
        r=Vector((-.04,-.04,.55)); t=r+S*s+Z*h; g.sdf(cap(tuple(r),tuple(t),.026,.022),(-.5,-.5,.4),(.5,.5,1.2),la,.012)
        up=(Z*math.cos(math.radians(le))+S*math.sin(math.radians(le))).normalized(); n=(F*.8+Z*.6); n=(n-up*n.dot(up)).normalized(); x=up.cross(n); M=Matrix((x,-n,up)).transposed()
        o=g.sdf(sub(ell((0,0,.13),(.115,.045,.165)),cap((0,-.05,.02),(0,-.05,.24),.014,.006),.015),(-.2,-.1,-.08),(.2,.1,.35),lb if i%2 else la,.010); o.matrix_local=Matrix.Translation(t-up*.03)@M.to_4x4()
    return g
def marsh(at,turn=0):
    g=G('marsh',at,turn); a=mat('marsh','#FFF6F3',.8,sheen=.5); b=mat('marshP','#FFCBD3',.8,sheen=.5)
    g.sdf(cone(.38,.455,.745,.43,.14),(-.6,-.6,.25),(.6,.6,.85),a,.016); g.sdf(cone(.02,.44,.41,.47,.13),(-.6,-.6,-.05),(.6,.6,.55),b,.016)
    smile(g,.466,.235,.95,0); return g
def butter(at,turn=0):
    g=G('butter',at,turn)
    def pool(p):
        th=np.arctan2(p[:,1]/1.10,p[:,0]/1.46); r=np.sqrt((p[:,1]/1.46)**2+(p[:,0]/1.08)**2); th=np.arctan2(p[:,0]/1.08,p[:,1]/1.46)
        e=(r-1-.06*np.sin(th*5+.6)-.04*np.sin(th*8))*1.06; q=np.stack([e+.04,np.abs(p[:,2]-.012)],-1); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-.036
    g.sdf(pool,(-1.4,-1.8,-.05),(1.4,1.8,.1),mat('melt','#FFEFB0',.55,sheen=.3,coat=.1),.018)
    g.sdf(rbox((0,0,.045),(.76,1.12,.055),.05),(-1,-1.3,-.05),(1,1.3,.15),mat('butterR','#FFDD75',.75,sheen=.5),.016)
    g.sdf(rbox((0,0,.075),(.62,.98,.035),.03),(-1,-1.3,-.0),(1,1.3,.15),mat('butterL','#FFE795',.8,sheen=.5),.014)
    smile(g,0,0,1.9,front=Matrix.Translation((.05,.05,.115))@Matrix.Rotation(math.radians(135),4,'Z')@Matrix.Rotation(math.radians(-90),4,'X')); return g
def daisy(at,turn=0):
    g=G('daisy',at,turn); pet=mat('petal','#FFFDF6',.9,sheen=.4)
    def petals(p):
        L=[]
        for k in range(10):
            a=k*math.pi/5; c,s=math.cos(a),math.sin(a); x=p[:,0]*c+p[:,1]*s; y=-p[:,0]*s+p[:,1]*c; e=np.sqrt(((x-.80)/.47)**2+(y/.265)**2)-1; L.append(e*.265)
        d=np.min(L,axis=0); q=np.stack([d+.04,np.abs(p[:,2]-.025)],-1); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-.04
    g.sdf(petals,(-1.4,-1.4,-.05),(1.4,1.4,.13),pet,.016)
    g.sdf(cone(-.02,.45,.11,.42,.045),(-.6,-.6,-.05),(.6,.6,.2),mat('dcore','#FFD866',.85,sheen=.45),.014); return g

# ---------- 소품 ----------
def jam(at,turn=0):
    g=G('jam',at,turn); g.sdf(smin([cone(.02,.17,.34,.175,.06),cone(.30,.13,.42,.13,.02)],.05),(-.3,-.3,-.03),(.3,.3,.5),mat('jamglow','#FFE078',.35,emit=.42,coat=.4),.010)
    g.sdf(cone(.38,.165,.52,.155,.035),(-.3,-.3,.3),(.3,.3,.6),gingham('gjam','#FFFDF6','#FFC7BC','#F68E7A',9,(0,1)),.010)
    fr=lambda p: np.sqrt((np.sqrt(p[:,0]**2+p[:,1]**2)-.175-.014*np.sin(np.arctan2(p[:,1],p[:,0])*14))**2+(p[:,2]-.385)**2)-.024
    g.sdf(fr,(-.3,-.3,.3),(.3,.3,.5),mat('gjamb','#FFD5CC',.7),.008)
    o=g.sdf(heartf(.075),(-.15,-.08,-.12),(.15,.08,.12),coral(),.007); o.matrix_local=toward(.168,.19); return g
def fishbowl(at,turn=0):
    """투명한 재질은 알갱이가 생겨, 물이 담긴 점토 어항으로 만들고 붕어빵을 앞면에 반쯤 묻는다."""
    g=G('fishbowl',at,turn); ball=ell((0,0,.25),(.29,.29,.26)); wl=lambda p: p[:,2]-.36+.012*np.sin(np.arctan2(p[:,1],p[:,0])*6)
    g.sdf(sub(inter(ball,lambda p: -wl(p)),cone(.30,.235,.7,.235,.02),.01),(-.4,-.4,.2),(.4,.4,.6),mat('glass','#F1FAFF',.12,sheen=0,coat=.8),.008)
    g.sdf(smin([inter(ball,wl)],0),(-.4,-.4,-.05),(.4,.4,.5),mat('water','#A6DCF4',.14,sheen=0,coat=.8),.008)
    g.sdf(ell((0,0,.352),(.245,.245,.018)),(-.4,-.4,.3),(.4,.4,.4),mat('waterT','#C6EBFA',.14,sheen=0,coat=.8),.008)
    g.sdf(lambda p: np.sqrt((np.sqrt(p[:,0]**2+p[:,1]**2)-.215)**2+(p[:,2]-.455)**2)-.026,(-.4,-.4,.35),(.4,.4,.55),mat('rim','#FFFFFF',.25,coat=.5),.008)
    M=toward(.262,.225,-4); b=mat('taiyaki','#D3914F',.5,sheen=.1,coat=.2)
    body=smin([ell((-.035,0,0),(.120,.050,.078)),cap((.07,.01,0),(.150,.03,.052),.024,.036),cap((.07,.01,0),(.150,.03,-.052),.024,.036)],.05)
    sc=smin([chain([(-.005+i*.045,-.055,.05),(.018+i*.045,-.055,0),(-.005+i*.045,-.055,-.05)],[.007]*3,0) for i in range(2)],0)
    o=g.sdf(sub(body,sc,.008),(-.25,-.12,-.15),(.25,.15,.15),b,.006); o.matrix_local=M
    o=g.sdf(ell((-.095,-.040,.020),(.014,.014,.016)),(-.13,-.08,-.01),(-.06,.0,.05),face(),.004,1); o.matrix_local=M
    o=g.sdf(smin([sph((-.175,.015,.055),.017),sph((-.150,.0,.095),.012)],0),(-.22,-.05,.0),(-.1,.06,.13),white(),.004,1); o.matrix_local=M
    return g
def radio(at,turn=0):
    g=G('radio',at,turn); do=mat('dough','#E9B982',.6,sheen=.2); ic=mat('icing','#FFB5C6',.35,coat=.4)
    def tor(R,r,y=0,sy=1): return lambda p: np.sqrt((np.sqrt(p[:,0]**2+(p[:,2]-.33)**2)-R)**2+((p[:,1]-y)/sy)**2)-r
    g.sdf(tor(.205,.125),(-.45,-.25,-.05),(.45,.25,.75),do,.012)
    g.sdf(inter(smin([tor(.205,.132,.012)],0),lambda p: .035-p[:,1]+.022*np.sin(np.arctan2(p[:,2]-.33,p[:,0])*7)),(-.45,-.25,-.05),(.45,.25,.75),ic,.010)
    g.sdf(lambda p: np.maximum(np.sqrt(p[:,0]**2+(p[:,2]-.33)**2)-.105,np.abs(p[:,1])-.075),(-.2,-.12,.2),(.2,.12,.5),mat('spk','#6E5E9E',.4,coat=.2),.008)
    g.sdf(smin([sph((.055*math.cos(k*1.257),.077,.33+.055*math.sin(k*1.257)),.014) for k in range(5)]+[sph((0,.077,.33),.014)],0),(-.15,.05,.2),(.15,.12,.45),mat('pix2','#FFD866',.5),.005,1)
    for i,(a,c) in enumerate([(20,'#FFFDF6'),(75,'#FFE08A'),(130,'#A5DFCB'),(170,'#FFFDF6'),(215,'#FFE08A'),(325,'#A5DFCB')]):
        t=math.radians(a); x,z=.205*math.cos(t),.33+.205*math.sin(t); b=t+1.0; g.sdf(cap((x-.03*math.cos(b),.142,z-.03*math.sin(b)),(x+.03*math.cos(b),.142,z+.03*math.sin(b)),.013),(x-.07,.1,z-.07),(x+.07,.18,z+.07),mat('sp'+c,c,.5),.006,1)
    g.sdf(cap((.14,-.03,.60),(.30,-.05,.86),.011),(.05,-.12,.5),(.4,.05,.95),mat('ant','#D8CDBF',.3,coat=.3),.006,1); g.sdf(sph((.305,-.05,.87),.030),(.22,-.12,.8),(.38,.05,.95),coral(),.007,1)
    for s in (1,-1): g.box((s*.13,0,.025),(.055,.10,.035),.025,mat('rfoot','#C3B0F2',.5))
    return g

# ---------- 벽 장식 (처음에는 오른쪽 벽) ----------
WALLP.update(clock=(3.2,3.1),mirror=(3.6,2.7),garland=(4.0,3.9))
def clock():
    u,z=WALLP['clock']; g=G('clock',(0,u,z)); r=mat('post','#EE7C6A',.42,sheen=.08,coat=.25); rd=mat('postD','#D9614F',.45,coat=.2)
    def arch(w,h,x0,x1,rr):
        def f(p):
            y,zz=np.abs(p[:,1]),p[:,2]; q=np.where(zz>h-w,np.sqrt(y**2+(zz-h+w)**2)-w,np.maximum(y-w,-(zz+h))); e=np.stack([q+rr,np.abs(p[:,0]-(x0+x1)/2)-(x1-x0)/2+rr],-1); return ln(np.maximum(e,0))+np.minimum(e.max(-1),0)-rr
        return f
    g.sdf(arch(.48,.80,.02,.34,.06),(-.05,-.7,-1.0),(.5,.7,1.0),r,.016); g.box((.18,0,-.80),(.20,.55,.06),.05,rd)
    face_=lambda p: np.maximum(np.sqrt(p[:,1]**2+(p[:,2]-.30)**2)-.35,np.abs(p[:,0]-.35)-.02)-.012
    g.sdf(face_,(.25,-.5,-.2),(.45,.5,.8),white(),.012)
    g.sdf(smin([sph((.385,.28*math.sin(k*math.pi/6),.30+.28*math.cos(k*math.pi/6)),.022 if k%3==0 else .012) for k in range(12)],0),(.34,-.4,-.1),(.42,.4,.7),rd,.006,1)
    g.sdf(smin([cap((.395,0,.30),(.395,-.13,.42),.022,.018),cap((.395,0,.30),(.395,.03,.52),.018,.014),sph((.395,0,.30),.035)],0),(.34,-.3,.2),(.45,.3,.65),face(),.007,1)
    g.box((.345,0,-.24),(.012,.24,.028),.01,face(),2)
    M=Matrix.Translation((.40,-.02,-.30))@Matrix.Rotation(math.radians(-7),4,'X')@Matrix.Rotation(math.radians(8),4,'Y')
    o=g.box((0,0,0),(.018,.20,.13),.014,cream(),3); o.matrix_local=M; o=g.sdf(heartf(.045),(-.1,-.05,-.08),(.1,.05,.08),coral(),.005); o.matrix_local=M@Matrix.Translation((.022,0,0))@Matrix.Rotation(math.radians(90),4,'Z')
    g.box((.20,.55,.10),(.05,.05,.17),.03,gold()); return g
def mirror():
    u,z=WALLP['mirror']; g=G('mirror',(0,u,z)); fr=mat('mfr','#C9E9FA',.5,sheen=.2,coat=.1)
    B=[(0,0,.62),(.42,.18,.40),(-.42,.22,.38),(.50,-.24,.36),(-.50,-.20,.37),(0,.46,.40),(.02,-.50,.38)]
    def flat(gr,x0,x1,rr):
        def f(p):
            d=None
            for y,zz,r in B:
                e=np.sqrt((p[:,1]-y)**2+(p[:,2]-zz)**2)-r+gr
                if d is None: d=e
                else: h=np.maximum(.06-np.abs(d-e),0)/.06; d=np.minimum(d,e)-h*h*.015
            q=np.stack([d+rr,np.abs(p[:,0]-(x0+x1)/2)-(x1-x0)/2+rr],-1); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-rr
        return f
    g.sdf(sub(flat(0,.01,.17,.07),flat(.12,.10,.4,.01),.02),(-.05,-1.1,-1.1),(.3,1.1,1.1),fr,.018)
    m=mat('glassm','#E7F6FF',.10,sheen=0,coat=.8); g.sdf(flat(.11,.05,.115,.01),(-.0,-1.1,-1.1),(.2,1.1,1.1),m,.016)
    sh=mat('shine','#FFFFFF',.3,emit=.35); g.sdf(smin([cap((.125,-.36,.06),(.125,.0,.42),.035),cap((.125,-.22,-.10),(.125,.06,.18),.020)],0),(.08,-.6,-.3),(.16,.3,.6),sh,.008,1)
    for y,zz,c in ((.52,-.52,'#FFD866'),(-.56,.50,'#FFB9C0')):
        from girl import star
        o=g.sdf(thin(star((0,0,0),.16)),(-.25,-.12,-.25),(.25,.12,.25),mat('ms'+c,c,.45),.010); o.matrix_local=Matrix.Translation((.20,y,zz))@Matrix.Rotation(math.radians(90),4,'Z')
    return g
def garland():
    u,z=WALLP['garland']; g=G('garland',(0,u,z)); N=7; W2=1.62; sag=lambda y: -.42*(1-(y/W2)**2)+.20
    g.sdf(chain([(.06,-W2+i*W2/8,sag(-W2+i*W2/8)) for i in range(17)],[.016]*17,0),(0,-1.75,-.35),(.14,1.75,.35),mat('string','#D9A877',.7),.010,1)
    for s in (1,-1): g.sdf(sph((.07,s*W2,.21),.06),(-.02,s*W2-.1,.1),(.2,s*W2+.1,.35),gold(),.010)
    from girl import star
    C=['#FFB9C0','#FFE08A','#A5DFCB','#C3B0F2','#BBDDF6','#FFE08A','#FFB9C0']
    for i in range(N):
        y=-W2+(i+.5)*2*W2/N; zz=sag(y)
        if i%2: o=g.sdf(thin(star((0,0,0),.21)),(-.3,-.12,-.3),(.3,.12,.3),mat('ga'+C[i],C[i],.45,coat=.1),.012); o.matrix_local=Matrix.Translation((.10,y,zz-.20))@Matrix.Rotation(math.radians(90),4,'Z')
        else: o=g.sdf(heartf(.18,.24),(-.25,-.12,-.25),(.25,.12,.25),mat('ga'+C[i],C[i],.5),.012); o.matrix_local=Matrix.Translation((.10,y,zz-.17))@Matrix.Rotation(math.radians(90),4,'Z')
    return g

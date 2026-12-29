"""방과 가구 17종. 좌표·점유 면적은 V7 src/myroom/layout.ts의 initial/catalogue 그대로."""
from clay import *
from girl import girl
import os
HERE=os.path.dirname(os.path.abspath(__file__))+'/'; REPO=HERE+'../../public/'; TEX=HERE+'tex/'
RAW=os.environ.get('RAW',HERE+'raw').rstrip('/')+'/'; os.makedirs(RAW,exist_ok=True)
WALL=5.25
def T(p):                       # art px -> tile
    a=(p[1]-OY)/DY; b=(p[0]-OX)/DX; return ((a+b)/2,(a-b)/2)
PLACE=dict(sofa=(283,746),shelf=(512,593),desk=(880,691),stool=(790,738),table=(421,893),plant=(118,825),rug=(421,893),girl=(620,910))
def onw(side, x, y):            # wall piece centre -> (along, height)
    off=abs(x-OX); return off/DX, (OY+off*DY/DX-y)/ZPX
WALLP=dict(window=onw('l',214,423),drawing=onw('r',761,314),stocks=onw('r',947,366),door=onw('r',1128,645))
SLOT=dict(shelf=3.3,desk=1.43,table=.754)
class G:
    """Collects the parts of one object under an empty."""
    def __init__(s,name,at=(0,0,0),turn=0):
        s.root=bpy.data.objects.new(name,None); bpy.context.scene.collection.objects.link(s.root)
        s.name=name; s.root.location=at; s.root.rotation_euler=(0,0,math.radians(turn))
    def _(s,o): o.parent=s.root; return o
    def box(s,c,h,r,m,seg=5): return s._(rounded_box(s.name,c,h,r,m,None,seg))
    def sdf(s,f,lo,hi,m,res=.02,sm=2): return s._(mesh(s.name,f,lo,hi,res,m,None,sm))
    def quad(s,pts,m): return s._(quad(s.name,pts,m))
    def sdf_once(s,key,f,lo,hi,m,at,turn=0,res=.014):
        """되풀이하는 무늬는 한 번만 깎고 자리만 옮긴다. 방 크기마다 길이가 다른 무늬는 lo·hi가 달라 따로 깎는다."""
        o=s._(mesh(key,f,lo,hi,res,m,None,1,key=('once',key,tuple(lo),tuple(hi)))); o.location=at; o.rotation_euler=(0,0,math.radians(-turn) if turn else 0); return o
wood=lambda: mat('wood','#F1D3AB',.55,sheen=.05,coat=.08)
woodD=lambda: mat('woodD','#DDB488',.55,sheen=.05,coat=.08)
cream=lambda: mat('cream','#FFF3DE',.62)
white=lambda: mat('white','#FFFDF8',.55)
mint=lambda: mat('mint','#A5DFCB',.52,coat=.08)
mintL=lambda: mat('mintL','#C6ECDF',.52,coat=.08)
gold=lambda: mat('gold','#FFD05A',.28,coat=.4)
coral=lambda: mat('coral','#F68E7A',.5)
lav=lambda: mat('lav','#C3B0F2',.5)

# 바닥은 wood check mint choco cloud lawn, 벽지는 cream milk stripe sky star butter가 여기 있다
FLOORS,PAPERS={},{}          # themes.py가 더하는 바닥과 벽지 (이름 → 만드는 함수)
def shell(n=8,floor='wood',paper='cream',part=None):
    """한 변이 n칸인 방. part='floor'·'walls'면 그쪽만 만든다. 구석(u=v=0)과 칸 크기는 크기가 달라도 그대로다."""
    g=G('shell'); t=.20; H=WALL
    if part!='walls': lay_floor(g,n,floor,t)
    if part!='floor': hang_paper(g,n,paper,t,H)
    return g
def lay_floor(g,n,kind,t):
    if kind in FLOORS: return FLOORS[kind](g,n,t)
    slab=dict(wood='#EBCDA6',check='#F6D9CF',mint='#CDEBDF',choco='#B07E5C',cloud='#D9CCF4',lawn='#B98B66')[kind]
    g.box((n/2,n/2,-.27),(n/2+t,n/2+t,.17),.12,mat('slab',slab,.6))
    if kind=='wood':
        tones=['#F6E2C6','#F3DDBE','#F8E7CF','#F5E0C2']; a=.5
        for i in range(n*2):
            j=(i*5)%4; cut=[0]; y=2.4+((i*37)%30)/10 if i%2 else 4.6+((i*23)%20)/10
            while y<n-1.2: cut.append(y); y+=3.1+((i*13)%16)/10
            cut.append(n)
            for q in range(len(cut)-1):
                y0,y1=cut[q],cut[q+1]
                g.box((a*(i+.5),(y0+y1)/2,-.05),(a/2-.008,(y1-y0)/2-.008,.05),.018,mat('pl%d'%((j+q)%4),tones[(j+q)%4],.5,sheen=.02,coat=.12),3)
    elif kind in('check','mint','choco'):
        two=dict(check=('#FFFAF1','#FCD3CB'),mint=('#D9F1E8','#BFE6D8'),choco=('#C99974','#BF8D68'))[kind]
        for i in range(n):
            for j in range(n):
                m=mat('ft%d'%((i+j)%2),two[(i+j)%2],.42 if kind!='choco' else .38,sheen=.03,coat=.16)
                g.box((i+.5,j+.5,-.05),(.488,.488,.05),.03 if kind!='choco' else .05,m,3)
                if kind=='choco': g.box((i+.5,j+.5,-.002),(.36,.36,.012),.012,mat('fchoco','#D2A37F',.36,sheen=.03,coat=.2),3)
                if kind=='mint' and (i+j)%2: g.sdf_once('fdot',lambda p: ell((0,0,0),(.13,.13,.02))(p),(-.2,-.2,-.05),(.2,.2,.05),mat('fmd','#FFFDF6',.6),(i+.5,j+.5,-.004))
    elif kind=='cloud':
        c=mat('carpet','#E9E0FB',.95,sheen=.6); bump(c,34,.18); g.box((n/2,n/2,-.05),(n/2-.01,n/2-.01,.055),.05,c)
        e=mat('carpetE','#FFFDF8',.95,sheen=.6); bump(e,34,.18)
        for x0,y0,x1,y1 in ((.42,.42,n-.42,.42),(.42,n-.42,n-.42,n-.42),(.42,.42,.42,n-.42),(n-.42,.42,n-.42,n-.42)): g.box(((x0+x1)/2,(y0+y1)/2,.003*(x0==x1)),((x1-x0)/2+.07,(y1-y0)/2+.07,.016),.016,e,3)
        for i in range(n):
            for j in range(n):
                if (i*3+j*5)%7==2 and 0<i<n-1 and 0<j<n-1: g.sdf_once('fcl',lambda p: smin([ell((0,0,0),(.17,.17,.03)),ell((.16,-.16,0),(.12,.12,.026)),ell((-.15,.15,0),(.13,.13,.026))],.04)(p),(-.4,-.4,-.05),(.4,.4,.05),e,(i+.5,j+.5,.004))
    else:
        c=mat('grass','#BFE3A4',.95,sheen=.5); bump(c,26,.35); g.box((n/2,n/2,-.05),(n/2-.01,n/2-.01,.07),.06,c)
        tuft=lambda p: smin([cap((x,-x,0),(x*2.1,-x*2.1,.10+.03*(x==0)),.022,.008) for x in (-.035,0,.035)],.02)(p)
        flower=lambda p: smin([ell((.055*math.cos(k*1.257),.055*math.sin(k*1.257),0),(.040,.040,.018)) for k in range(5)],.01)(p); core=lambda p: sph((0,0,.012),.028)(p)
        for i in range(n):
            for j in range(n):
                h=(i*7+j*11+i*j*3)%10; x,y=i+.2+(h%4)*.2,j+.25+(h*3%5)*.13
                if h%2: g.sdf_once('tuft',tuft,(-.15,-.15,-.03),(.15,.15,.2),mat('blade','#8FCB86',.8,sheen=.3),(x,y,.015))
                if h in(2,6): g.sdf_once('fl',flower,(-.15,-.15,-.03),(.15,.15,.05),mat('petalw','#FFFDF6',.7),(x,y,.035)); g.sdf_once('flc',core,(-.05,-.05,-.03),(.05,.05,.06),mat('petalc','#FFD25E',.6),(x,y,.04))
def bump(m,scale,strength):
    nt=m.node_tree
    if nt.nodes.get('bump'): return
    N,L=nt.nodes,nt.links; tc=N.new('ShaderNodeTexCoord'); no=N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=scale; no.inputs['Detail'].default_value=2
    b=N.new('ShaderNodeBump'); b.name='bump'; b.inputs['Strength'].default_value=strength; b.inputs['Distance'].default_value=.05
    L.new(tc.outputs['Object'],no.inputs['Vector']); L.new(no.outputs[0],b.inputs['Height']); L.new(b.outputs[0],N['Principled BSDF'].inputs['Normal'])
def hang_paper(g,n,kind,t,H):
    if kind in PAPERS: return PAPERS[kind](g,n,t,H)
    C=dict(cream=('#FFF6EA','#FFE9DD'),milk=('#FFEDE8','#FFFDF6'),stripe=('#EAF7F0','#FFF9EC'),sky=('#D6ECFA','#F3FAFE'),star=('#E3D9FA','#F5EFFF'),butter=('#FFF1C2','#FFFBEA'))[kind]
    w=mat('wall',C[0],.82,sheen=.05); low=mat('wallow',C[1],.8,sheen=.05) if kind!='milk' else gingham('wallow','#FFFDF6','#FFDDD6','#FBC3BA',2.5,(0,2))
    low2=low if kind!='milk' else gingham('wallow2','#FFFDF6','#FFDDD6','#FBC3BA',2.5,(1,2))
    base=mat('base','#FFFDF8',.6); ev=lambda k: [(i+.5)*k for i in range(int(n/k))]
    g.box((-t/2,n/2,H/2-.05),(t/2,(n+t)/2,H/2+.05),.07,w); g.box((n/2,-t/2,H/2-.05),(n/2,t/2,H/2+.05),.07,w)       # 오른쪽(v=0), 왼쪽(u=0)
    L=n/2
    # 문이 서는 자리와 상관없이 벽 끝까지 두른다
    rail=1.55; g.box((.012,L,.76),(.022,L-.01,.76),.01,low2,2); g.box((L,.012,.76),(L-.01,.022,.76),.01,low,2)
    for z,d,h in ((rail,.03,.055),(.16,.04,.16)): g.box((d,L,z),(d+.015,L-.01,h),.04,base); g.box((L,d,z),(L-.01,d+.015,h),.04,base)
    def both(name,f,lo,hi,mt,along,z,res=.014):          # 같은 무늬를 두 벽에. 무늬는 x-z 평면에 그린다
        g.sdf_once(name,f,lo,hi,mt,(along,.004,z),0,res); g.sdf_once(name,f,lo,hi,mt,(.004,along,z),90,res)
    if kind=='stripe':
        s=mat('pstripe','#CDEBDF',.8,sheen=.05)
        for a in ev(.8): g.box((a,.004,(H+rail)/2),(.17,.010,(H-rail)/2-.02),.008,s,2); g.box((.004,a,(H+rail)/2),(.010,.17,(H-rail)/2-.02),.008,s,2)
        for a in ev(.8): g.box((a,.036,.86),(.30,.012,.46),.012,mat('pan','#FFFDF6',.7),2); g.box((.036,a,.86),(.012,.30,.46),.012,mat('pan','#FFFDF6',.7),2)
    elif kind=='sky':
        c=mat('pcloud','#FFFFFF',.85,sheen=.3); f=smin([ell((0,0,0),(.34,.05,.17)),ell((-.20,0,.02),(.20,.05,.13)),ell((.20,0,.0),(.22,.05,.13)),ell((.03,0,.12),(.20,.05,.15))],.05); q=smin([ell((0,0,0),(.20,.04,.09)),ell((.03,0,.06),(.11,.04,.09))],.04)
        for i,a in enumerate(ev(1.6)): both('pc',f,(-.5,-.06,-.25),(.5,.07,.35),c,a,2.55+[0,1.15,.35,1.5,.7][i%5]); both('pq',q,(-.3,-.06,-.15),(.3,.07,.2),c,min(a+.75,n-.4),4.35-[0,1.3,.5,1.7,.9][i%5])
        for a in ev(.8): both('pr',cap((0,0,-.0),(0,0,.0001),.075),(-.1,-.06,-.1),(.1,.09,.1),mat('pdrop','#BFE0F5',.6),a,.86)
    elif kind=='star':
        from girl import star
        A_=star((0,0,0),.12,.0); y=mat('pstar','#FFE08A',.5,coat=.1); wt=mat('pstw','#FFFDF6',.6); d=ell((0,0,0),(.045,.03,.045))
        for i,a in enumerate(ev(.8)):
            for k in range(3): both('ps',A_,(-.2,-.05,-.2),(.2,.05,.2),y if (i+k)%3 else wt,a,2.15+k*1.15+(.55 if i%2 else 0),.012) if 2.15+k*1.15+(.55 if i%2 else 0)<H-.3 else None; both('pd',d,(-.06,-.04,-.06),(.06,.04,.06),wt,a+.0,2.72+k*1.15-(.55 if i%2 else 0),.010) if k<2 or i%2 else None
        for a in ev(.8): g.box((a,.036,.86),(.30,.012,.46),.012,mat('pan','#FFFDFF',.7),2); g.box((.036,a,.86),(.012,.30,.46),.012,mat('pan','#FFFDFF',.7),2)
    elif kind=='butter':
        fl=smin([ell((.105*math.cos(k*1.2566+.3),0,.105*math.sin(k*1.2566+.3)),(.078,.022,.078)) for k in range(5)],.015); co=ell((0,.012,0),(.058,.026,.058))
        for i,a in enumerate(ev(.8)):
            for k in range(4):
                z=2.05+k*.85+(.42 if i%2 else 0)
                if z<H-.25: both('pf',fl,(-.25,-.03,-.25),(.25,.04,.25),mat('pflw','#FFFDF6',.65),a,z,.011); both('po',co,(-.07,-.03,-.07),(.07,.06,.07),mat('pflc','#F9A797',.6),a,z,.010)
        for a in ev(.4): g.box((a,.030,.86),(.012,.012,.62),.01,mat('pbead','#FFE9A8',.7),2); g.box((.030,a,.86),(.012,.012,.62),.01,mat('pbead','#FFE9A8',.7),2)
    elif kind=='milk':
        ht=mat('pheart','#FFFDF8',.6)
        def h(p):
            q=p/.155; x,z=np.abs(q[:,0]),q[:,2]; return smin([ell((.42,0,.25),(.62,.32,.62)),cap((.30,0,0),(0,0,-.78),.42,.12)],.1)(np.stack([x,q[:,1],z],-1))*.155
        for i,a in enumerate(ev(1.0)):
            for k in range(3):
                z=2.25+k*1.05+(.52 if i%2 else 0)
                if z<H-.3: both('ph',h,(-.26,-.07,-.26),(.26,.07,.26),ht,a,z,.011)
def sofa(at,turn=0,look='milk'):
    """look='pudding'은 모양이 같은 푸딩 소파: 앉은 사람 그림을 함께 쓴다."""
    pud=look=='pudding'; g=G('sofa',at,turn); a=mat('sofa','#FFDD8C' if pud else '#FBBDB2',.62 if pud else .72,sheen=.45); b=mat('sofaL','#FFF1CC' if pud else '#FFD0C6',.74,sheen=.45); f=woodD()
    g.sdf(smin([rbox((0,-.02,.36),(1.16,.60,.20),.12)],.05),(-1.3,-.8,.1),(1.3,.8,.8),a)
    back=smin([smin([rbox((x,-.44,.84),(.41,.22,.40),.20),ell((x,-.44,1.13),(.40,.22,.30))],.12) for x in (-.74,0,.74)],.07); lo,hi=(-1.35,-.8,.3),(1.35,0,1.6)
    if pud:
        line=lambda p: 1.13-.15*np.maximum(0,np.sin(p[:,0]*8.6+.9))-.07*np.sin(p[:,0]*4.1)-p[:,2]
        g.sdf(back,lo,hi,a); g.sdf(inter(grow(back,.016),lambda p: line(p)*.8),lo,hi,mat('caramel','#B9723F',.28,sheen=.05,coat=.5),.016)
    else: g.sdf(back,lo,hi,a)
    g.sdf(smin([rbox((x,.14,.60),(.475,.50,.135),.115) for x in (-.49,.49)],0),(-1.1,-.5,.3),(1.1,.8,.9),b)
    for s in (1,-1):
        g.sdf(smin([cap((s*1.08,-.42,.78),(s*1.08,.50,.74),.19),rbox((s*1.08,.03,.46),(.17,.60,.30),.12)],.10),(s*1.08-.35,-.8,.05),(s*1.08+.35,.85,1.15),a)
    for x in (-1,1):
        for y in (-.5,.5): g.sdf(cap((x*.98,y,.04),(x*.98,y,.2),.06,.075),(x*.98-.15,y-.15,-.05),(x*.98+.15,y+.15,.35),f)
    if pud:                     # 체리와 휘핑크림 쿠션
        g.sdf(sph((.22,-.10,.93),.215),(-.1,-.4,.65),(.55,.2,1.25),mat('cherry','#EE6A62',.35,coat=.45),.014)
        g.sdf(chain([(.22,-.12,1.10),(.26,-.14,1.24),(.36,-.16,1.34)],[.022,.018,.020],0),(.1,-.3,1.0),(.5,0,1.45),mat('stem','#7DBB8A',.5),.010,1)
        g.sdf(smin([ell((-.62,-.10,.84),(.27,.20,.13)),ell((-.62,-.11,.98),(.20,.16,.11)),ell((-.62,-.12,1.10),(.11,.10,.10))],.04),(-1.0,-.4,.6),(-.25,.2,1.3),white(),.014)
        return g
    # flower pillow + small lavender pillow, leaning on the back
    M=Matrix.Translation((.20,-.14,.98))@Matrix.Rotation(math.radians(20),4,'X')
    pet=[ell((.20*math.cos(k*math.pi/3),0,.20*math.sin(k*math.pi/3)),(.165,.085,.165)) for k in range(6)]
    g.sdf(xf(smin(pet,.04),M),(-.3,-.5,.5),(.75,.3,1.5),white(),.014); g.sdf(xf(ell((0,.075,0),(.125,.06,.125)),M),(-.1,-.4,.7),(.5,.3,1.2),mat('yolk','#FFCB4D',.45,coat=.2),.012)
    M=Matrix.Translation((-.62,-.10,.96))@Matrix.Rotation(math.radians(20),4,'X')@Matrix.Rotation(math.radians(12),4,'Y')
    o=g.sdf(rbox((0,0,0),(.27,.115,.24),.10),(-.4,-.25,-.4),(.4,.25,.4),gingham('gmint','#FFFDF6','#D3EFE4','#A5DFCB',6.5,(0,2)),.014); o.matrix_local=M
    return g
def doll_spots(turn):
    """진열장 인형 여섯 자리(위 칸 셋, 아래 칸 셋). 그림판은 늘 보는 사람을 향한다."""
    f=Vector((1,1,1)).normalized(); r=Vector((-1,1,0)).normalized(); up=f.cross(r).normalized(); R=Matrix.Rotation(-math.radians(turn),3,'Z'); h=.74; out=[]
    for i in range(6):
        p=Vector(((1-(i%3))*.66,.36,2.08 if i<3 else 1.06))+(R@f)*.05-(R@up)*.03; rr,uu=R@r,R@up; out.append([p-rr*h/2,p+rr*h/2,p+rr*h/2+uu*h,p-rr*h/2+uu*h])
    return out
def shelf(at,turn=0,dolls=True):
    g=G('shelf',at,turn); w=wood(); d=woodD(); c=cream(); X,Y,H=1.21,.46,3.24
    for s in (1,-1): g.box((s*(X-.07),0,H/2),(.07,Y,H/2),.04,w)
    g.box((0,-Y+.04,H/2),(X-.06,.04,H/2-.04),.02,c)
    for z in (.10,1.00,2.02): g.box((0,0,z),(X-.05,Y-.01,.055),.03,w)
    g.box((0,0,H),(X+.04,Y+.04,.075),.06,w)
    for s in (1,-1):
        g.box((s*.55,Y-.05,.56),(.515,.07,.36),.06,mat('drawer','#FFE3BC',.55)); g.sdf(sph((s*.55,Y+.06,.60),.062),(s*.55-.1,Y-.05,.5),(s*.55+.1,Y+.2,.7),coral(),.012)
        for y in (-.32,.32): g.sdf(cap((s*1.05,y,-.0),(s*1.05,y,.08),.07),(s*1.05-.12,y-.12,-.08),(s*1.05+.12,y+.12,.2),d)
    if dolls:
        for i,pts in enumerate(doll_spots(turn)):
            k=[1,5,9,3,12,7][i]; g.quad(pts,image_mat('doll%d'%k,REPO+'claw/dolls/doll-%d.webp'%k,.7,True,emit=.22))
    return g
def desk(at,turn=0):
    g=G('desk',at,turn); a=mint(); l=mintL(); X,Y,H=.60,1.36,1.43
    g.box((0,0,H-.07),(X,Y,.085),.07,a)
    g.box((-.02,.74,.68),(X-.07,.55,.62),.07,a)                 # drawer unit (u+ side)
    for z in (1.02,.62,.24): g.box((X-.085,.74,z),(.05,.46,.165 if z>.3 else .15),.05,l);
    for z in (1.02,.62,.24): g.sdf(sph((X+.0,.74,z),.055),(X-.1,.6,z-.1),(X+.1,.9,z+.1),mat('knob','#FFD866',.35,coat=.3),.012)
    for x in (-1,1): g.sdf(cap((x*(X-.14),-Y+.16,.04),(x*(X-.14),-Y+.16,H-.12),.075,.09),(x*(X-.14)-.2,-Y,-.05),(x*(X-.14)+.2,-Y+.35,H),a)
    g.box((-X+.06,-.45,.98),(.04,.85,.32),.03,l)
    return g
def stool(at,turn=0):
    g=G('stool',at,turn)
    for x in (-1,1):
        for y in (-1,1): g.sdf(cap((x*.30,y*.30,.05),(x*.21,y*.21,.55),.055,.07),(-.5,-.5,-.05),(.5,.5,.7),wood()) if 0 else g.sdf(cap((x*.29,y*.29,.055),(x*.20,y*.20,.55),.06,.075),(x*.25-.2,y*.25-.2,-.05),(x*.25+.2,y*.25+.2,.7),wood())
    g.sdf(smin([cone(.48,.43,.74,.41,.115)],0),(-.55,-.55,.4),(.55,.55,.85),gingham('gcoral','#FFFDF6','#FFD3C9','#F9A797',5.2))
    return g
def table(at,turn=0):
    g=G('table',at,turn)
    def top(p):
        q=p.copy(); k=1.14/.70; r=np.sqrt(q[:,0]**2+(q[:,1]/k)**2);
        e=np.stack([r-.60,np.abs(q[:,2]-.685)-.0],-1); return ln(np.maximum(e,0))+np.minimum(e.max(-1),0)-.085
    g.sdf(top,(-.85,-1.3,.5),(.85,1.3,.85),wood())
    for x in (-1,1):
        for y in (-1,1): g.sdf(cap((x*.40,y*.74,.055),(x*.33,y*.62,.60),.06,.085),(x*.37-.2,y*.68-.25,-.05),(x*.37+.2,y*.68+.25,.75),woodD())
    return g
def rug(at,turn=0):
    g=G('rug',at,turn)
    def oval(ru,rv,z,sc=0,n=0):
        def f(p):
            th=np.arctan2(p[:,0]/rv,p[:,1]/ru); r=np.sqrt((p[:,1]/ru)**2+(p[:,0]/rv)**2)
            e=(r-1-sc*np.abs(np.sin(th*n/2)))*min(ru,rv); q=np.stack([e+.04,np.abs(p[:,2]-z)],-1); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-.04
        return f
    g.sdf(oval(1.66,1.13,.02,.075,34),(-1.4,-1.95,-.05),(1.4,1.95,.12),mat('rugA','#FFFBF1',.9,sheen=.4),.018)
    g.sdf(oval(1.55,1.03,.045),(-1.4,-1.9,-.05),(1.4,1.9,.14),mat('rugB','#CDEBDF',.9,sheen=.4),.018)
    g.sdf(oval(1.36,.86,.055),(-1.4,-1.9,-.05),(1.4,1.9,.15),mat('rugC','#FFF6E2',.9,sheen=.4),.018)
    return g
def plant(at,turn=0):
    g=G('plant',at,turn); pot=mat('pot','#FFF3E2',.5,coat=.1)
    g.sdf(sub(smin([cone(.0,.25,.60,.36,.07),cone(.46,.40,.62,.40,.06)],.03),cone(.5,.29,.9,.30,.03),.02),(-.5,-.5,-.05),(.5,.5,.7),pot)
    g.sdf(ell((0,0,.50),(.32,.32,.08)),(-.4,-.4,.35),(.4,.4,.65),mat('soil','#9A6B52',.9))
    n=Vector((1,1,0)).normalized();
    def heart(p):
        x,z=np.abs(p[:,0]),p[:,2]; return smin([ell((.42,0,.25),(.62,.55,.62)),cap((.30,0,0),(0,0,-.78),.42,.12)],.1)(np.stack([x,p[:,1],z],-1))
    o=g.sdf(lambda p: heart(p/.115)*.115,(-.2,-.12,-.2),(.2,.12,.2),coral(),.010); o.matrix_local=Matrix.Translation(n*.335+Vector((0,0,.27)))@Matrix.Rotation(math.radians(135),4,'Z')@Matrix.Rotation(math.radians(-12),4,'X')
    leafA,leafB=mat('leafA','#7CCBA6',.5,sheen=.12,coat=.08),mat('leafB','#97DABB',.5,sheen=.12,coat=.08)
    body=smin([ell((0,0,.27),(.27,.050,.31)),ell((.14,0,.14),(.19,.050,.20)),ell((-.14,0,.14),(.19,.050,.20))],.10)
    vein=cap((0,-.062,.02),(0,-.062,.46),.018,.008)
    slit=smin([xf(ell((0,0,0),(.16,.3,.022)),Matrix.Translation((sx*.27,0,z))@Matrix.Rotation(math.radians(sx*-32),4,'Y')) for sx in (1,-1) for z in (.20,.36)],0)
    blade=sub(sub(body,vein,.03),slit,.03)
    def curved(p):                       # gentle droop toward the tip
        q=p.copy(); q[:,1]=p[:,1]-.45*np.maximum(p[:,2]-.1,0)**2+.16*np.abs(p[:,0]); return blade(q)
    F=Vector((1,1,0)).normalized(); S=Vector((-1,1,0)).normalized(); Z=Vector((0,0,1))
    # (side, depth, height, lean) in the viewer's frame, back to front
    for i,(s,d,h,l) in enumerate([(.02,-.20,1.44,4),(.44,-.12,1.18,38),(-.44,-.10,1.16,-40),(.60,.08,.86,72),(-.60,.10,.84,-74),(-.02,.20,1.00,-4)]):
        root=Vector((0,0,.48)); at_=S*s*.62+F*d+Z*h*.86
        g.sdf(chain([tuple(root),tuple(root*.35+at_*.65+Z*.05),tuple(at_)],[.030,.026,.022],.02),(-.8,-.8,.4),(.8,.8,1.6),leafA,.02)
        up=(Z*math.cos(math.radians(l))+S*math.sin(math.radians(l))+F*(.12+max(d,0)*.8)).normalized()
        n=(F*.78+Z*.62); n=(n-up*n.dot(up)).normalized(); x=up.cross(n)      # blade faces the viewer
        M=Matrix((x,-n,up)).transposed()
        if M.determinant()<0: M=Matrix((-x,-n,up)).transposed()
        o=g.sdf(lambda p: curved(p/1.02)*1.02,(-.5,-.35,-.12),(.5,.25,.75),leafB if i%2 else leafA,.014); o.matrix_local=Matrix.Translation(at_-up*.04)@M.to_4x4()
    return g
def trophy(at,turn=0):
    g=G('trophy',at,turn); go=gold()
    cup=sub(smin([ell((0,0,.72),(.27,.27,.30)),cone(.70,.27,.92,.30,.04)],.05),smin([ell((0,0,.80),(.21,.21,.26)),cone(.8,.22,1.2,.24,.02)],.04),.02)
    f=smin([cup,cap((0,0,.26),(0,0,.46),.05,.05),ell((0,0,.27),(.15,.15,.05))],.06)
    g.sdf(f,(-.4,-.4,.15),(.4,.4,1.0),go,.012)
    d=Vector((-1,1,0)).normalized()
    for s in (1,-1):
        P=[tuple(d*s*r+Vector((0,0,z))) for r,z in ((.25,.86),(.40,.84),(.42,.68),(.25,.58))]
        g.sdf(chain(P,[.035]*4,.03),(-.45,-.45,.45),(.45,.45,1.0),go,.012)
    g.box((0,0,.13),(.21,.21,.11),.05,mat('tbase','#B98563',.5))
    st=Vector((1,1,0)).normalized()*.288
    from girl import star
    o=g.sdf(star((0,0,0),.10,-.013),(-.2,-.08,-.2),(.2,.08,.2),white(),.008); o.matrix_local=Matrix.Translation(st+Vector((0,0,.74)))@Matrix.Rotation(math.radians(135),4,'Z')@Matrix.Rotation(math.radians(-12),4,'X')
    return g
def computer(at,turn=0):
    g=G('computer',at,turn); c=mat('pc','#FFF0DA',.5,coat=.1)
    g.box((-.12,0,.10),(.26,.34,.05),.04,c); g.box((-.12,0,.50),(.27,.42,.34),.10,c)
    g.box((.16,0,.53),(.03,.33,.24),.025,mat('scr','#6E5E9E',.25,coat=.5)); g.box((.155,0,.22),(.02,.14,.015),.01,mat('pcl','#E9D3B4',.6))
    sm=mat('pix','#BFF2DF',.5,emit=.5)
    for s in (1,-1): g.sdf(ell((.192,s*.11,.58),(.012,.028,.045)),(.15,s*.11-.05,.5),(.22,s*.11+.05,.66),sm,.006,1)
    g.sdf(chain([(.192,-.07,.47),(.192,-.03,.445),(.192,.03,.445),(.192,.07,.47)],[.014]*4,0),(.15,-.1,.4),(.22,.1,.5),sm,.006,1)
    g.box((.46,-.03,.045),(.13,.34,.035),.03,c)
    for r in range(3): g.box((.40+.06*r,-.03,.083),(.018,.28,.008),.007,mat('keys','#E6D7F7',.6),3)
    g.sdf(ell((.46,.44,.045),(.075,.055,.05)),(.3,.3,0),(.6,.6,.12),c,.010)
    return g
def books(at,turn=0):
    g=G('books',at,turn)
    for i,(c,h,t) in enumerate([('#F9A797',.52,.075),('#FFE08A',.44,.06),('#C3B0F2',.56,.07)]):
        y=-.15+i*.145; g.box((0,y,h/2),(.19,t,h/2),.03,mat('bk%d'%i,c,.6)); g.box((.0,y,h/2+.012),(.17,t-.022,h/2-.0),.01,white(),2)
        g.box((.185,y,h*.72),(.012,t*.7,.03),.01,white(),2)
    return g
def pencils(at,turn=0):
    g=G('pencils',at,turn);
    g.sdf(sub(cone(0,.12,.27,.135,.03),cone(.06,.095,.5,.105,.01),.01),(-.2,-.2,-.05),(.2,.2,.35),lav(),.010)
    for (x,y,h,c) in [(.04,.03,.50,'#F68E7A'),(-.05,.03,.45,'#FFD866'),(.0,-.05,.54,'#8FD9C0')]:
        g.sdf(cap((x*.4,y*.4,.05),(x*1.5,y*1.5,h),.028),(-.2,-.2,0),(.2,.2,.65),mat('pn'+c,c,.5),.010); g.sdf(sph((x*1.5,y*1.5,h+.012),.03),(-.2,-.2,.3),(.2,.2,.7),cream(),.010)
    return g
def cake(at,turn=0):
    g=G('cake',at,turn); g.sdf(cone(0,.27,.05,.33,.022),(-.4,-.4,-.03),(.4,.4,.1),white(),.012)
    def wedge(z0,z1,g_=0.0):
        def f(p):
            x,y=(p[:,0]+p[:,1])/math.sqrt(2),(p[:,1]-p[:,0])/math.sqrt(2); a=math.radians(27)
            d=np.maximum.reduce([np.abs(y)*math.cos(a)-(.27-x)*math.sin(a), -(x+.22), np.abs(p[:,2]-(z0+z1)/2)-(z1-z0)/2])
            return d-.025+g_
        return f
    sp=mat('sponge','#FFDFA6',.8)
    for z0,z1,m in [(.07,.13,sp),(.15,.18,mat('jam','#F9A797',.5)),(.20,.26,sp),(.28,.34,white())]: g.sdf(wedge(z0,z1),(-.4,-.4,0),(.4,.4,.45),m,.010,1)
    s=(-.09,-.09,.44); g.sdf(smin([ell(s,(.085,.085,.095))],0),(-.25,-.25,.3),(.1,.1,.6),mat('berry','#F2655A',.35,coat=.4),.010)
    g.sdf(smin([ell((s[0]+.045*math.cos(k*1.26),s[1]+.045*math.sin(k*1.26),.525),(.04,.04,.014)) for k in range(5)],.02),(-.25,-.25,.45),(.1,.1,.6),mat('leafA','#6FC39B'),.008,1)
    return g
def mug(at,turn=0):
    g=G('mug',at,turn); c=mat('mug','#FFFBF2',.4,coat=.25)
    f=sub(cone(0,.135,.25,.145,.04),cone(.07,.105,.5,.115,.02),.01); a=Vector((-1,1,0)).normalized()
    h=chain([tuple(a*r+Vector((0,0,z))) for r,z in ((.12,.19),(.215,.18),(.215,.09),(.12,.075))],[.026]*4,.02)
    g.sdf(smin([f,h],.02),(-.3,-.3,-.03),(.3,.3,.3),c,.010); g.sdf(ell((0,0,.19),(.115,.115,.012)),(-.15,-.15,.15),(.15,.15,.22),mat('cocoa','#B77F60',.4),.010)
    for az,z in ((20,.09),(45,.17),(72,.08)):
        t=math.radians(az); g.sdf(ell((.138*math.cos(t),.138*math.sin(t),z),(.026,.026,.026)),(0,0,0),(.2,.2,.25),coral(),.008,1)
    return g
def window(at=None):
    v,z=WALLP['window']; g=G('window',(v,0,z)); W2,H2=.86,1.18
    def arch(w,h,d,y,r=.03):
        def f(p):
            x,zz=np.abs(p[:,0]),p[:,2]; t=h-w
            q=np.where(zz>t, np.sqrt(x**2+(zz-t)**2)-w, np.maximum(x-w,-(zz+h))); q=np.maximum(q,np.abs(p[:,1]-y)-d) if 0 else q
            e=np.stack([q+r,np.abs(p[:,1]-y)-d+r],-1); return ln(np.maximum(e,0))+np.minimum(e.max(-1),0)-r
        return f
    fr=white(); g.sdf(sub(arch(W2+.13,H2+.13,.09,.09,.05),arch(W2,H2,.3,.09),.02),(-1.2,-.05,-1.5),(1.2,.3,1.5),fr,.018)
    sk=g.sdf(arch(W2+.02,H2+.02,.02,.03,.01),(-1.1,-.02,-1.4),(1.1,.1,1.4),None or image_mat('sky',TEX+'sky.png',.8,emit=.30),.03,0)
    me=sk.data; uv=me.uv_layers.new();
    for l in me.loops: c=me.vertices[l.vertex_index].co; uv.data[l.index].uv=(.5-c.x/2.0,.5+c.z/2.6)
    g.box((0,.09,0),(.035,.035,H2),.03,fr); g.box((0,.09,-.12),(W2,.035,.035),.03,fr); g.box((0,.17,-H2-.13),(W2+.26,.17,.055),.045,fr)
    cu=mat('curtain','#FFCDB8',.75,sheen=.4); ro=woodD()
    g.sdf(cap((-1.42,.22,1.46),(1.42,.22,1.46),.04),(-1.6,.1,1.3),(1.6,.35,1.6),ro)
    for s in (1,-1): g.sdf(sph((s*1.47,.22,1.46),.075),(s*1.47-.12,.1,1.3),(s*1.47+.12,.35,1.6),ro)
    for s in (1,-1):
        folds=[]
        for i in range(5):
            x0=s*(1.36-.15*i); xm=s*(1.32-.055*i); xb=s*(1.36-.085*i)
            folds.append(chain([(x0,.20,1.42),(x0*.985+xm*.015,.21,.9),(xm,.21,-.28),(xb,.20,-1.18)],[.085,.092,.058,.098],.05))
        g.sdf(smin(folds,.035),(min(s*.5,s*1.6),.02,-1.5),(max(s*.5,s*1.6),.42,1.65),cu,.018)
        g.sdf(ell((s*1.21,.21,-.28),(.19,.115,.05)),(s*1.21-.3,.0,-.45),(s*1.21+.3,.45,-.1),mat('tieb','#FFE08A',.5),.012)
    return g
def drawing(at=None):
    u,z=WALLP['drawing']; g=G('drawing',(0,u,z-.12)); w=woodD(); Y,Z=.80,.62
    g.box((.07,0,0),(.06,Y,Z),.055,w); g.box((.135,0,0),(.012,Y-.12,Z-.12),.01,white(),2)
    g.quad([(.150,-Y+.15,-Z+.15),(.150,Y-.15,-Z+.15),(.150,Y-.15,Z-.15),(.150,-Y+.15,Z-.15)],image_mat('art',TEX+'art.png',.85))
    for s in (1,-1): g.sdf(cap((.05,s*.44,Z-.02),(.05,0,Z+.40),.016),(-.02,-.5,.5),(.12,.5,1.15),mat('string','#D9A877',.7),.010,1)
    g.sdf(sph((.07,0,Z+.41),.055),(-.02,-.1,.9),(.2,.1,1.2),gold(),.010)
    return g
def stocks(at=None):
    u,z=WALLP['stocks']; g=G('stocks',(0,u,z)); Y,Z=.92,.56
    g.box((.08,0,0),(.08,Y,Z),.075,mat('sfr','#FFFDF8',.45,coat=.1)); g.box((.155,0,0),(.02,Y-.11,Z-.11),.10 if 0 else .018,mat('sscr','#4A4058',.35,coat=.3))
    up=mat('up','#FF9C89',.4,emit=.55); dn=mat('dn','#8CC8F2',.4,emit=.45); gr=mat('grid','#6A5E7C',.6)
    for zz in (-.22,.0,.22): g.box((.176,0,zz),(.003,Y-.2,.006),.002,gr,1)
    g.sdf(chain([(.185,-.66,-.12),(.185,-.36,-.26),(.185,-.10,-.17),(.185,.22,-.31),(.185,.60,-.25)],[.022]*5,0),(.14,-.8,-.4),(.23,.8,.0),dn,.009,1)
    P=[(.19,-.66,-.10),(.19,-.38,.05),(.19,-.12,-.03),(.19,.22,.22),(.19,.56,.31)]
    g.sdf(chain(P,[.032]*5,0),(.14,-.8,-.2),(.24,.7,.42),up,.009,1)
    g.sdf(smin([cap((.19,.60,.325),(.19,.44,.375),.032),cap((.19,.60,.325),(.19,.50,.19),.032)],0),(.14,.35,.1),(.24,.7,.45),up,.009,1)
    return g
def door(at=None):
    u,z=WALLP['door']; H=3.02; g=G('door',(0,u,0)); w=white(); Y=.86
    for s in (1,-1): g.box((.07,s*(Y+.03),H/2),(.075,.085,H/2),.05,w)
    g.box((.07,0,H),(.085,Y+.13,.10),.06,w)
    g.box((.045,0,H/2-.03),(.06,Y-.05,H/2-.05),.04,mint())
    g.box((.10,0,.62),(.025,Y-.24,.40),.024,mintL())
    def heart(p):
        q=p/.30; y,zz=np.abs(q[:,1]),q[:,2]; return smin([ell((.42,0,.25),(.62,.55,.62)),cap((.30,0,0),(0,0,-.78),.42,.12)],.1)(np.stack([y,q[:,0]*3,zz],-1))*.30
    g.sdf(lambda p: heart(p-A([.105,0,1.98])),(.0,-.5,1.5),(.3,.5,2.5),mat('hw','#FFD0C6',.4,coat=.2),.016)
    g.sdf(sph((.20,-Y+.24,1.36),.075),(.05,-Y+.1,1.2),(.35,-Y+.4,1.5),gold(),.012)
    return g
ALL='rug window drawing stocks door shelf trophy sofa plant desk computer books pencils stool table cake mug'.split()
def slotp(parent,s,elev):
    u,v=T(PLACE[parent]); return W(u+s[0],v+s[1],elev)
def make(n,turn=0,**k):
    F=globals()[n]
    if n in ('window','drawing','stocks','door'): return F()
    if n=='trophy': return F(slotp('shelf',(0,0),SLOT['shelf']+.015))
    if n=='computer': return F(slotp('desk',(0,0),SLOT['desk']+.02))
    if n=='books': return F(slotp('desk',(-1.04,.126),SLOT['desk']+.02))
    if n=='pencils': return F(slotp('desk',(1.046,-.246),SLOT['desk']+.02))
    if n=='cake': return F(slotp('table',(-.54,0),SLOT['table']+.02))
    if n=='mug': return F(slotp('table',(.54,0),SLOT['table']+.02))
    return F(W(*T(PLACE[n])),turn)

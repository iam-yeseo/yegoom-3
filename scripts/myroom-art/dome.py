"""전설 유리 진열대(1×1): 크림색 받침과 둥근 유리 덮개. 앱이 받침, 인형, 유리의 순서로 얹으므로 따로 그린다. 둥글어서 어느 쪽에서 보아도 같다."""
from final import *
from themes import *
HB=.52; R=.37                    # 받침의 높이, 유리의 반지름(칸)
DOLL=(64,78,-39.1)               # 인형이 들어가는 네모: 너비, 높이, 발이 닿는 높이(그림 px, 받침 가운데에서 잰 것)
tor=lambda z,r,k: (lambda p: np.sqrt((np.sqrt(p[:,0]**2+p[:,1]**2)-r)**2+(p[:,2]-z)**2)-k)
gold=lambda: mat('dgold','#F6CB6B',.32,sheen=0,coat=.5)
def dome_base(at):
    g=G('dome',at,0); c=mat('dcream','#FFF3DC',.5,sheen=.1,coat=.2); go=gold(); pad=mat('dpad','#FBD9C4',.85,sheen=.5,emit=.10)
    g.sdf(smin([cone(0,.445,.13,.42,.05),cone(.10,.36,.40,.34,.05),cone(.36,.44,HB,.435,.05)],.06),(-.6,-.6,-.05),(.6,.6,.7),c,.010)
    g.sdf(tor(HB+.004,.395,.026),(-.6,-.6,.4),(.6,.6,.7),go,.007); g.sdf(tor(.135,.405,.018),(-.6,-.6,.05),(.6,.6,.25),go,.007)
    g.sdf(cone(HB-.03,.345,HB+.035,.33,.03),(-.5,-.5,.4),(.5,.5,.7),pad,.009)
    put(g.sdf(thin(star((0,0,0),.088),.035),(-.2,-.1,-.2),(.2,.1,.2),go,.006),Matrix.Rotation(math.radians(-45),4,'Z')@Matrix.Translation((0,.405,.268)))
    return g
def clear():                     # 가장자리만 하얗게 보이고 가운데는 비친다
    m=bpy.data.materials.new('dglass'); m.use_nodes=True; nt=m.node_tree; N,L=nt.nodes,nt.links; N.clear()
    o=N.new('ShaderNodeOutputMaterial'); mx=N.new('ShaderNodeMixShader'); t=N.new('ShaderNodeBsdfTransparent'); b=N.new('ShaderNodeBsdfPrincipled')
    for k,v in {'Base Color':hexc('#EAF6FB'),'Roughness':.16,'Coat Weight':.8,'Emission Color':hexc('#EAF6FB'),'Emission Strength':.25}.items(): b.inputs[k].default_value=v
    lw=N.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value=.32; r=N.new('ShaderNodeMapRange')
    for k,v in {'From Min':.22,'From Max':.92,'To Min':.03,'To Max':.88}.items(): r.inputs[k].default_value=v
    L.new(lw.outputs['Facing'],r.inputs['Value']); L.new(r.outputs[0],mx.inputs[0]); L.new(t.outputs[0],mx.inputs[1]); L.new(b.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],o.inputs[0]); return m
def dome_glass(at):
    g=G('dome',at,0); hood=lambda p: np.where(p[:,2]>HB+.66,ln(np.stack([p[:,0],p[:,1],p[:,2]-HB-.66],-1))-R,np.sqrt(p[:,0]**2+p[:,1]**2)-R)
    g.sdf(lambda p: np.maximum(hood(p),HB+.02-p[:,2]),(-.5,-.5,HB-.05),(.5,.5,HB+1.15),clear(),.010)
    hi=mat('dhi','#FFFFFF',.3,sheen=0,emit=.9); r=R+.004; turn=lambda deg: (math.cos(math.radians(deg)),math.sin(math.radians(deg)))
    c,s=turn(-4); g.sdf(chain([(r*c,r*s,HB+.16),(r*c,r*s,HB+.66)]+[(r*math.cos(t)*c,r*math.cos(t)*s,HB+.66+r*math.sin(t)) for t in (.25,.5,.72)],[.008,.020,.021,.018,.008],.01),(-.5,-.5,HB),(.5,.5,HB+1.15),hi,.006)
    c,s=turn(13); g.sdf(cap((r*c,r*s,HB+.38),(r*c,r*s,HB+.60),.009),(-.5,-.5,HB),(.5,.5,HB+1.15),hi,.005)
    g.sdf(tor(HB+.035,R,.012),(-.5,-.5,HB-.05),(.5,.5,HB+.1),clear(),.006)
    g.sdf(smin([ell((0,0,HB+1.04),(.075,.075,.03)),sph((0,0,HB+1.10),.058)],.03),(-.2,-.2,HB+.9),(.2,.2,HB+1.25),gold(),.006)
    return g

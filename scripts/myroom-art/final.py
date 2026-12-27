"""분리 납품용 렌더: python final.py <job> [...]. 모든 물건은 V7 art 좌표 그대로 잘라 낸다."""
import sys, json
from room import *
from mathutils import Vector
OUT=RAW; S=1.0; SPP=16
def start(th=1):
    reset(); s=bpy.context.scene; s.render.threads_mode='FIXED'; s.render.threads=th; return s
def tree(r): return [o for o in getattr(r,'root',r).children_recursive if o.type=='MESH']
def bounds(obs,pad):
    bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); P=[]
    for o in obs:
        e=o.evaluated_get(dg)
        for c in e.bound_box: w=e.matrix_world@Vector(c); P.append(art(w.y,w.x,w.z))
    x=[p[0] for p in P]; y=[p[1] for p in P]
    return [math.floor(min(x)-pad),math.floor(min(y)-pad),math.ceil(max(x)+pad),math.ceil(max(y)+pad)]
def cam(reg,scale):
    for o in [o for o in bpy.data.objects if o.type=='CAMERA']: bpy.data.objects.remove(o)
    iso_camera(scale,reg)
def catchers():
    m=mat('ct','#F6E2C6',.8); L=[]
    for n,p in (('cf',[(0,0,0),(8,0,0),(8,8,0),(0,8,0)]),('cr',[(0.0,0,0),(0.0,8,0),(0.0,8,WALL),(0.0,0,WALL)]),('cl',[(0,0.0,0),(8,0.0,0),(8,0.0,WALL),(0,0.0,WALL)])):
        o=quad(n,p,m); o.is_shadow_catcher=True; L.append(o)
    return L
PARENT=dict(trophy='shelf',computer='desk',books='desk',pencils='desk',cake='table',mug='table')
def sprite(n,build,parent=None,scale=S,spp=SPP,shadow=True,tag=''):
    """object layer + separate contact-shadow layer, same crop."""
    start(); g=build(); obs=tree(g); reg=bounds(obs,34); reg=[max(-30,reg[0]),max(-30,reg[1]),min(1290,reg[2]),min(1290,reg[3])]
    w=[]
    f=quad('bounce',[(0,0,-.01),(8,0,-.01),(8,8,-.01),(0,8,-.01)],mat('pl0','#F6E2C6',.6)); f.visible_camera=False
    cam(reg,scale); render(OUT+n+tag+'.png',spp)
    if shadow:
        bpy.data.objects.remove(f)
        for o in obs: o.visible_camera=False
        if parent:
            for o in tree(parent()): o.is_shadow_catcher=True
        else: catchers()
        cam(reg,scale*.5); render(OUT+n+tag+'.shadow.png',spp)
    json.dump(dict(region=reg,scale=scale),open(OUT+n+tag+'.json','w')); print('OK',n+tag,reg,flush=True)
for job in sys.argv[1:]:
    if job.startswith('shell-'):                        # floor / walls stay separate layers
        start(2); g=shell(); reg=[0,0,1250,1254]; P=job[6:]
        for o in tree(g):
            bpy.context.view_layer.update(); bb=[o.matrix_world@Vector(c) for c in o.bound_box]; floor=max(c.z for c in bb)<.01
            o.visible_camera = floor==(P=='floor')
        cam(reg,1.2); render(OUT+job+'.png',14); json.dump(dict(region=reg,scale=1.2),open(OUT+job+'.json','w')); print('OK',job,flush=True)
    elif job.startswith('shadow:'):                     # wider crop: the light throws shadows up and to the right
        n=job[7:]; start(); g=girl('stand',135,W(*T(PLACE['girl'])),res=.026) if n=='girl' else make(n); obs=tree(g)
        reg=json.load(open(OUT+n+'.json'))['region']; reg=[reg[0],max(-30,reg[1]-50),min(1290,reg[2]+130),reg[3]]
        for o in obs: o.visible_camera=False
        catchers(); cam(reg,.5); render(OUT+n+'.shadow.png',16); json.dump(dict(region=reg,scale=.5),open(OUT+n+'.shadow.json','w')); print('OK',job,reg,flush=True)
    elif job.startswith('ppose:'):                      # sprite + own shadow, floor only
        _,p,f,l=job.split(':'); c=W(4,4)
        def build():
            if p=='sofa': return sofa(c,-90*int(f))
            if not p.startswith('sit'): return girl(p,int(f),c,res=.02,look=int(l))
            class U: pass
            a,b=sofa(c),girl(p,180,(c.x-.49,c.y+.10,.28),res=.02,look=-32); u=U(); u.children_recursive=list(a.root.children_recursive)+list(b.children_recursive); return u
        n=f'pose-{p}-{f}'; start(); u=build(); obs=tree(u); reg=bounds(obs,8)
        fl=quad('bounce',[(0,0,-.01),(9,0,-.01),(9,9,-.01),(0,9,-.01)],mat('pl0','#F6E2C6',.6)); fl.visible_camera=False
        cam(reg,1.6); render(OUT+n+'.png',14); json.dump(dict(region=reg,scale=1.6),open(OUT+n+'.json','w'))
        bpy.data.objects.remove(fl); reg=[reg[0]-26,reg[1],reg[2]+150,reg[3]+26]
        for o in obs: o.visible_camera=False
        o=quad('cf',[(0,0,0),(12,0,0),(12,12,0),(0,12,0)],mat('ct','#F6E2C6',.8)); o.is_shadow_catcher=True
        cam(reg,.5); render(OUT+n+'.shadow.png',16); json.dump(dict(region=reg,scale=.5),open(OUT+n+'.shadow.json','w')); print('OK',job,flush=True)
    elif job.startswith('girl:'):
        sprite('girl',lambda: girl('stand',135,W(*T(PLACE['girl'])),res=.02),None,1.6)
    elif job.startswith('pose:'):                       # pose:name:facing:look -> one picture with its shadow
        _,p,f,l=job.split(':'); start(); r=girl(p,int(f),W(4,4),res=.018,look=int(l)); reg=bounds(tree(r),30); reg[3]+=6
        catchers(); cam(reg,2.0); render(OUT+f'pose-{p}-{f}.png',16); json.dump(dict(region=reg,scale=2.0),open(OUT+f'pose-{p}-{f}.json','w')); print('OK',job,flush=True)
    elif job.startswith('seat:'):                       # seat:pose -> sofa body / girl / front arm layers + merged
        p=job.split(':')[1]; start(); c=W(4,4); s=sofa(c); gg=girl(p,180,(c.x-.49,c.y+.10,.28),res=.018,look=-32); so,go=tree(s),tree(gg)
        reg=bounds(so+go,30); cam(reg,1.7); ct=catchers()
        render(OUT+f'seat-{p}.png',16)
        if p=='sit':
            for o in ct: bpy.data.objects.remove(o)
            arm=[o for o in so if min((o.matrix_world@v.co).x for v in o.data.vertices)>c.x+.80]
            def show(L):
                for o in so+go: o.visible_camera=o in L
            show([o for o in so if o not in arm]); render(OUT+'seat-body.png',14); show(go); render(OUT+'seat-girl.png',14); show(arm); render(OUT+'seat-arm.png',14)
        json.dump(dict(region=reg,scale=1.7),open(OUT+f'seat-{p}.json','w')); print('OK',job,flush=True)
    elif job.startswith('seat2:'):                      # clean separable layers: sofa / contact / girl / arm
        p=job.split(':')[1]; start(); c=W(4,4); sf=sofa(c); gg=girl(p,180,(c.x-.49,c.y+.10,.28),res=.018,look=-32); so,go=tree(sf),tree(gg)
        reg=json.load(open(OUT+f'seat-{p}.json'))['region']; cam(reg,1.7); bpy.context.view_layer.update()
        arm=[o for o in so if min((o.matrix_world@v.co).x for v in o.data.vertices)>c.x+.80]
        part=job.split(':')[2]
        if part=='sofa':
            for o in go: o.hide_render=True
        elif part=='girl':
            for o in so: o.hide_render=True
        elif part=='arm':
            for o in so+go: o.hide_render=o not in arm
        elif part=='shade':
            for o in go: o.visible_camera=False
        render(OUT+f'lay-{part}.png',14); print('OK',job,flush=True)
    elif job.startswith('turn:'):
        n,t=job.split(':')[1:]; start(); r=globals()[n](W(4,4),-90*int(t)); reg=bounds(tree(r),24); catchers(); cam(reg,1.5); render(OUT+f'{n}-turn{t}.png',14); json.dump(dict(region=reg,scale=1.5),open(OUT+f'{n}-turn{t}.json','w')); print('OK',job,flush=True)
    elif job.startswith('scene:'):                      # scene:name:x0,y0,x1,y1:scale:things
        _,n,reg,sc,th=job.split(':'); start(); shell()
        for k in th.split(','):
            if k=='girl': girl('stand',135,W(*T(PLACE['girl'])),res=.018)
            elif k: make(k)
        reg=list(map(float,reg.split(','))); cam(reg,float(sc)); render(OUT+f'scene-{n}.png',18); print('OK',job,flush=True)
    else:
        n=job; sprite(n,lambda: make(n),(lambda: make(PARENT[n])) if n in PARENT else None)

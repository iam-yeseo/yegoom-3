"""앱에 넣을 그림: 물건·사람을 1254판 2배 크기로, 그림자는 따로. python app.py <job>
사람은 mint/g:stand:s처럼 앞에 캐릭터를 적는다(people.py의 CAST, 없으면 girl). 그림자는 girl의 것을 모두가 함께 쓴다."""
import sys; J=sys.argv[1:]; sys.argv=[sys.argv[0]]
from final import *
import girl as gm, room as rm, furniture as fu, themes as th, parts
MADE=lambda n: getattr(th,n,None) or getattr(fu,n)
P=gm.POSES
P['wave2']=dict(P['wave'],aL=((-.84,-.16,1.32),(-1.40,-.36,1.66)))
P['sitwave2']=dict(P['sitwave'],aL=((-.98,-.04,1.44),(-1.76,-.06,1.92)))
P['rise']=dict(aL=((-.58,.10,1.14),(-.60,-.16,.90)),aR=((.58,.10,1.14),(.60,-.16,.90)),lL=((-.20,-.24,.42),(-.20,-.10,.17),0),lR=((.20,-.24,.42),(.20,-.10,.17),0),bob=-.13,lean=9)     # 앉고 일어나는 사이
P['pass2']=dict(P['pass'],lL=((-.18,-.16,.50),(-.18,.06,.33),-24),lR=((.18,0,.42),(.18,0,.17),0))

O2=RAW
DIR=dict(s=135,se=180,sw=90,n=-45,nw=0,ne=-90,w=45,e=-135)
C=(4,4); SC=2.0
def art0(u=4,v=4,z=0): return art(u,v,z)
def bounce():
    q=quad('bounce',[(0,0,-.01),(12,0,-.01),(12,12,-.01),(0,12,-.01)],mat('pl0','#F6E2C6',.6)); q.visible_camera=False; return q
def shot(name,reg,sc,anchor,spp):
    cam(reg,sc); render(O2+name+'.png',spp); json.dump(dict(region=reg,scale=sc,at=[reg[0]-anchor[0],reg[1]-anchor[1]],size=[reg[2]-reg[0],reg[3]-reg[1]]),open(O2+name+'.json','w'))
def catch(kind,at=None):
    if kind=='disc':            # a tabletop just around the prop
        n=40; r=.62; z=at[2]-.004; me=bpy.data.meshes.new('d'); me.from_pydata([(at[0]+r*math.cos(i*2*math.pi/n),at[1]+r*math.sin(i*2*math.pi/n),z) for i in range(n)],[],[tuple(range(n))]); me.update(); o=bpy.data.objects.new('d',me); me.materials.append(mat('ct','#F6E2C6',.8)); bpy.context.scene.collection.objects.link(o); o.is_shadow_catcher=True
    elif kind=='floor':
        o=quad('cf',[(-3,-3,0),(12,-3,0),(12,12,0),(-3,12,0)],mat('ct','#F6E2C6',.8)); o.is_shadow_catcher=True
    else: catchers()
def pair(name,obs,anchor,shadow='floor',ext=(26,0,150,26),at=None,body=True,tag=''):
    bpy.context.view_layer.update(); reg=bounds(obs,8)
    if body:
        f=bounce(); shot(name,reg,SC,anchor,20); bpy.data.objects.remove(f)
    if shadow:
        for o in obs: o.visible_camera=False
        catch(shadow,at); r=[reg[0]-ext[0],reg[1]-ext[1],reg[2]+ext[2],reg[3]+ext[3]]; shot(name+tag+'.shadow',r,.5,anchor,24)
class U: pass
def mirrored(g):                # reflect across the view axis: same light, other side
    bpy.context.view_layer.update()   # until then matrix_world still says the corner of the room
    g.root.matrix_world=g.root.matrix_world@Matrix(((0,1,0,0),(1,0,0,0),(0,0,1,0),(0,0,0,1))); return g
def dbl():                      # mirrored faces need flipped normals; materials are two sided so nothing else to do
    pass
for job in J:
    WHO,job_=job.split('/') if '/' in job else ('girl',job)
    k,*a=job_.split(':'); start()
    if k=='f':                  # f:id:turn   floor furniture
        n,t=a[0],int(a[1]); F=(lambda at,r: rm.sofa(at,r,'pudding')) if n=='pudding' else MADE(n.replace('_empty','')); at=W(*C)
        if n=='shelf_empty': g=F(at,-90*t,False)
        elif n in('plant','cloudpot') and t: g=mirrored(F(at))
        else: g=F(at,-90*t)
        pair(f"{n.replace('_','-')}-{t}",tree(g),art0(),ext=(26,0,190 if n in('shelf','shelf_empty','closet','fridge') else 150,26))
    elif k=='d':                # d:turn   진열장 인형 여섯 자리의 네모. 그림은 그리지 않는다(인형은 앱이 놓는다)
        t=int(a[0]); at=W(*C); spots=[]; R=Matrix.Rotation(math.radians(-90*t),3,'Z')
        for q in rm.doll_spots(-90*t):
            P=[art(w.y,w.x,w.z) for w in (R@x+at for x in q)]; x=[p[0] for p in P]; y=[p[1] for p in P]; spots.append([min(x)-art0()[0],min(y)-art0()[1],max(x)-min(x),max(y)-min(y)])
        json.dump(spots,open(O2+f'shelf-spots-{t}.json','w'))
    elif k=='fw':               # fw:id:turn:u:v:tag   same piece next to a wall, shadow only
        n,t,u,v,tag=a[0],int(a[1]),float(a[2]),float(a[3]),a[4]; g=MADE(n)(W(u,v),-90*t)
        pair(f'{n}-{t}',tree(g),art0(u,v),'walls',ext=(26,70,190,26),body=False,tag='.'+tag)
    elif k=='p':                # p:id:turn   prop on a tabletop
        n,t=a[0],int(a[1]); at=W(4,4,0); F=MADE(n)
        g=F(at,-90*t*(2 if n=='mug' else 1)); pair(f'{n}-{t}',tree(g),art0(),'disc',ext=(20,10,60,20),at=at)
    elif k=='w':                # w:id:side   wall piece, 0 = its first wall
        n,t=a[0],int(a[1]); blank=n=='frame'; src='drawing' if blank else n
        if blank:
            o0=rm.image_mat; rm.image_mat=lambda nm,pth,*z,**y: mat('blank','#FFFEFA',.85,emit=.10) if nm=='art' else o0(nm,pth,*z,**y)
        g=MADE(src)(); al,z=rm.WALLP[src]; left0=src=='window'; right=left0==bool(t); off=al
        if t:                   # turn to the other wall at the same distance from the corner
            zz=g.root.location.z; g.root.rotation_euler=(0,0,math.radians(-90 if left0 else 90)); g.root.location=(0,off,zz) if left0 else (off,0,zz)
        an=(OX+off*DX*(1 if right else -1),OY+off*DY-z*ZPX)
        pair(f"{n}-{t}",tree(g),an,'walls',ext=(20,60,70,20))
    elif k=='g':                # g:pose:dir[:blink]
        p,d=a[0],a[1]; bl=len(a)>2; look={'se':-10,'sw':10}.get(d,0) if p=='stand' else 0
        g=girl(p,DIR[d],W(*C),res=.018,look=look,blink=bl,who=WHO); n=f"{WHO}-{'blink' if bl else p}-{d}"
        obs=tree(g); reg=bounds(obs,8)
        if bl: reg=json.load(open(O2+f'{WHO}-{p}-{d}.json'))['region']
        f=bounce(); shot(n,reg,SC,art0(),18); bpy.data.objects.remove(f)
        if WHO=='girl' and p in('stand','rise') and not bl and d=='s':
            for o in obs: o.visible_camera=False
            catch('floor'); shot(n+'.shadow',[reg[0]-26,reg[1],reg[2]+150,reg[3]+26],.5,art0(),24)
    elif k=='s':                # s:seat:turn:slot:pose[:blink]   the sofa hides what is behind it
        sd,t,sl,p=a[0],int(a[1]),int(a[2]),a[3]; bl=len(a)>4; c=W(*C)
        if sd in('sofa','navysofa','rattanbench'):      # 셋 다 앉는 높이와 자리가 같다
            s=rm.sofa(c,-90*t) if sd=='sofa' else MADE(sd)(c,-90*t); R=Matrix.Rotation(math.radians(-90*t),3,'Z'); q=R@Vector((.49 if sl==0 else -.49,.10,.28)); at=c+q; fc=180-90*t; look=[-32,32,0,0][t]
        elif sd=='cherrychair': s=MADE(sd)(c,-90*t); at=(c.x,c.y,.30); fc=180-90*t; look=0
        else: s=rm.stool(c); at=(c.x,c.y,.30); fc=135; look=0
        g=girl(p,fc,at,res=.018,look=look,blink=bl,who=WHO); so,go=tree(s),tree(g); n=f"{WHO}-{sd}{t}{sl}-{'blink' if bl else p}"
        reg=bounds(go,8)
        if bl: reg=json.load(open(O2+f'{WHO}-{sd}{t}{sl}-{p}.json'))['region']
        for o in so: o.is_holdout=True
        f=bounce(); shot(n,reg,SC,art0(),18); bpy.data.objects.remove(f)
        if not bl and WHO=='girl' and p=='sit':
            for o in so: o.is_holdout=False; o.is_shadow_catcher=True
            for o in go: o.visible_camera=False
            catch('floor'); shot(n+'.shadow',[reg[0]-20,reg[1],reg[2]+110,reg[3]+20],1.0,art0(),24)
    elif k=='shell':            # shell:floor|walls:kind:n   바닥과 벽은 따로 그린다
        part,kind,n=a[0],a[1],int(a[2]); g=shell(n,**{'floor':kind} if part=='floor' else {'paper':kind},part=part)
        if part=='walls':       # 바닥에서 올라오는 빛
            q=quad('bounce',[(0,0,-.01),(n,0,-.01),(n,n,-.01),(0,n,-.01)],mat('pl0','#F6E2C6',.6)); q.visible_camera=False
        else:                   # 벽 아래의 그늘
            for o in tree(shell(n,part='walls')): o.visible_camera=False
        side=SIDE+147*(n-8); x0,y0=625-side/2-2,-32*(n-8); reg=[x0,y0,x0+side,y0+side]; shot(f'{part}-{kind}-{n}',reg,min(2,2600/side),(0,0),16)
    print('OK',job,flush=True)

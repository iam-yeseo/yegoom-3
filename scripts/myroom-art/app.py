"""앱에 넣을 그림: 물건·사람을 1254판 2배 크기로, 그림자는 따로. python app.py <job>
사람은 mint/g:stand:s처럼 앞에 캐릭터를 적는다(people.py의 CAST, 없으면 girl). 그림자는 girl의 것을 모두가 함께 쓴다.
사람은 두 층으로도 그린다: head+bob+cherry/…(완성형은 head+mint/…)는 머리(얼굴·머리 모양·액세서리), wear+sailor/…(wear+mint/…)는 몸(옷·팔다리). 몸 위에 머리를 얹으면
한 사람이 된다. 몸을 그릴 때 얼굴은 보이지 않게 두어 턱 밑의 그늘은 그대로 받고, 머리를 그릴 때 몸은 도려내는 틀로 두어 손을 흔들 때
머리 앞을 지나는 팔이 가려지지 않는다. 틀은 소매가 가장 얇은 sailor로 해서 어느 옷에서도 사이가 뜨지 않는다."""
import sys; J=sys.argv[1:]; sys.argv=[sys.argv[0]]
from final import *
import girl as gm, room as rm, furniture as fu, themes as th, people, numpy as np; CAST8=list(people.CAST); import parts, dome
from PIL import Image, ImageFilter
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
def person(p,fc,at,**k):        # WHO가 층이면 그 층만 보이게 한다. 돌려주는 것은 (사람, 보이는 부품)
    f,*a=WHO.split('-'); full=WHO if not a else a[0] if a[0] in CAST8 else f'{a[0]}+sailor+{a[1]}' if f=='head' else f'bob+{a[0]}+none'
    g=girl(p,fc,at,res=.018,who=full,**k); on=[o for o in tree(g) if f not in ('head','wear') or bool(o.get('head'))==(f=='head')]
    for o in tree(g):
        if o not in on:
            if f=='head': o.is_holdout=True
            elif '-h-' in o.name: o.hide_render=True        # 머리카락이 어깨에 닿은 자리가 검게 남지 않게 얼굴만 그늘을 드리운다
            else: o.visible_camera=False
    return g,on
def seat(sd,t,sl):              # 앉을 물건, 앉는 자리, 보는 쪽, 고개. 긴 의자 넷은 앉는 높이와 자리가 같다
    c=W(*C); make=rm.sofa if sd=='sofa' else (lambda at,r: rm.sofa(at,r,'pudding')) if sd=='pudding' else MADE(sd)
    if sd in('sofa','pudding','navysofa','rattanbench'): q=Matrix.Rotation(math.radians(-90*t),3,'Z')@Vector((.49 if sl==0 else -.49,.10,.28)); return make(c,-90*t),c+q,180-90*t,[-32,32,0,0][t]
    if sd=='cherrychair': return make(c,-90*t),Vector((c.x,c.y,.30)),180-90*t,[-32,32,0,0][t]
    return rm.stool(c),Vector((c.x,c.y,.30)),135,0
def hip(at): c=W(*C); a,b=art(at.y,at.x,at.z),art(c.y,c.x,c.z); return [round(a[0]-b[0],1),round(a[1]-b[1],1)]
BODIES=[*CAST8,*(f'bob+{w}+none' for w in parts.WEAR)]          # 의자 조각을 도려낼 때 세우는 몸 전부
def piece(im,who):               # 앉은 사람과 겹치는 데만 남긴다. 도려낸 가장자리에는 검정이 번져 있어, 가는 테두리는 버리고 색은 안쪽에서 채운다
    a=Image.fromarray(np.minimum(im[...,3],who)); core=a.filter(ImageFilter.MinFilter(5)); out=im.astype(float); out[...,3]=np.minimum(a,core.filter(ImageFilter.MaxFilter(5)))
    k=(np.asarray(core)>250).astype(float); line=lambda x,ax: sum(np.roll(x,i,ax) for i in range(-3,4))/7; blur=lambda x: line(line(x,0),1); w=blur(k)
    for i in range(3): out[...,i]=np.where((k<1)&(w>0),blur(out[...,i]*k)/np.maximum(w,1e-6),out[...,i])
    return out.clip(0,255).round().astype('uint8')
def mirrored(g):                # reflect across the view axis: same light, other side
    bpy.context.view_layer.update()   # until then matrix_world still says the corner of the room
    g.root.matrix_world=g.root.matrix_world@Matrix(((0,1,0,0),(1,0,0,0),(0,0,1,0),(0,0,0,1))); return g
def dbl():                      # mirrored faces need flipped normals; materials are two sided so nothing else to do
    pass
for job in J:
    WHO,job_=job.split('/') if '/' in job else ('girl',job)
    if WHO[:5] in('head+','wear+'): WHO=WHO.replace('+','-')
    k,*a=job_.split(':'); start()
    if k=='f':                  # f:id:turn   floor furniture
        n,t=a[0],int(a[1]); F=(lambda at,r: rm.sofa(at,r,'pudding')) if n=='pudding' else MADE(n.replace('_empty','')); at=W(*C)
        if n=='shelf_empty': g=F(at,-90*t,False)
        elif n in('plant','cloudpot') and t: g=mirrored(F(at))
        else: g=F(at,-90*t*(2 if n=='moonlamp' else 1))      # 옆에서 보면 막대가 되는 초승달은 앞과 뒤만 그린다
        pair(f"{n.replace('_','-')}-{t}",tree(g),art0(),ext=(26,0,190 if n in('shelf','shelf_empty','closet','fridge') else 150,26))
    elif k=='d':                # d:turn   진열장 인형 여섯 자리의 네모. 그림은 그리지 않는다(인형은 앱이 놓는다)
        t=int(a[0]); at=W(*C); spots=[]; R=Matrix.Rotation(math.radians(-90*t),3,'Z')
        for q in rm.doll_spots(-90*t):
            P=[art(w.y,w.x,w.z) for w in (R@x+at for x in q)]; x=[p[0] for p in P]; y=[p[1] for p in P]; spots.append([min(x)-art0()[0],min(y)-art0()[1],max(x)-min(x),max(y)-min(y)])
        json.dump(spots,open(O2+f'shelf-spots-{t}.json','w'))
    elif k=='dome':             # 유리 진열대: 받침(dome-base), 유리(dome-glass), 둘을 합친 것(dome), 인형이 들어가는 네모
        at=W(*C); base,glass=tree(dome.dome_base(at)),tree(dome.dome_glass(at)); reg=bounds(base+glass,8); layers=[]
        for n,on,off,spp in (('dome-base-0',base,glass,48),('dome-glass-0',glass,base,64)):
            for o in base+glass: o.hide_render=o in off
            f=bounce(); shot(n,reg,SC,art0(),spp); bpy.data.objects.remove(f); layers.append(Image.open(O2+n+'.png').convert('RGBA'))
        Image.alpha_composite(*layers).save(O2+'dome-0.png'); json.dump(json.load(open(O2+'dome-base-0.json')),open(O2+'dome-0.json','w'))
        for o in base: o.hide_render=False
        for o in glass: o.hide_render=True                  # 유리는 그림자를 드리우지 않는다
        pair('dome-0',base,art0(),body=False); w,h,foot=dome.DOLL; json.dump([-w/2,foot-h,w,h],open(O2+'dome-spot.json','w'))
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
        g,obs=person(p,DIR[d],W(*C),look=look,blink=bl); n=f"{WHO}-{'blink' if bl else p}-{d}"
        reg=bounds(obs,8)
        if bl: reg=json.load(open(O2+f'{WHO}-{p}-{d}.json'))['region']
        f=bounce(); shot(n,reg,SC,art0(),18); bpy.data.objects.remove(f)
        if WHO=='girl' and p in('stand','rise') and not bl and d=='s':
            for o in obs: o.visible_camera=False
            catch('floor'); shot(n+'.shadow',[reg[0]-26,reg[1],reg[2]+150,reg[3]+26],.5,art0(),24)
    elif k=='s':                # s:seat:turn:slot:pose[:blink]   the sofa hides what is behind it
        sd,t,sl,p=a[0],int(a[1]),int(a[2]),a[3]; bl=len(a)>4; s,at,fc,look=seat(sd,t,sl)
        g,go=person(p,fc,at,look=look,blink=bl); so=tree(s); n=f"{WHO}-{sd}{t}{sl}-{'blink' if bl else p}"
        reg=bounds(go,8)
        if bl: reg=json.load(open(O2+f'{WHO}-{sd}{t}{sl}-{p}.json'))['region']
        for o in so: o.is_holdout=True
        f=bounce(); shot(n,reg,SC,art0(),18); bpy.data.objects.remove(f)
        if not bl and WHO=='girl' and p=='sit':
            for o in so: o.is_holdout=False; o.is_shadow_catcher=True
            for o in go: o.visible_camera=False
            catch('floor'); shot(n+'.shadow',[reg[0]-20,reg[1],reg[2]+110,reg[3]+20],1.0,art0(),24)
    elif k=='sit':              # sit:turn|s:pose[:blink]   의자 없이 앉은 모습. 어느 의자에나 앉히고 의자 조각(over)을 얹는다
        t,p=a[0],a[1]; bl=len(a)>2; at=W(*C); fc,look=(135,0) if t=='s' else (180-90*int(t),[-32,32,0,0][int(t)])
        g,go=person(p,fc,at,look=look,blink=bl); n=f"{WHO}-sit{t}-{'blink' if bl else p}"; reg=bounds(go,8)
        if bl: reg=json.load(open(O2+f'{WHO}-sit{t}-{p}.json'))['region']
        f=bounce(); shot(n,reg,SC,art0(),18); bpy.data.objects.remove(f)
    elif k=='over':             # over:seat:turn:slot[:cat]   몸보다 앞에 있는 의자 조각(팔걸이, 돌아앉은 등받이). 몸, 조각, 머리 순서로 얹는다
        sd,t,sl=a[0],int(a[1]),int(a[2]); s,at,fc,look=seat(sd,t,sl); so=tree(s); own=a[3] if len(a)>3 else None      # own: 긴 머리가 의자 뒤로 넘어가는 캐릭터의, 머리 위에 얹는 조각
        n=f'{sd}-{t}.over{sl}'+(f'-{own}' if own else ''); P3=('sit','sitwave','sitwave2'); gs=[(w,p,tree(girl(p,fc,at,res=.034,look=look,who=w))) for w in ([own] if own else BODIES) for p in P3]
        go=[o for _,_,g in gs for o in g]; ish=lambda o: bool(o.get('head')); show=[o for o in go if ish(o)==bool(own)]; reg=bounds(show,8)
        for o in so+go: o.hide_render=o not in show
        shot(n+'.who',reg,SC,art0(),1); who_=np.asarray(Image.open(O2+n+'.who.png').convert('RGBA').getchannel('A').filter(ImageFilter.MaxFilter(3)))
        for o in so: o.hide_render=False
        for w,p,g in gs:        # 그늘은 앉은 그림자(girl-…-sit.shadow)와 같게 한 사람만 드리운다
            for o in g:
                one=p=='sit' and w in (own,'girl'); cut=bool(own) or not ish(o); o.hide_render=not(cut or one); o.is_holdout=cut; o.visible_camera=cut
                o.visible_diffuse=o.visible_glossy=o.visible_transmission=False; o.visible_shadow=one
        f=bounce(); shot(n,reg,SC,art0(),20); bpy.data.objects.remove(f)
        Image.fromarray(piece(np.asarray(Image.open(O2+n+'.png').convert('RGBA')),who_)).save(O2+n+'.png')
        j=json.load(open(O2+n+'.json')); j['hip']=hip(at); json.dump(j,open(O2+n+'.json','w'))
    elif k=='part':             # part:hair|wear|acc:id   고르는 칸에 쓰는 견본. 그 부품만 정면으로
        kind,n=a[0],a[1]; full={'hair':f'{n}+sailor+none','wear':f'bob+{n}+none','acc':f'bob+sailor+{n}'}[kind]; g=girl('stand',135,W(*C),res=.018,who=full); keep=[]
        for o in tree(g):
            m=o.name.split('girl-stand-')[1].split('.')[0]; hd=m.startswith('h-') or m in('face','eyes','hl','brow','mouth','tongue')
            if {'hair':hd,'wear':m.startswith('w-') or m in('sleeve','pants','shoes','socks'),'acc':m in('h-pin','h-pinhl','h-pinstem','h-glass','h-band','h-sprout')}[kind]: keep.append(o)
            else: o.hide_render=True
        if kind!='wear': g.rotation_euler=(0,0,math.radians(135)); bpy.context.view_layer.update()
        f=bounce(); shot(f'part-{kind}-{n}',bounds(keep,6),3.0 if kind=='acc' else SC,art0(),20); bpy.data.objects.remove(f)
    elif k=='shell':            # shell:floor|walls:kind:n   바닥과 벽은 따로 그린다
        part,kind,n=a[0],a[1],int(a[2]); g=shell(n,**{'floor':kind} if part=='floor' else {'paper':kind},part=part)
        if part=='walls':       # 바닥에서 올라오는 빛
            q=quad('bounce',[(0,0,-.01),(n,0,-.01),(n,n,-.01),(0,n,-.01)],mat('pl0','#F6E2C6',.6)); q.visible_camera=False
        else:                   # 벽 아래의 그늘
            for o in tree(shell(n,part='walls')): o.visible_camera=False
        side=SIDE+147*(n-8); x0,y0=625-side/2-2,-32*(n-8); reg=[x0,y0,x0+side,y0+side]; shot(f'{part}-{kind}-{n}',reg,min(2,2600/side),(0,0),16)
    print('OK',job,flush=True)

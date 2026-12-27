"""렌더 원본(raw) → public/myroom/*.webp 와 src/myroom/sprites.ts. python export.py"""
import sys, os, json, glob, math
from PIL import Image, ImageFilter
import numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); RAW=os.environ.get('RAW',HERE+'/raw').rstrip('/')+'/'; REPO=os.path.abspath(HERE+'/../..'); OUT=os.environ.get('OUT',REPO+'/public/myroom/'); os.makedirs(OUT,exist_ok=True)
Q=dict(quality=84,method=6,alpha_quality=90); meta={}; sizes={}
def load(n): return Image.open(RAW+n+'.png').convert('RGBA'), json.load(open(RAW+n+'.json'))
def save(im,f): im.save(OUT+f,'WEBP',**Q); sizes[f]=os.path.getsize(OUT+f)
def tight(ims,pad=3,th=8):
    a=np.max([np.asarray(i)[...,3] for i in ims],axis=0); ys,xs=np.where(a>th); h,w=a.shape
    return max(0,(xs.min()-pad)//2*2),max(0,(ys.min()-pad)//2*2),min(w,-(-(xs.max()+1+pad)//2)*2),min(h,-(-(ys.max()+1+pad)//2)*2)
def bleed(im):                      # 투명한 픽셀에 가장자리 색을 채워 축소할 때 어두운 테가 생기지 않게 한다
    a=np.asarray(im).astype(float); al=a[...,3:]/255; pre=np.dstack([a[...,:3]*al,al*255]).clip(0,255).astype('uint8')
    b=np.asarray(Image.fromarray(pre).filter(ImageFilter.GaussianBlur(5))).astype(float); k=b[...,3:]/255; fill=np.where(k>.004,b[...,:3]/np.maximum(k,.004),a[...,:3]).clip(0,255)
    o=a.copy(); m=al[...,0]<.02; o[m,:3]=fill[m]; return Image.fromarray(o.clip(0,255).astype('uint8'),'RGBA')
def half(im):
    a=np.asarray(im).astype(float); al=a[...,3:]/255; p=np.dstack([a[...,:3]*al,al*255]); h,w=p.shape[:2]; p=p.reshape(h//2,2,w//2,2,4).mean((1,3)); k=p[...,3:]/255
    return Image.fromarray(np.dstack([np.where(k>0,p[...,:3]/np.maximum(k,1e-6),255),p[...,3:]]).clip(0,255).round().astype('uint8'),'RGBA')
def both(im,name): im=bleed(im); save(im,name+'@2x.webp'); save(half(im),name+'.webp')
def body(src,name=None):
    im,j=load(src); s=j['scale']; assert s==2; x0,y0,x1,y1=tight([im]); both(im.crop((x0,y0,x1,y1)),name or src)
    meta[name or src]=[round(j['at'][0]+x0/s,1),round(j['at'][1]+y0/s,1),(x1-x0)/s,(y1-y0)/s]
def shade(src,name,cap=118,gain=1.12,disc=None,rug=False,blur=1.2):
    im,j=load(src); s=j['scale']; a=np.asarray(im)[...,3].astype(float); h,w=a.shape
    if rug: a=np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(3))).astype(float)
    a=np.clip(a-11,0,None)*255/244; a=cap*(1-np.exp(-a/cap))*gain
    e=max(4,min(h,w)*.07); y=np.minimum(np.arange(h),np.arange(h)[::-1])[:,None]; x=np.minimum(np.arange(w),np.arange(w)[::-1])[None]; a*=np.clip(y/e,0,1)*np.clip(x/e,0,1)
    if disc:                        # 탁자 위 그림자는 물건 둘레에서만 부드럽게 끝난다
        X=(np.arange(w)+.5)/s+j['at'][0]; Y=(np.arange(h)+.5)/s+j['at'][1]; u=(Y[:,None]/42.5+X[None]/73.5)/2; v=(Y[:,None]/42.5-X[None]/73.5)/2; r=np.hypot(u,v); a*=np.clip((disc-r)/(disc*.45),0,1)
    o=np.zeros((h,w,4),'uint8'); o[...,:3]=(99,62,37); o[...,3]=a.clip(0,255); im=Image.fromarray(o,'RGBA').filter(ImageFilter.GaussianBlur(blur))
    b=np.asarray(im)[...,3]; ys,xs=np.where(b>3); x0,y0,x1,y1=xs.min(),ys.min(),xs.max()+1,ys.max()+1; save(im.crop((x0,y0,x1,y1)),name+'.webp')
    meta[name]=[round(j['at'][0]+x0/s,1),round(j['at'][1]+y0/s,1),(x1-x0)/s,(y1-y0)/s]
def sheet(name,cells):              # 같은 방향의 자세를 한 줄로: 자세가 바뀌어도 새 파일을 기다리지 않는다
    L=[load(s) for _,s in cells]; X0=min(j['at'][0] for _,j in L); Y0=min(j['at'][1] for _,j in L); X1=max(j['at'][0]+j['size'][0] for _,j in L); Y1=max(j['at'][1]+j['size'][1] for _,j in L)
    W,H=math.ceil(X1-X0)*2,math.ceil(Y1-Y0)*2; fr=[]
    for im,j in L: c=Image.new('RGBA',(W,H)); c.paste(im,(round((j['at'][0]-X0)*2),round((j['at'][1]-Y0)*2))); fr.append(c)
    x0,y0,x1,y1=tight(fr); w,h=x1-x0,y1-y0; o=Image.new('RGBA',(w*len(fr),h))
    for i,c in enumerate(fr): o.paste(c.crop((x0,y0,x1,y1)),(w*i,0))
    both(o,name); meta[name]=[round(X0+x0/2,1),round(Y0+y0/2,1),w/2,h/2,[c for c,_ in cells]]
have=lambda n: os.path.exists(RAW+n+'.png')
PART=bool(os.environ.get('PARTIAL'))          # PARTIAL=1이면 raw/에 있는 그림만 내보낸다(sprites.ts는 TS=로 다른 곳에)
if PART:
    _b,_s,_h=body,shade,sheet
    def body(src,name=None):
        if have(src): _b(src,name)
    def shade(src,name,**k):
        if have(src): _s(src,name,**k)
    def sheet(name,cells):
        if cells: _h(name,cells)
# 방 바탕: 바닥과 벽지를 크기마다 따로. 이음매의 짙은 선만 바탕에 어울리는 색으로 바꾼다
SEAM=dict(wood=(205,166,124,165),check=(226,176,160,165),mint=(150,200,180,165),choco=(140,98,70,95),cloud=(178,160,224,165),lawn=(120,150,90,95),
    cream=(205,166,124,165),milk=(226,176,160,165),stripe=(150,200,180,165),sky=(150,186,212,165),star=(178,160,224,165),butter=(222,186,112,165))
def warm(im,kind):
    r,g,b,lo=SEAM[kind]; a=np.asarray(im).astype(float).copy(); L=a[...,:3]@[.299,.587,.114]; t=np.clip((lo-L)/70,0,1)*(a[...,3]>0); a[...,:3]=a[...,:3]*(1-t[...,None])+np.array([r,g,b])*t[...,None]; return Image.fromarray(a.clip(0,255).astype('uint8'),'RGBA')
def layer(src,kind):
    im,j=load(src); s=j['scale']; x0,y0,x1,y1=tight([im]); im=bleed(warm(im,kind).crop((x0,y0,x1,y1))); save(im,src+'@2x.webp'); w,h=round((x1-x0)/s),round((y1-y0)/s)
    a=np.asarray(im).astype(float); al=a[...,3:]/255; p=[Image.fromarray(c.astype('float32')).resize((w,h),Image.LANCZOS) for c in np.moveaxis(np.dstack([a[...,:3]*al,al*255]),-1,0)]; p=np.dstack([np.asarray(c) for c in p]); q=p[...,3:].clip(0,255)/255
    save(Image.fromarray(np.dstack([np.where(q>.003,p[...,:3]/np.maximum(q,.003),255),p[...,3:]]).clip(0,255).round().astype('uint8'),'RGBA'),src+'.webp')
    meta[src]=[round(j['at'][0]+x0/s,1),round(j['at'][1]+y0/s,1),w,h]
for n in range(8,13):
    for part,ks in (('floor','wood check mint choco cloud lawn'),('walls','cream milk stripe sky star butter')):
        for k in ks.split():
            if have(f'{part}-{k}-{n}') or not PART: layer(f'{part}-{k}-{n}',k)
# 가구·소품·벽 장식
TURNS=dict(sofa=4,shelf=4,desk=4,table=2,plant=2,rug=2,stool=1,pudding=4,bed=4,nap=4,closet=4,fridge=4,books2=4,cloudpot=2,butter=2,macaron=1,lamp=1,marsh=1,daisy=1)
PROPS=dict(trophy=4,computer=4,books=4,pencils=1,cake=2,mug=2,jam=1,fishbowl=1,radio=4)
RUGS=('rug','butter','daisy')
for n,ts in {**TURNS,**PROPS,**dict.fromkeys('window drawing frame stocks door clock mirror garland'.split(),2)}.items():
    for t in range(ts): body(f'{n}-{t}')
for t in (0,1): body(f'shelf-empty-{t}')
for n,ts in TURNS.items():
    for t in range(ts):
        if n in RUGS: shade(f'{n}-{t}.shadow',f'{n}-{t}.shadow',cap=60,rug=True)
        elif n!='pudding': shade(f'{n}-{t}.shadow',f'{n}-{t}.shadow')        # 푸딩 소파는 소파의 그림자를 쓴다
for n in 'window drawing stocks door clock mirror garland'.split():
    for t in (0,1): shade(f'{n}-{t}.shadow',f'{n}-{t}.shadow')
for n in 'sofa-0.wall sofa-1.wall shelf-0.corner shelf-0.wall shelf-1.wall desk-0.wall desk-3.wall bed-0.wall bed-1.wall closet-0.wall closet-1.wall fridge-0.wall fridge-1.wall books2-0.wall books2-1.wall nap-0.wall nap-1.wall nap-2.wall nap-3.wall'.split(): shade(n+'.shadow',n+'.shadow')
for n,ts in PROPS.items():
    for t in range(ts): shade(f'{n}-{t}.shadow',f'{n}-{t}.shadow',cap=92,disc=.62 if n=='computer' else .44)
# 진열장 인형 여섯 자리의 네모
spots={}
for t in (0,1):
    if os.path.exists(RAW+f'shelf-spots-{t}.json'): spots[t]=json.load(open(RAW+f'shelf-spots-{t}.json'))
# 사람: 캐릭터마다 자세 묶음을 따로. 그림자는 girl의 것을 모두가 쓴다
from jobs import CAST
for w in CAST:
    for d in 's se sw n nw ne w e'.split(): sheet(f'{w}-{d}',[(p,f'{w}-{p}-{d}') for p in 'stand walk1 pass walk2 pass2 blink wave wave2 rise'.split() if have(f'{w}-{p}-{d}')])
    for k in [f'sofa{t}{s}' for t in range(4) for s in (0,1)]+['stool00']: sheet(f'{w}-{k}',[(p,f'{w}-{k}-{p}') for p in 'sit sitwave sitwave2 blink'.split() if have(f'{w}-{k}-{p}')])
shade('girl-stand-s.shadow','girl.shadow')
for k in [f'sofa{t}{s}' for t in range(4) for s in (0,1)]+['stool00']: shade(f'girl-{k}-sit.shadow',f'girl-{k}.shadow',cap=80,gain=1,blur=2.2)
names={'sit':'stand','sitwave':'wave','sitwave2':'wave2'}
ts='// scripts/myroom-art/export.py가 만든다. 손으로 고치지 않는다.\n// 물건: [발자국 가운데(벽 장식은 그림 가운데)에서 잰 왼쪽, 위, 너비, 높이], 방 그림 1254px 기준.\n// 사람: 끝의 목록은 한 줄로 이어 붙인 자세 순서다.\n\nexport type Box = readonly [left: number, top: number, width: number, height: number];\n\nexport const sprites = {\n'
g={k:v for k,v in meta.items() if len(v)==5}; f=lambda v: '['+', '.join(f'{x:g}' for x in v[:4])+']'
for k,v in meta.items():
    if k not in g: ts+=f"  '{k}': {f(v)},\n"
ts+='} satisfies Record<string, Box>;\n\nexport const people = {\n'
for w in CAST:
    ts+=f"  {w}: {{\n"
    for k,v in g.items():
        if k.split('-')[0]==w: ts+=f"    '{k[len(w)+1:]}': {{ box: {f(v)}, poses: [{', '.join(chr(39)+names.get(c,c)+chr(39) for c in v[4])}] }},\n"
    ts+='  },\n'
ts+='} satisfies Record<string, Record<string, { box: Box; poses: readonly string[] }>>;\n\n/** 진열장 인형 여섯 자리(위 칸 셋, 아래 칸 셋). 진열장이 0도와 90도일 때. */\nexport const dollSpots: Record<0 | 1, readonly Box[]> = {\n'
for t,v in spots.items(): ts+=f"  {t}: [{', '.join('['+', '.join(f'{x:.1f}' for x in b)+']' for b in v)}],\n"
ts+='};\n'
open(os.environ.get('TS',REPO+'/src/myroom/sprites.ts'),'w').write(ts)
b=sum(v for k,v in sizes.items() if '@2x' not in k); print(len(sizes),'files 1x',b//1024,'KB  2x',sum(v for k,v in sizes.items() if '@2x' in k)//1024,'KB');
for k,v in sorted(sizes.items(),key=lambda t:-t[1])[:14]: print(k,v//1024)

"""렌더 원본(raw) → public/myroom/*.webp 와 src/myroom/sprites.ts. python export.py
raw/에 원본이 있는 그림만 새로 만들고, 없는 그림은 저장소의 파일과 sprites.ts의 줄을 그대로 둔다. 무엇을 그릴지는 jobs.py의 표가 정한다.
모두 임시 폴더에 만들어 빠진 그림과 파일을 확인한 뒤에만 옮긴다. 표에 있는데 원본도 이전 그림도 없으면 이름을 알려 주고 1로 끝나며, 저장소의 그림과 sprites.ts는 그대로다.
OUT=(그림 폴더)·TS=(sprites.ts)로 다른 곳에 써 볼 수 있다. 폴더 끝의 /는 있어도 없어도 된다."""
import sys, os, re, json, math, shutil, tempfile
from PIL import Image, ImageFilter
import numpy as np
from jobs import *
HERE=os.path.dirname(os.path.abspath(__file__)); RAW=os.path.join(os.environ.get('RAW') or HERE+'/raw',''); REPO=os.path.abspath(HERE+'/../..'); OUT=os.environ.get('OUT') or REPO+'/public/myroom'; TS=os.environ.get('TS') or REPO+'/src/myroom/sprites.ts'
WORK=tempfile.mkdtemp(prefix='myroom-export-')
Q=dict(quality=84,method=6,alpha_quality=90); meta={}; sizes={}
box=lambda v: '['+', '.join(f'{x:g}' for x in v)+']'
MID=dict(ivy=-51)                   # 벽 장식의 자리는 그림 가운데다. 화분에서 아래로만 늘어지는 담쟁이는 그만큼 올려 맞춘다(그림자도 함께)
def load(n): im,j=Image.open(RAW+n+'.png').convert('RGBA'),json.load(open(RAW+n+'.json')); j['at'][1]+=MID.get(n.split('-')[0],0); return im,j
def save(im,f): p=os.path.join(WORK,f); im.save(p,'WEBP',**Q); sizes[f]=os.path.getsize(p)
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
    meta[name or src]=box([round(j['at'][0]+x0/s,1),round(j['at'][1]+y0/s,1),(x1-x0)/s,(y1-y0)/s])
def chip(src,fill):                 # 고르는 칸의 견본: 64px 네모 안에 맞춘다
    im,_=load(src); im=im.crop(tight([im],0)); k=192*fill/max(im.size); im=bleed(im); w,h=round(im.width*k),round(im.height*k)
    im=im.convert('RGBa').resize((w,h),Image.LANCZOS).convert('RGBA'); o=Image.new('RGBA',(192,192)); o.paste(im,((192-w)//2,(192-h)//2)); both(o,src); meta[src]=box([0,0,64,64])
def front(src):                     # 앉은 사람에 얹는 의자 조각. 앞으로 나온 데가 없으면 너비가 0이고 파일이 없다
    im,j=load(src); at='['+', '.join(f'{x:g}' for x in j['hip'])+']'
    if np.asarray(im)[...,3].max()>24: body(src)
    else: meta[src]=box([0,0,0,0])
    meta[src]=f'{{ box: {meta[src]}, hip: {at} }}'
def shade(src,name,cap=118,gain=1.12,disc=None,rug=False,blur=1.2):
    im,j=load(src); s=j['scale']; a=np.asarray(im)[...,3].astype(float); h,w=a.shape
    if rug: a=np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(3))).astype(float)
    a=np.clip(a-11,0,None)*255/244; a=cap*(1-np.exp(-a/cap))*gain
    e=max(4,min(h,w)*.07); y=np.minimum(np.arange(h),np.arange(h)[::-1])[:,None]; x=np.minimum(np.arange(w),np.arange(w)[::-1])[None]; a*=np.clip(y/e,0,1)*np.clip(x/e,0,1)
    if disc:                        # 탁자 위 그림자는 물건 둘레에서만 부드럽게 끝난다
        X=(np.arange(w)+.5)/s+j['at'][0]; Y=(np.arange(h)+.5)/s+j['at'][1]; u=(Y[:,None]/42.5+X[None]/73.5)/2; v=(Y[:,None]/42.5-X[None]/73.5)/2; r=np.hypot(u,v); a*=np.clip((disc-r)/(disc*.45),0,1)
    o=np.zeros((h,w,4),'uint8'); o[...,:3]=(99,62,37); o[...,3]=a.clip(0,255); im=Image.fromarray(o,'RGBA').filter(ImageFilter.GaussianBlur(blur))
    b=np.asarray(im)[...,3]; ys,xs=np.where(b>3); x0,y0,x1,y1=xs.min(),ys.min(),xs.max()+1,ys.max()+1; save(im.crop((x0,y0,x1,y1)),name+'.webp')
    meta[name]=box([round(j['at'][0]+x0/s,1),round(j['at'][1]+y0/s,1),(x1-x0)/s,(y1-y0)/s])
NAMED={'sit':'stand','sitwave':'wave','sitwave2':'wave2'}
def sheet(name,cells):              # 같은 방향의 자세를 한 줄로: 자세가 바뀌어도 새 파일을 기다리지 않는다
    L=[load(s) for _,s in cells]; X0=min(j['at'][0] for _,j in L); Y0=min(j['at'][1] for _,j in L); X1=max(j['at'][0]+j['size'][0] for _,j in L); Y1=max(j['at'][1]+j['size'][1] for _,j in L)
    W,H=math.ceil(X1-X0)*2,math.ceil(Y1-Y0)*2; fr=[]
    for im,j in L: c=Image.new('RGBA',(W,H)); c.paste(im,(round((j['at'][0]-X0)*2),round((j['at'][1]-Y0)*2))); fr.append(c)
    x0,y0,x1,y1=tight(fr); w,h=x1-x0,y1-y0; o=Image.new('RGBA',(w*len(fr),h))
    for i,c in enumerate(fr): o.paste(c.crop((x0,y0,x1,y1)),(w*i,0))
    both(o,name); meta[name]=f"{{ box: {box([round(X0+x0/2,1),round(Y0+y0/2,1),w/2,h/2])}, poses: [{', '.join(repr(NAMED.get(c,c)) for c,_ in cells)}] }}"
# 방 바탕: 바닥과 벽지를 크기마다 따로. 이음매의 짙은 선만 바탕에 어울리는 색으로 바꾼다
SEAM=dict(wood=(205,166,124,165),check=(226,176,160,165),mint=(150,200,180,165),choco=(140,98,70,95),cloud=(178,160,224,165),lawn=(120,150,90,95),
    cream=(205,166,124,165),milk=(226,176,160,165),stripe=(150,200,180,165),sky=(150,186,212,165),star=(178,160,224,165),butter=(222,186,112,165),
    herring=(150,100,72,95),terrazzo=(214,190,170,165),oak=(112,78,60,75),ink=(120,122,178,90),glazed=(160,185,170,150),birch=(222,196,160,165),
    cherry=(222,160,146,158),tile=(214,180,160,165),moonarch=(100,104,158,88),starpanel=(150,148,190,145),glass=(150,170,155,150),sage=(140,170,132,150))
def warm(im,kind):
    r,g,b,lo=SEAM[kind]; a=np.asarray(im).astype(float).copy(); L=a[...,:3]@[.299,.587,.114]; t=np.clip((lo-L)/70,0,1)*(a[...,3]>0); a[...,:3]=a[...,:3]*(1-t[...,None])+np.array([r,g,b])*t[...,None]; return Image.fromarray(a.clip(0,255).astype('uint8'),'RGBA')
def layer(src,kind):
    im,j=load(src); s=j['scale']; x0,y0,x1,y1=tight([im]); im=bleed(warm(im,kind).crop((x0,y0,x1,y1))); save(im,src+'@2x.webp'); w,h=round((x1-x0)/s),round((y1-y0)/s)
    a=np.asarray(im).astype(float); al=a[...,3:]/255; p=[Image.fromarray(c.astype('float32')).resize((w,h),Image.LANCZOS) for c in np.moveaxis(np.dstack([a[...,:3]*al,al*255]),-1,0)]; p=np.dstack([np.asarray(c) for c in p]); q=p[...,3:].clip(0,255)/255
    save(Image.fromarray(np.dstack([np.where(q>.003,p[...,:3]/np.maximum(q,.003),255),p[...,3:]]).clip(0,255).round().astype('uint8'),'RGBA'),src+'.webp')
    meta[src]=box([round(j['at'][0]+x0/s,1),round(j['at'][1]+y0/s,1),w,h])
# ---------- 이전 것: 저장소의 sprites.ts를 읽어 둔다 ----------
NOW=open(REPO+'/src/myroom/sprites.ts').read(); block=lambda n: (re.search(rf'^export const {n}\b[^\n]*\{{\n(.*?)^\}}',NOW,re.M|re.S) or [0,''])[1]
rows=lambda t,pad: dict(re.findall(rf"^ {{{pad}}}'?([\w.-]+)'?: ([\[{{].*[\]}}]),$",t,re.M)); groups=lambda t: {w: rows(b,4) for w,b in re.findall(r"^  '?([\w-]+)'?: \{\n(.*?)^  \},$",t,re.M|re.S)}
old={'sprites':rows(block('sprites'),2),'seatFronts':rows(block('seatFronts'),2)}; past={k:groups(block(k)) for k in ('people','heads','wears')}; dolls=dict(re.findall(r'^  (\d): (\[.*\]),$',block('dollSpots'),re.M)); spot=(re.search(r'^export const domeSpot: Box = (\[.*\]);$',NOW,re.M) or [0,''])[1]
have=lambda n: os.path.exists(RAW+n+'.png') and os.path.exists(RAW+n+'.json')
kept=[]; lost=[]; part_=[]
def make(name,srcs,f,before):       # 원본이 다 있으면 새로 만들고, 아니면 이전 그림을 그대로 둔다. 돌려주는 것은 sprites.ts의 한 줄
    got=[have(n) for n in srcs]
    if all(got): f(); return meta[name]
    if any(got): part_.append(name)
    flat=before and before.startswith('{ box: [0, 0, 0, 0]'); files=[name+'.webp']+[name+'@2x.webp']*('.shadow' not in name)
    if before and (flat or all(os.path.exists(f'{REPO}/public/myroom/{x}') for x in files)): kept.append(name); return before
    lost.append(name)
def keep(before,todo):              # 이전 순서를 지키고 새것은 뒤에 붙인다
    new={n:make(n,srcs,f,before.get(n)) for n,srcs,f in todo}; gone=[n for n in before if n not in new]
    if gone: print('표에 없어서 뺀 것:',*gone)
    return {n:new[n] for n in [*(n for n in before if n in new),*(n for n in new if n not in before)] if new[n]}
# ---------- 물건·바탕·그림자 ----------
T=[]; add=lambda n,f,*a,**k: T.append((n,[n],lambda: f(*a,**k)))
for S in SETS:
    for n,ts in {**S['furniture'],**S['props'],**dict.fromkeys(S['wall'],2)}.items():
        for t in range(ts): add(f'{n}-{t}',body,f'{n}-{t}')
    if S is OLD:
        for t in (0,1): add(f'shelf-empty-{t}',body,f'shelf-empty-{t}')
    for n,ts in S['furniture'].items():
        for t in range(ts):
            k=f'{n}-{t}.shadow'
            if n not in SAME: add(k,shade,k,k,**(dict(cap=60,rug=True) if n in RUGS else {}))
    for n in S['wall']:
        for t in (0,1)*(n not in SAME): add(f'{n}-{t}.shadow',shade,f'{n}-{t}.shadow',f'{n}-{t}.shadow')
    for n,t,_,_,w in (FW if S is OLD else FW2): add(f'{n}-{t}.{w}.shadow',shade,f'{n}-{t}.{w}.shadow',f'{n}-{t}.{w}.shadow')
    for n,ts in S['props'].items():
        for t in range(ts): add(f'{n}-{t}.shadow',shade,f'{n}-{t}.shadow',f'{n}-{t}.shadow',cap=92,disc=.62 if n=='computer' else .44)
    for n in SIZES:
        for p in ('floor','walls'):
            for k in S[p]: add(f'{p}-{k}-{n}',layer,f'{p}-{k}-{n}',k)
for k,n in PARTS: add(f'part-{k}-{n}',chip,f'part-{k}-{n}',dict(hair=.915,wear=.875,acc=.76)[k])
for n in DOME: add(n,body,n)
add('dome-0.shadow',shade,'dome-0.shadow','dome-0.shadow')
T.append(('girl.shadow',['girl-stand-s.shadow'],lambda: shade('girl-stand-s.shadow','girl.shadow')))
for n,t,s_ in HOLD+SEATS: k=f'girl-{n}{t}{s_}'; T.append((k+'.shadow',[k+'-sit.shadow'],lambda k=k: shade(k+'-sit.shadow',k+'.shadow',cap=80,gain=1,blur=2.2)))
out={'sprites':keep(old['sprites'],T)}
# ---------- 사람: 완성형, 머리 층(머리 모양-액세서리), 몸 층(옷) ----------
def folk(names,before,strip=''):
    r={}
    for w in names:
        key=w[len(strip):]; todo=[(f'{w}-{k}',[f'{w}-{c[1]}' for c in cs],lambda w=w,k=k,cs=cs: sheet(f'{w}-{k}',[(c[0],f'{w}-{c[1]}') for c in cs])) for k,cs in cells(w).items()]
        r[key]={k[len(w)+1:]:v for k,v in keep({f'{w}-{k}':v for k,v in before.get(key,{}).items()},todo).items()}
    return {k:v for k,v in r.items() if v}
out['people']=folk(CAST,past['people']); out['heads']=folk(HEADS,past['heads'],'head-'); out['wears']=folk(BODIES,past['wears'],'wear-')
fronts=[f'{n}-{t}.over{s_}' for n,t,s_ in HOLD+PUD+SEATS]+[f'{n}-{t}.over{s_}-{w}' for w in LONG for n,t,s_ in SEATS]
out['seatFronts']=keep(old['seatFronts'],[(k,[k],lambda k=k: front(k)) for k in fronts])
for t in '01':                      # 진열장 인형 여섯 자리의 네모
    if os.path.exists(RAW+f'shelf-spots-{t}.json'): dolls[t]='['+', '.join('['+', '.join(f'{x:.1f}' for x in b)+']' for b in json.load(open(RAW+f'shelf-spots-{t}.json')))+']'
if os.path.exists(RAW+'dome-spot.json'): spot=box([round(x,1) for x in json.load(open(RAW+'dome-spot.json'))])
# ---------- sprites.ts ----------
q=lambda k: k if re.fullmatch(r'\w+',k) else f"'{k}'"
def table(name,g,kind,note): return '' if not g else f'\n/** {note} */\nexport const {name} = {{\n'+''.join(f"  {q(w)}: {{\n"+''.join(f"    '{k}': {v},\n" for k,v in r.items())+'  },\n' for w,r in g.items())+f'}} satisfies Record<string, Record<string, {kind}>>;\n'
SHEET='{ box: Box; poses: readonly string[] }'
ts='// scripts/myroom-art/export.py가 만든다. 손으로 고치지 않는다.\n// 물건: [발자국 가운데(벽 장식은 그림 가운데)에서 잰 왼쪽, 위, 너비, 높이], 방 그림 1254px 기준.\n// 사람: 끝의 목록은 한 줄로 이어 붙인 자세 순서다.\n\nexport type Box = readonly [left: number, top: number, width: number, height: number];\n\nexport const sprites = {\n'
ts+=''.join(f"  '{k}': {v},\n" for k,v in out['sprites'].items())+'} satisfies Record<string, Box>;\n'
ts+=table('people',out['people'],SHEET,'').replace('/**  */\n','')
ts+=table('heads',out['heads'],SHEET,'머리 층(머리 모양-액세서리). 몸 층 위에 같은 자세로 얹는다. sit0~sit3은 의자가 0~270도일 때, sits는 정면. 완성형 8종은 새 의자에 앉을 때만 쓴다.')
ts+=table('wears',out['wears'],SHEET,'몸 층(옷). 눈을 감는 자세는 없으므로 그때도 stand를 쓴다.')
if out['seatFronts']: ts+='\n/** 의자-방향.over자리: 몸과 머리 사이에 얹는 의자 조각과, 의자 가운데에서 잰 앉는 점. 너비가 0이면 얹을 것이 없다. -cat은 긴 머리 위에 한 번 더 얹는다. */\nexport const seatFronts = {\n'+''.join(f"  '{k}': {v},\n" for k,v in out['seatFronts'].items())+'} satisfies Record<string, { box: Box; hip: readonly [x: number, y: number] }>;\n'
ts+='\n/** 진열장 인형 여섯 자리(위 칸 셋, 아래 칸 셋). 진열장이 0도와 90도일 때. */\nexport const dollSpots: Record<0 | 1, readonly Box[]> = {\n'+''.join(f'  {t}: {v},\n' for t,v in dolls.items())+'};\n'
if spot: ts+=f'/** 유리 진열대 안에서 인형이 들어가는 네모. 인형은 아래쪽 가운데에 선다. */\nexport const domeSpot: Box = {spot};\n'
print(len(sizes),'files 1x',sum(v for k,v in sizes.items() if '@2x' not in k)//1024,'KB  2x',sum(v for k,v in sizes.items() if '@2x' in k)//1024,'KB')
for k,v in sorted(sizes.items(),key=lambda t:-t[1])[:14]: print(k,v//1024)
print('새로 만든 그림',len(meta),' 그대로 둔 그림',len(kept),' 없는 그림',len(lost))
if part_: print('원본이 일부만 있어 새로 만들지 않은 것:',*part_)
# ---------- 다 갖추었을 때만 옮긴다 ----------
def check():
    if lost: yield '원본도 이전 그림도 없는 것: '+' '.join(lost)
    bad=[f for f in sizes if not sizes[f]]; 
    if bad: yield '비어 있는 파일: '+' '.join(bad)
    names=[*out['sprites'],*(k for k,v in out['seatFronts'].items() if '[0, 0, 0, 0]' not in v),*(f'{pre}{w}-{k}' for g,pre in (('people',''),('heads','head-'),('wears','wear-')) for w,r in out[g].items() for k in r)]
    gone=[f for n in names for f in [n+'.webp']+[n+'@2x.webp']*('.shadow' not in n) if f not in sizes and not os.path.exists(f'{REPO}/public/myroom/{f}')]
    if gone: yield '표에는 있는데 파일이 없는 것: '+' '.join(gone)
    if ts.count('{')!=ts.count('}') or ts.count('[')!=ts.count(']') or 'nan' in ts or 'None' in ts: yield 'sprites.ts의 형식이 맞지 않는다'
wrong=list(check())
if wrong: print(*wrong,sep='\n'); print('아무것도 바꾸지 않았다.'); shutil.rmtree(WORK); sys.exit(1)
os.makedirs(OUT,exist_ok=True)
for f in sizes: shutil.copyfile(os.path.join(WORK,f),os.path.join(OUT,f))
with open(TS+'.new','w') as f: f.write(ts)
os.replace(TS+'.new',TS); shutil.rmtree(WORK)

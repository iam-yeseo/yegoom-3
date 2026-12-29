"""그림 목록과 render.sh가 부를 작업 목록. 한 줄이 한 실행이다. 같은 사람을 한 실행에 모으면 깎은 모양을 다시 쓴다.
물건·바탕·부품을 늘릴 때는 여기 표에만 적는다. export.py가 같은 표를 읽는다. python jobs.py [new]   new는 #123에서 늘어난 것만"""
import re, os, sys
HERE=os.path.dirname(os.path.abspath(__file__))
two=lambda s: {k:int(n) for k,n in (x.split(':') for x in s.split())}
# ---------- 표: 이름과 그려 두는 방향의 수 ----------
OLD=dict(
    furniture=two('sofa:4 shelf:4 desk:4 table:2 plant:2 rug:2 stool:1 pudding:4 bed:4 nap:4 closet:4 fridge:4 books2:4 cloudpot:2 butter:2 macaron:1 lamp:1 marsh:1 daisy:1'),
    props=two('trophy:4 computer:4 books:4 pencils:1 cake:2 mug:2 jam:1 fishbowl:1 radio:4'),
    wall='window drawing frame stocks door clock mirror garland'.split(),
    floor='wood check mint choco cloud lawn'.split(), walls='cream milk stripe sky star butter'.split())
NEW=dict(
    furniture=two('cherrychair:4 cafetable:1 showcase:4 tulip:4 navysofa:4 writingdesk:4 moonlamp:2 moonrug:4 rattanbench:4 plantstand:4 lemontree:4 leafrug:4'),
    props=two('cherrytart:4 inkbottle:4 mister:4'),
    wall='menuboard starmap ivy'.split(),
    floor='herring terrazzo oak ink glazed birch'.split(), walls='cherry tile moonarch starpanel glass sage'.split())
SETS=(OLD,NEW)
DOME=('dome-0','dome-base-0','dome-glass-0')                 # 전설 유리 진열대(dome.py). 받침과 유리 사이에 앱이 인형을 놓는다
RUGS=('rug','butter','daisy','moonrug','leafrug')
SAME={'pudding':'sofa','frame':'drawing'}                    # 그림자를 빌려 쓰는 것
SIZES=range(8,13)
# 벽에 붙였을 때의 그림자: 자리는 src/myroom/art.ts의 againstWall과 같다. 물건, 방향, u, v, 꼬리표
side=lambda gaps: [r for n,g in gaps.items() for r in ((n,0,g,4.4,'wall'),(n,1,4.4,g,'wall'))]      # 0도는 왼쪽 벽, 90도는 오른쪽 벽에 등을 댄다
FW=[('sofa',0,.756,5.409,'wall'),('sofa',1,4.5,.756,'wall'),('shelf',0,.514,2.051,'corner'),('shelf',0,.514,4.6,'wall'),('shelf',1,4.6,.514,'wall'),('desk',0,4.17,.701,'wall'),('desk',3,.701,4.4,'wall')]
FW+=side(dict(bed=1.6,closet=.55,fridge=.57,books2=.48))+[('nap',t,*((.63,4.2) if t%2 else (4.2,.63)),'wall') for t in range(4)]
FW2=side(dict(cherrychair=.53,showcase=.56,navysofa=.71,rattanbench=.65,plantstand=.61))+[('writingdesk',0,4.4,.63,'wall'),('writingdesk',3,.63,4.4,'wall')]
# ---------- 사람 ----------
CAST=re.findall(r"^ '(\w+)': dict", open(HERE+'/people.py').read(), re.M)                 # 완성형 8종
_p=open(HERE+'/parts.py').read(); HAIR,WEAR,ACC=[re.findall(rf'^def {k}_(\w+)\(',_p,re.M) for k in ('hair','wear','acc')]
# 갈아입는 부품은 머리 층과 몸 층의 두 장이다. 64조합을 따로 그리지 않고 앱이 몸 위에 머리를 얹는다.
# 그림 이름은 조합 문자열이 아니라 부품마다의 ID로 짓고, 방에는 {hair, wear, acc}로 저장한다(shared/myroom.ts의 이름 규칙: 소문자와 숫자).
# 완성형 8종도 새 의자에 앉은 모습만은 두 층이다(head-mint, wear-mint). 층의 이름 → 작업에 적는 이름
HEADS={f'head-{h}-{a}':f'head+{h}+{a}' for h in HAIR for a in ACC}|{f'head-{w}':f'head+{w}' for w in CAST}; BODIES={f'wear-{w}':f'wear+{w}' for w in [*WEAR,*CAST]}
PARTS=[(k,n) for k,ns in (('hair',HAIR),('wear',WEAR),('acc',ACC)) for n in ns if n!='none']      # 고르는 칸의 견본
LONG=('cat',)                                                # 긴 머리가 등받이 뒤로 넘어가 머리 위에도 의자 조각이 필요한 캐릭터
_bad=[n for n in [*HAIR,*WEAR,*ACC,*CAST,*(k for S in SETS for v in S.values() for k in v)] if not re.fullmatch('[a-z][a-z0-9]{0,23}',n)]; assert not _bad,f'방에 저장할 수 없는 이름: {_bad}'
DIRS='s se sw n nw ne w e'.split(); GREET='sit sitwave sitwave2'.split()
SOFA=[(t,s) for t in range(4) for s in (0,1)]; HOLD=[('sofa',t,s) for t,s in SOFA]+[('stool',0,0)]            # 완성형 8종만: 의자에 가려진 채로 그린 자리
PUD=[('pudding',t,s) for t,s in SOFA]                          # 앉은 그림은 딸기우유 소파의 것을 쓰고, 갈아입는 캐릭터 앞에 얹는 조각만 제 색으로
SEATS=[(n,t,s) for n in ('navysofa','rattanbench') for t,s in SOFA]+[('cherrychair',t,0) for t in range(4)]   # 새 의자
WALK=[(p,d) for d in DIRS for p in 'stand walk1 walk2 pass pass2'.split()]+[('wave','s'),('wave2','s')]+[('rise',d) for d in 's se sw nw ne'.split()]
WINK='s se sw w e'.split()                                   # 눈이 보이는 쪽
def cells(who):
    """시트 이름 → [(자세, 원본 이름의 뒷부분, 작업)]. who: 완성형(mint), 머리 층(head-…), 몸 층(wear-…: 눈이 없어 blink도 없다)"""
    kind,_,name=who.partition('-'); layer=kind in('head','wear'); o={}; eyes=kind!='wear'
    if name not in CAST or not layer:                        # 서고 걷는 모습
        o={d:[(p,f'{p}-{d}',f'g:{p}:{d}') for p in 'stand walk1 pass walk2 pass2 wave wave2 rise'.split() if (p,d) in WALK] for d in DIRS}
        for d in WINK*eyes: o[d].insert(5,('blink',f'blink-{d}',f'g:stand:{d}:b'))
    seats=[(f'sit{t}',f'sit:{t}:',t in (0,1,'s')) for t in [0,1,2,3]+['s']*(name not in CAST)] if layer else [(f'{n}{t}{s}',f's:{n}:{t}:{s}:',t<2) for n,t,s in HOLD]
    for k,j,front in seats: o[k]=[(p,f'{k}-{p}',j+p) for p in GREET]+[('blink',f'{k}-blink',j+'sit:b')]*(front and eyes)
    return o
def people(who):                                             # 눈 감은 그림은 뜬 그림의 자리를 그대로 쓰므로 뒤에 온다
    L=[c[2] for v in cells(who).values() for c in v]; return [j for j in L if j[-2:]!=':b']+[j for j in L if j[-2:]==':b']
# ---------- 작업 ----------
def things(S,fw):
    J=[f'f:{n}:{t}' for n,k in S['furniture'].items() for t in range(k)]+[f'fw:{n}:{t}:{u:g}:{v:g}:{w}' for n,t,u,v,w in fw]
    J+=[f'p:{n}:{t}' for n,k in S['props'].items() for t in range(k)]+[f'w:{n}:{t}' for n in S['wall'] for t in (0,1)]
    return J+[f'shell:{p}:{k}:{n}' for n in SIZES for p in ('floor','walls') for k in S[p]]
def jobs(new=False):
    """새것: 물건과 바탕, 새 의자에 앉을 때 쓰는 그림, 갈아입는 부품. 옛것까지: 완성형 8종의 나머지와 빈 진열장."""
    line=lambda w,who: ' '.join(f'{w}/{g}' for g in people(who)); L=[] if new else [line(w,w) for w in CAST]
    L+=[line(w,who) for who,w in {**HEADS,**BODIES}.items()]; over=[f'over:{n}:{t}:{s}' for n,t,s in HOLD+PUD+SEATS]
    L+=[' '.join(over[i::3]) for i in range(3)]+[' '.join(f'over:{n}:{t}:{s}:{w}' for n,t,s in SEATS) for w in LONG]+[' '.join(f's:{n}:{t}:{s}:sit' for n,t,s in SEATS)]
    L+=[' '.join(f'part:{k}:{n}' for k,n in PARTS)]
    L+=['dome']
    if not new: L+=things(OLD,FW)+[f'f:shelf_empty:{t} d:{t}' for t in (0,1)]      # 빈 진열장은 앞이 보이는 두 방향만. d는 인형 자리를 읽는다
    return L+things(NEW,FW2)
if __name__=='__main__': print('\n'.join(jobs('new' in sys.argv[1:])))

"""벽지와 바닥의 무늬가 8~12칸 어디서도 방 밖으로 나가지 않고 양 끝 여백이 같은지 잰다. 그리지는 않는다.
python check_shell.py [이름...]   이름이 없으면 themes.py의 벽지·바닥 전부"""
import sys; NAMES=sys.argv[1:]; sys.argv=[sys.argv[0]]
from final import *
import themes, room as rm, collections
EDGE=.10                        # 벽과 바닥의 바깥 끝(room.shell의 두께 .20의 절반)
def spans(root):
    bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get()
    for o in tree(root):
        e=o.evaluated_get(dg); w=[e.matrix_world@Vector(c) for c in e.bound_box]; yield o.name.split('.')[0],[(min(p[i] for p in w),max(p[i] for p in w)) for i in range(3)]
bad=0
for part,kinds in (('walls',rm.PAPERS),('floor',rm.FLOORS)):
    for kind in kinds:
        if NAMES and kind not in NAMES: continue
        for n in range(8,13):
            start(); rows=list(spans(rm.shell(n,**{'floor' if part=='floor' else 'paper':kind},part=part))); out=[]; run=collections.defaultdict(list)
            lim=n+(.20 if part=='floor' else EDGE)+.005
            for name,b in rows:
                for ax in (0,1):
                    if b[ax][1]>lim: out.append((name,round(b[ax][1],3)))
                if part=='walls' and name!='shell':       # 오른쪽 벽은 x, 왼쪽 벽은 y를 따라간다
                    ax=0 if b[1][1]<.4 else 1; run[name,ax].append(b[ax])
            # 처음 무늬와 구석 사이, 마지막 무늬와 끝 사이의 여백
            gaps={k:(min(v)[0],n-max(x[1] for x in v)) for k,v in run.items()}
            far={k[0]:round(max(x[1] for x in v),2) for k,v in run.items()}
            lop=[(k[0],round(a,2),round(z,2)) for k,(a,z) in gaps.items() if k[0] in ('pma','pmz','pwv','pch') and abs(a-z)>.12]
            bad+=bool(out or lop); print('BAD' if out or lop else 'ok ',part,kind,n,'끝',far if part=='walls' else round(max(max(b[0][1],b[1][1]) for _,b in rows),2),sorted(set(out))[:4],lop,flush=True)
print('나쁜 것',bad); sys.exit(bad>0)

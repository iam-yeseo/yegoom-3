"""render.sh가 부를 작업 목록. 한 줄이 한 실행이다. 같은 사람을 한 실행에 모으면 깎은 모양을 다시 쓴다."""
import re, os
J=[]
for t in range(4): J+=[f'f:{n}:{t}' for n in 'sofa shelf shelf_empty desk pudding bed nap closet fridge books2'.split()]
for n in 'table plant rug cloudpot butter'.split(): J+=[f'f:{n}:0',f'f:{n}:1']
J+=[f'f:{n}:0' for n in 'stool macaron lamp marsh daisy'.split()]
# 벽에 붙였을 때의 그림자: 자리는 src/myroom/art.ts의 againstWall과 같다
J+=['fw:sofa:0:.756:5.409:wall','fw:sofa:1:4.5:.756:wall','fw:shelf:0:.514:2.051:corner','fw:shelf:0:.514:4.6:wall','fw:shelf:1:4.6:.514:wall','fw:desk:0:4.17:.701:wall','fw:desk:3:.701:4.4:wall']
for n,gap in dict(bed=1.6,closet=.55,fridge=.57,books2=.48).items(): J+=[f'fw:{n}:0:{gap}:4.4:wall',f'fw:{n}:1:4.4:{gap}:wall']
J+=['fw:nap:0:4.2:.63:wall','fw:nap:2:4.2:.63:wall','fw:nap:1:.63:4.2:wall','fw:nap:3:.63:4.2:wall']
for n,k in dict(trophy=4,computer=4,books=4,pencils=1,cake=2,mug=2,jam=1,fishbowl=1,radio=4).items(): J+=[f'p:{n}:{t}' for t in range(k)]
for n in 'window drawing frame stocks door clock mirror garland'.split(): J+=[f'w:{n}:0',f'w:{n}:1']
J+=['f:shelf_empty:0 d:0','f:shelf_empty:1 d:1']          # d는 빈 진열장의 자리를 읽는다
J+=[f'shell:{part}:{k}:{n}' for n in range(8,13) for part,ks in (('floor','wood check mint choco cloud lawn'),('walls','cream milk stripe sky star butter')) for k in ks.split()]
G=[f'g:{p}:{d}' for d in 's se sw n nw ne w e'.split() for p in 'stand walk1 walk2 pass pass2'.split()]
G+=['g:wave:s','g:wave2:s']+[f'g:rise:{d}' for d in 's se sw nw ne'.split()]
G+=[f's:sofa:{t}:{sl}:{p}' for t in range(4) for sl in (0,1) for p in 'sit sitwave sitwave2'.split()]
G+=[f's:stool:0:0:{p}' for p in 'sit sitwave sitwave2'.split()]
# 눈 감은 그림은 뜬 그림의 자리를 그대로 쓰므로 뒤에 온다
G+=[f'g:stand:{d}:b' for d in 's se sw w e'.split()]+[f's:sofa:{t}:{sl}:sit:b' for t in (0,1) for sl in (0,1)]+['s:stool:0:0:sit:b']
CAST=re.findall(r"^ '(\w+)': dict", open(os.path.dirname(os.path.abspath(__file__))+'/people.py').read(), re.M)
if __name__=='__main__':
    print('\n'.join(' '.join(f'{w}/{g}' for g in G) for w in CAST)); print('\n'.join(J))

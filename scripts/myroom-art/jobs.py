J=[]
for t in range(4): J+=[f'f:sofa:{t}',f'f:shelf:{t}',f'f:shelf_empty:{t}',f'f:desk:{t}']
for n in 'table plant rug'.split(): J+=[f'f:{n}:0',f'f:{n}:1']
J+=['f:stool:0','fw:sofa:0:.756:5.409:wall','fw:sofa:1:4.5:.756:wall','fw:shelf:0:.514:2.051:corner','fw:shelf:0:.514:4.6:wall','fw:shelf:1:4.6:.514:wall','fw:desk:0:4.17:.701:wall','fw:desk:3:.701:4.4:wall']
for n in 'window drawing frame stocks door'.split(): J+=[f'w:{n}:0',f'w:{n}:1']
J+=['shell:floor','shell:walls']
G=[]
for d in 's se sw n nw ne w e'.split(): G+=[f'g:{p}:{d}' for p in 'stand walk1 walk2 pass pass2'.split() if (p,d)!=('stand','s')]
G+=['g:wave:s','g:wave2:s']+[f'g:rise:{d}' for d in 's se sw nw ne'.split()]
for t in range(4):
    for sl in (0,1): G+=[f's:sofa:{t}:{sl}:{p}' for p in 'sit sitwave sitwave2'.split() if (t,sl,p)!=(1,0,'sit')]
G+=[f's:stool:0:0:{p}' for p in 'sit sitwave sitwave2'.split()]
B=[f'g:stand:{d}:b' for d in 's se sw w e'.split()]+[f's:sofa:{t}:{sl}:sit:b' for t in (0,1) for sl in (0,1)]+['s:stool:0:0:sit:b']
print('\n'.join(J+G+B))

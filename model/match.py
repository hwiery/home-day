"""Match promise test. A sponsor puts up a budget that pays for K homecomings in 90 days.
How many pets can we promise a match to, longest expected wait first, and still keep the promise 95% of the time?"""
import sys,json;sys.path.insert(0,'model')
from core import *
x,y,g=load();n=len(y);p=np.load('data/oof.npz')['logistic'];sd=1.1;h=recentre(p,sd);codes,_=pd.factorize(g);R=[np.where(codes==c)[0] for c in range(codes.max()+1)]
rng=np.random.default_rng(9);q90=p[:,:4].sum(1);U=rng.normal
def pick(s,K,mode,B=400):
    """largest prefix of s with P(homecomings<=K)>=.95 under the mode's simulation"""
    if mode=='reserve':return K
    if mode=='average':return min(len(s),int(np.searchsorted(np.cumsum(q90[s]),K,side='right')))
    if mode=='indep':z=rng.random((B,len(s)))<q90[s]
    else:
        cs,inv=np.unique(codes[s],return_inverse=True);u=U(size=(B,len(cs)))[:,inv]*sd
        lo=np.log(h[s]/(1-h[s]))[None]+u[...,None];z=rng.random((B,len(s)))<1-np.prod(1-sig(lo),2)
    c=np.cumsum(z,1);ok=(c<=K).mean(0)>=.95
    return int(ok.sum()) if ok.all() else int(np.argmin(ok))
out=[]
for K,pool,cap in((20,150,None),(50,400,None),(100,800,None),(20,150,3),(50,400,5),(100,800,5)):
    rec={m:[] for m in('reserve','average','indep','rescuer')}
    for t in range(300):
        s=[];
        for c in rng.permutation(len(R)):
            r=R[c];r=r if cap is None else r[np.argsort(q90[r])][:cap]
            s.append(r)
            if sum(map(len,s))>=pool:break
        s=np.concatenate(s);s=s[np.argsort(q90[s])]
        for m in rec:
            k=pick(s,K,m);a=(y[s[:k]]<4).sum();rec[m].append((k,a,a>K,max(0,a-K)))
    for m,v in rec.items():
        v=np.array(v,float);out.append(dict(budget=K,cap=cap,rule=m,pets=round(v[:,0].mean(),1),paid=round(v[:,1].mean(),1),used=round(np.minimum(v[:,1],K).mean()/K,3),broken=round(v[:,2].mean(),3),short=round(v[:,3].mean(),2)))
print(pd.DataFrame(out).to_string());json.dump(out,open('model/match.json','w'),indent=1)

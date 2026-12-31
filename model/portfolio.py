"""Does the money forecast hold for rescuers the model never saw?  Uses out-of-fold logistic probabilities only."""
import sys,json;sys.path.insert(0,'model')
from core import *
x,y,g=load();p=np.load('data/oof.npz')['logistic'];n=len(y);codes,_=pd.factorize(g);rng=np.random.default_rng(3)
F=folds(g);fold=np.zeros(n,int)
for k,(a,b) in enumerate(F):fold[b]=k
grid=np.arange(.4,1.61,.1);ll=np.zeros((5,len(grid)))
for k in range(5):
    m=fold==k
    for j,sd in enumerate(grid):ll[k,j]=group_loglik(p[m],y[m],g[m],sd)
tot=ll.sum(0);sds=np.array([grid[np.argmax(tot-ll[k])] for k in range(5)])   # sd for fold k uses other folds
print('sd all',grid[tot.argmax()],'per fold',sds,'loglik gain/pet',(tot.max()-sum(group_loglik(p[fold==k],y[fold==k],g[fold==k],.01) for k in range(5)))/n)
H=np.vstack([recentre(p[fold==k],sds[k]) for k in range(5)]);idx=np.concatenate([np.where(fold==k)[0] for k in range(5)]);h=np.empty_like(H);h[idx]=H
size=np.bincount(codes)
def cover(sets,B=600):
    out=[]
    for hz_name,cut in(('home30',3),('home90',4)):
        hit={'indep':[],'rescuer':[]};wid={'indep':[],'rescuer':[]};pred=[];act=[]
        for s in sets:
            a=(y[s]<cut).sum();q=p[s][:,:cut].sum(1);act.append(a);pred.append(q.sum())
            sim=(rng.random((B,len(s)))<q).sum(1)
            cs,inv=np.unique(codes[s],return_inverse=True)
            sd=sds[fold[s]];u=rng.normal(size=(B,len(cs)))[:,inv]*sd
            lo=np.log(h[s]/(1-h[s]))[None]+u[...,None];surv=np.prod(1-sig(lo)[:,:,:cut],2)
            sm2=(rng.random((B,len(s)))<1-surv).sum(1)
            for nm,z in(('indep',sim),('rescuer',sm2)):
                l,r=np.quantile(z,[.05,.95]);hit[nm].append(l<=a<=r);wid[nm].append((r-l)/len(s))
        act,pred=np.array(act),np.array(pred)
        out.append(dict(target=hz_name,sets=len(sets),pets=int(np.mean([len(s) for s in sets])),bias=round(pred.sum()/act.sum()-1,4),mape=round(np.abs(pred-act).sum()/act.sum(),3),**{'cover90_'+k:round(np.mean(v),3) for k,v in hit.items()},**{'width_'+k:round(np.mean(v),3) for k,v in wid.items()}))
    return out
res={}
big=[np.where(codes==c)[0] for c in np.where(size>=20)[0]];res['one shelter (20+ listings)']=cover(big)
rl=[np.where(codes==c)[0] for c in range(len(size))]
def pool(m):   # a sponsor pool: whole random rescuers until m pets
    s=[];t=0
    for c in rng.permutation(len(rl)):
        s.append(rl[c]);t+=len(rl[c])
        if t>=m:break
    return np.concatenate(s)
for m in(50,200,1000):res[f'sponsor pool ~{m}']=cover([pool(m) for _ in range(300)],400)
for k,v in res.items():
    for r in v:print(k,r)
# ---- learning a shelter: reveal k random outcomes, score the rest
rows=[]
for k in(0,3,5,10,20):
    A=[];B0=[]
    for c in np.where(size>=30)[0]:
        s=rng.permutation(rl[c]);tr,te=s[:k],s[k:][:200];sd=sds[fold[s[0]]]
        w=posterior(h[tr],y[tr],sd);q=np.einsum('nmk,m->nk',shift(h[te],GX*sd),w)
        A.append(-np.log(q[np.arange(len(te)),y[te]]).mean());B0.append(-np.log(p[te][np.arange(len(te)),y[te]]).mean())
    rows.append((k,round(np.mean(B0),4),round(np.mean(A),4)));print('seen',rows[-1],'shelters',len(A))
json.dump(dict(sd=float(grid[tot.argmax()]),sds=sds.tolist(),cover=res,learn=rows),open('model/portfolio.json','w'),indent=1,default=float)

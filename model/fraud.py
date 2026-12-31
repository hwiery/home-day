"""Fake homecomings: can speed alone catch them? Real held-out rescuers vs copies with injected fakes."""
import sys,json;sys.path.insert(0,'model')
from core import *
from sklearn.metrics import roc_auc_score
x,y,g=load();p=np.load('data/oof.npz')['logistic'];sd=1.1;h=recentre(p,sd);codes,_=pd.factorize(g);size=np.bincount(codes)
def tail(q,k):   # P(count>=k) with rescuer effect; q (n,m) home-in-7-days probs per node
    m=q.shape[1];d=np.zeros((len(q)+1,m));d[0]=1
    for r in q:d[1:]=d[1:]*(1-r)+d[:-1]*r;d[0]*=1-r
    return float((d[k:].sum(0)*GW).sum())
rng=np.random.default_rng(5);R={}
for lo,hi in((5,9),(10,19),(20,500)):
    cs=np.where((size>=lo)&(size<=hi))[0];real=[];fk={.3:[],.6:[],.9:[]}
    for c in cs:
        s=np.where(codes==c)[0];s=s if len(s)<=60 else rng.choice(s,60,False)
        q=shift(h[s],GX*sd)[:,:,:2].sum(2);z=y[s]<2;real.append(tail(q,z.sum()))
        for f in fk:fk[f].append(tail(q,(z|(rng.random(len(s))<f)).sum()))
    real=np.array(real);t=np.quantile(real,.02)
    R[f'{lo}-{hi}']={'rescuers':len(cs),**{f'{int(f*100)}% faked':dict(auc=round(roc_auc_score(np.r_[np.zeros(len(cs)),np.ones(len(cs))],-np.r_[real,v]),3),caught_at_2pct_false_alarm=round(float((np.array(v)<=t).mean()),3)) for f,v in fk.items()}}
print(json.dumps(R,indent=1));json.dump(R,open('model/fraud.json','w'),indent=1)

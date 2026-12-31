"""Home Day model core. Same rescuer never sits in both train and validation."""
import numpy as np, pandas as pd, lightgbm as lgb
from sklearn.model_selection import GroupKFold
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from numpy.polynomial.hermite_e import hermegauss
P='data/raw/petfinder-adoption-prediction/'
NUM=['age','log_age','photos','fee','log_fee','qty','desc_len','has_name','has_video']
CAT=['type','gender','size','fur','vacc','deworm','steril','health','breed_kind','state_grp']
FEATS=NUM+CAT
def load(p=P):
    d=pd.read_csv(p+'train/train.csv')
    x=pd.DataFrame(index=d.index)
    x['age']=d.Age.clip(upper=120); x['log_age']=np.log1p(x.age)
    x['photos']=d.PhotoAmt.clip(upper=10); x['fee']=d.Fee.clip(upper=500); x['log_fee']=np.log1p(x.fee)
    x['qty']=d.Quantity.clip(upper=10)
    x['desc_len']=np.log1p(d.Description.fillna('').str.len())
    x['has_name']=d.Name.fillna('').str.strip().str.len().gt(1).astype(int)
    x['has_video']=d.VideoAmt.gt(0).astype(int)
    for a,b in dict(type='Type',gender='Gender',size='MaturitySize',fur='FurLength',vacc='Vaccinated',deworm='Dewormed',steril='Sterilized',health='Health').items(): x[a]=d[b]
    # 307 = mixed breed dog, 264-266 = domestic long/medium/short hair, 0 = none given
    b1=d.Breed1; x['breed_kind']=np.select([b1.eq(307)|b1.eq(0),b1.isin([264,265,266])],[0,1],2)
    x['state_grp']=d.State.map({41326:1,41401:2}).fillna(0).astype(int)
    return x[FEATS].astype(float), d.AdoptionSpeed.values, d.RescuerID.values
def lin_design(x):
    o=x[NUM].copy()
    for k in (2,6,12,36): o[f'age_gt{k}']=(x.age>k).astype(float)
    o['photo0']=(x.photos==0).astype(float); o['photo1']=(x.photos==1).astype(float)
    for c in CAT:
        for v in sorted(x[c].unique())[1:]: o[f'{c}_{int(v)}']=(x[c]==v).astype(float)
    dog=(x.type==1).astype(float)
    for c in ('log_age','photos'): o['dog_x_'+c]=dog*x[c]
    return o
LGB=dict(objective='multiclass',num_class=5,learning_rate=.03,num_leaves=15,min_child_samples=60,subsample=.8,subsample_freq=1,colsample_bytree=.7,reg_lambda=5,verbose=-1,n_jobs=8,random_state=7,deterministic=True,force_row_wise=True)
def fit_gbm(x,y,n=350): return lgb.LGBMClassifier(n_estimators=n,**LGB).fit(x,y)
def fit_lr(x,y): return make_pipeline(StandardScaler(),LogisticRegression(C=.05,max_iter=3000)).fit(x,y)
def folds(groups,k=5): return list(GroupKFold(k,shuffle=True,random_state=11).split(groups,groups=groups))
# ---- metrics
def logloss(p,y): return -np.log(np.clip(p[np.arange(len(y)),y],1e-12,1)).mean()
def rps(p,y): return ((np.cumsum(p,1)-(np.arange(5)[None]>=y[:,None]))**2)[:,:4].sum(1).mean()
# ---- rescuer effect: one number per rescuer shifting every discrete hazard on the logit scale
def haz(p):
    s=np.cumsum(p[:,::-1],1)[:,::-1]; return np.clip(p[:,:4]/s[:,:4],1e-6,1-1e-6)
sig=lambda z:1/(1+np.exp(-z))
def shift(h,u):
    """h (n,4), u (m,) -> category probabilities (n,m,5)"""
    hz=sig(np.log(h/(1-h))[:,None,:]+np.asarray(u)[None,:,None]); s=np.cumprod(1-hz,2)
    prev=np.concatenate([np.ones(s.shape[:2]+(1,)),s[:,:,:-1]],2)
    return np.concatenate([hz*prev,s[:,:,-1:]],2)
GX,GW=hermegauss(31); GW=GW/GW.sum()
def recentre(p,sd):
    """hazards h0 such that averaging the shifted probabilities over u~N(0,sd) gives p back"""
    lo=np.log(haz(p)/(1-haz(p))); tgt=np.cumprod(1-haz(p),1)
    for _ in range(25):
        q=shift(sig(lo),GX*sd); s=1-np.cumsum(np.einsum('nmk,m->nk',q,GW),1)[:,:4]
        s=np.clip(s,1e-9,1-1e-9); prev=np.c_[np.ones(len(s)),s[:,:3]]; tp=np.c_[np.ones(len(s)),tgt[:,:3]]
        hm=np.clip(1-s/prev,1e-6,1-1e-6); ht=np.clip(1-tgt/tp,1e-6,1-1e-6)
        lo+=np.log(ht/(1-ht))-np.log(hm/(1-hm))
    return sig(lo)
def group_loglik(p,y,g,sd):
    h=recentre(p,sd); l=np.log(np.clip(shift(h,GX*sd)[np.arange(len(y)),:,y],1e-12,1))
    c,_=pd.factorize(g); L=np.zeros((c.max()+1,len(GX))); np.add.at(L,c,l)
    m=L.max(1,keepdims=True); return (m[:,0]+np.log((np.exp(L-m)*GW).sum(1))).sum()
def posterior(h,y,sd):
    l=np.log(np.clip(shift(h,GX*sd)[np.arange(len(y)),:,y],1e-12,1)).sum(0) if len(y) else np.zeros(len(GX))
    w=np.exp(l-l.max())*GW; return w/w.sum()

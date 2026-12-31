import sys,json;sys.path.insert(0,'model')
from core import *
from sklearn.metrics import roc_auc_score,cohen_kappa_score
x,y,g=load();X2=lin_design(x);n=len(y)
o={k:np.zeros((n,5)) for k in ('overall','type_age','logistic','gbm')}
ab=pd.cut(x.age,[-1,1,3,6,12,36,300],labels=False)+10*x.type
for tr,te in folds(g):
    base=np.bincount(y[tr],minlength=5)/len(tr);o['overall'][te]=base
    t=pd.crosstab(ab.iloc[tr],y[tr]);t=(t+20*base).div(t.sum(1)+20,axis=0);o['type_age'][te]=t.reindex(ab.iloc[te]).values
    o['logistic'][te]=fit_lr(X2.iloc[tr],y[tr]).predict_proba(X2.iloc[te])
    o['gbm'][te]=fit_gbm(x.iloc[tr],y[tr]).predict_proba(x.iloc[te])
o['blend']=(o['logistic']+o['gbm'])/2
r={}
for k,p in o.items():
    r[k]=dict(logloss=logloss(p,y),rps=rps(p,y),auc_home30=roc_auc_score(y<=2,p[:,:3].sum(1)),auc_wait100=roc_auc_score(y==4,p[:,4]))
print(pd.DataFrame(r).T.round(4))
for k in('logistic','gbm'):
    for nm,c in(('home30',3),('home90',4)):
        q=o[k][:,:c].sum(1);b=pd.qcut(q,10,labels=False);print(k,nm,'calib',[(round(q[b==i].mean(),3),round((y[b==i]<c).mean(),3)) for i in range(10)])
p=o['gbm']
for sd in(0.01,.3,.5,.6,.7,.8,.9,1.0,1.2):print('sd',sd,round(group_loglik(p,y,g,sd)/n,5))
np.savez('data/oof.npz',**o);json.dump(r,open('model/cv.json','w'),indent=1)

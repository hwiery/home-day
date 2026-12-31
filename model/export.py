"""Fit the shipped model on all listings and write coefficients only (no listing, photo or rescuer id)."""
import sys,json;sys.path.insert(0,'model')
from core import *
x,y,g=load();X=lin_design(x);m=fit_lr(X,y);sc,lr=m[0],m[1]
pf=json.load(open('model/portfolio.json'))
coef=lr.coef_/sc.scale_;icpt=lr.intercept_-(lr.coef_*sc.mean_/sc.scale_).sum(1)
J=dict(source='PetFinder.my Adoption Prediction (Kaggle), 14,993 listings, 5,595 rescuers',features=list(X.columns),coef=np.round(coef,6).tolist(),intercept=np.round(icpt,6).tolist(),mean=np.round(X.mean().values,4).tolist(),rescuer_sd=1.1,nodes=np.round(GX,8).tolist(),weights=np.round(GW,12).tolist())
import os;os.makedirs('site',exist_ok=True)
open('site/model.json','w').write(json.dumps(J,separators=(',',':')))
P=m.predict_proba(X);h=recentre(P[:40],1.1)
rng=np.random.default_rng(1);i=rng.choice(len(x),40,False);h=recentre(P[i],1.1)
json.dump(dict(x=x.iloc[i].to_dict('records'),p=P[i].tolist(),h=h.tolist()),open('model/parity.json','w'))  # stays local
print(len(open('site/model.json').read()),X.shape)

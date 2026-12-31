"""Collect measured results into the small file the site shows (aggregates only)."""
import sys,json;sys.path.insert(0,'model')
from core import *
x,y,g=load();p=np.load('data/oof.npz')['logistic'];q=p[:,:4].sum(1);b=pd.qcut(q,10,labels=False)
pf=json.load(open('model/portfolio.json'));k=pf['cover']['one shelter (20+ listings)'][1]
m=[r for r in json.load(open('model/match.json')) if r['budget']==50 and not r['cap']]
json.dump(dict(calibration=[[round(float(q[b==i].mean()),3),round(float((y[b==i]<4).mean()),3)] for i in range(10)],shelters=k['sets'],cover=dict(indep=k['cover90_indep'],rescuer=k['cover90_rescuer']),match=[{a:r[a] for a in('rule','pets','used','broken')} for r in m],fraud=json.load(open('model/fraud.json')),homeShare=round(float((y<4).mean()*100))),open('site/results.json','w'),indent=1)

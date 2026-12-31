import json,re
core=open('model/core.py').read()
core=core.replace("P='data/raw/petfinder-adoption-prediction/'","from pathlib import Path\nroots=[Path('/kaggle/input'),Path('data/raw'),Path('../data/raw')]\nP=str(next(f for r in roots if r.exists() for f in r.rglob('petfinder-adoption-prediction/train/train.csv')).parent.parent)+'/'")
i=core.index('LGB=dict');j=core.index('# ---- metrics');k=core.index('# ---- rescuer effect')
A,B,C,D='import warnings;warnings.filterwarnings("ignore")\n'+core[core.index('import'):i],core[i:j],core[j:k],core[k:]
strip=lambda f:'\n'.join(l for l in open(f'model/{f}.py').read().split('\n') if not l.startswith(('import sys','from core','"""')) and 'np.load(' not in l)
def body(f,drop=()):
    t=open(f'model/{f}.py').read();t=re.sub(r'^""".*?"""\n','',t,flags=re.S);return t
md=lambda s:dict(cell_type='markdown',metadata={},source=s.strip())
co=lambda s:dict(cell_type='code',metadata={},execution_count=None,outputs=[],source=s.strip())
cv=body('cv').split('\n');cv='\n'.join(l for l in cv if not l.startswith('import sys') and 'from core' not in l and 'np.savez' not in l)
cv=cv[:cv.index("for k in('logistic','gbm'):")]
pf=body('portfolio');pf=pf[pf.index('F=folds(g)'):].replace("json.dump(dict(sd=","_=(dict(sd=").replace(",open('model/portfolio.json','w'),indent=1,default=float)",")")
mt=body('match');mt=mt[mt.index("R=[np.where"):] if False else mt
mt=mt[mt.index('rng=np.random'):];mt=mt[:mt.index("print(pd.DataFrame(out)")]
fr=body('fraud');fr=fr[fr.index('def tail'):];fr=fr[:fr.index('print(json.dumps')]
cells=[
md("""# Home Day: can a rescue rely on money that arrives only when an animal is adopted?

Home Day lets donors promise money for one animal and pay it on the day the animal goes home. If nobody adopts it within 90 days, they pay nothing. This rewards homecomings instead of waiting, but it makes a rescuer's income uncertain. The product works only if three questions have numerical answers:

1. **Donor:** when is my promise likely to be charged?
2. **Rescuer:** how much promised money will arrive, and in what range?
3. **Sponsor:** how many animals can one match budget stand behind without running out?

All three need calibrated probabilities of *when* an animal goes home. This notebook builds them and tests each use on rescuers the model has never seen.

**Main results** (all out of fold, split by rescuer)
- Estimates are well calibrated across all ten groups.
- Treating animals as independent, a "90%" range for one rescuer's 90-day homecomings is right only 42% of the time. Letting each rescuer run fast or slow raises that to 89%.
- With a budget for 50 homecomings, that model lets a sponsor back about 89 animals instead of 50. The budget ran out in 7% of trials, against a target of 5%.

Data: PetFinder.my Adoption Prediction (starter data). Live demo and code are linked from the Writeup."""),
md("""## 1. Data and features

`AdoptionSpeed` is an interval, not a number of days: same day, 1–7, 8–30, 31–90, or still not adopted after 100. The last group is unfinished waiting, so I never turn the target into an average number of days.

I leave out `RescuerID` as a feature. A new shelter has no history, and a model that memorises rescuers looks better in testing than it is."""),
co(A+"""
x,y,g=load();n=len(y);codes,_=pd.factorize(g);size=np.bincount(codes)
print(n,'listings',len(size),'rescuers; largest has',size.max(),'listings')
print(pd.Series(y).value_counts(normalize=True).sort_index().round(3).to_dict())"""),
co("""big=pd.DataFrame(dict(g=g,wait=y==4)).groupby('g').wait.agg(['size','mean']).nlargest(10,'size').reset_index(drop=True)
print('Share still waiting after 100 days, ten largest rescuers');print(big.round(3).to_string())"""),
md("""That table shapes the rest of the notebook. Among large rescuers, the share of animals still waiting runs from 0% to 58%. Animals of one rescuer share something the listing does not show."""),
md("""## 2. Models and baselines

Five folds, with every rescuer entirely inside one fold. Baselines are the overall split and a type-by-age table, which is what a careful volunteer could do in a spreadsheet."""),
co(B+C),co(D),
co("import json\nfrom sklearn.metrics import roc_auc_score\n"+cv.replace("from sklearn.metrics import roc_auc_score,cohen_kappa_score\n",'').replace("x,y,g=load();",'')),
md("""The boosted trees are slightly better at ranking, and the logistic model has slightly lower log loss. An average of the two beats both by about 0.5%. **I ship the logistic model alone.** It is about 3 KB, runs in the visitor's browser, can be read line by line, and can be refitted by a volunteer in seconds. The small loss is worth it."""),
co("""import matplotlib.pyplot as plt
p=o['logistic'];q90=p[:,:4].sum(1);q30=p[:,:3].sum(1)
fig,ax=plt.subplots(1,2,figsize=(10,4.6))
for a,q,c,t in((ax[0],q30,3,'Home within 30 days'),(ax[1],q90,4,'Home within 90 days')):
    b=pd.qcut(q,10,labels=False);a.plot([0,1],[0,1],'--',color='#b4c1c6')
    a.plot([q[b==i].mean() for i in range(10)],[(y[b==i]<c).mean() for i in range(10)],'o',ms=8,color='#0b5c5c')
    a.set(title=t,xlabel='Estimated share',ylabel='Actual share',xlim=(0,1),ylim=(0,1));a.spines[['top','right']].set_visible(False)
plt.tight_layout();plt.show()"""),
md("## 3. Where the model is wrong"),
co("""e=pd.DataFrame(dict(loss=-np.log(p[np.arange(n),y]),est=q90,act=y<4,kind=x.type.map({1:'dog',2:'cat'}),age=pd.cut(x.age,[-1,1,3,6,12,36,300]),photos=pd.cut(x.photos,[-1,0,1,3,5,10]),rescuer=pd.cut(size[codes],[0,1,4,19,99,999])))
for c in('kind','age','photos','rescuer'):print(e.groupby(c,observed=True).agg(listings=('loss','size'),logloss=('loss','mean'),estimated=('est','mean'),actual=('act','mean')).round(3).to_string(),'\\n')"""),
md("""By species, age and number of photos, estimated and actual shares agree within about 3 points. The last table shows the real weakness. **For people with a single listing the model is too hopeful: it says 67% go home within 90 days, and 56% did.** For the largest rescuers it is too cautious (78% against 88%).

The number of listings would be a tempting feature, and it would improve the score. I left it out because the data has no dates: the count includes listings made *after* the one being predicted, so the test would flatter the model. A live service would know the count so far and should add it at the first refit. Until then, the demo says plainly that single-listing estimates run high."""),
md("""## 4. One rescuer's money: how wide should the range be?

I add a single number per rescuer that makes every one of their animals go home faster or slower, drawn from a bell curve on the log-odds scale. Its spread is estimated from the other folds. The hazards are re-centred so that, averaged over rescuers, the original calibrated probabilities do not change.

Then the test. For each held-out rescuer with 20 or more listings, and for pooled groups of rescuers, does a 90% range contain what really happened?"""),
co("rng=np.random.default_rng(3)\n"+pf),
md("""Treating animals as independent gives ranges that look precise and are wrong more often than right for a single shelter at 90 days. The rescuer effect fixes most of this. The price is a range about three times as wide, which is the honest answer for a shelter planning a food bill.

The pools reuse the same rescuers across 300 random draws, so those rows are not 300 independent experiments. The last lines show that a few finished listings already sharpen the forecast for a shelter. Finished listings were picked at random because the data has no dates, so real gains over time could differ."""),
md("""## 5. One sponsor's budget: how many animals can it stand behind?

A sponsor's match is paid only for animals that go home within 90 days. The budget pays for K homecomings. Animals expected to wait longest get the match first. Each rule decides how many animals to promise."""),
co("p=o['logistic'];sd=1.1;h=recentre(p,sd);R=[np.where(codes==c)[0] for c in range(codes.max()+1)]\n"+mt+"\nprint(pd.DataFrame(out).to_string())"),
md("""`reserve` holds the full amount for every animal and leaves 60% of the money unused. `average` runs out almost half the time. The rescuer-aware rule covers about 1.7 to 2.1 times as many animals as `reserve` and stays close to its 5% target, though it misses slightly (7% to 9%). In rows with a `cap` on animals per rescuer, the simple rule mostly catches up, as it should: shared luck matters less when no rescuer dominates."""),
md("""## 6. Can speed alone expose fake homecomings?

Paying on adoption could tempt someone to invent adoptions. I take real held-out rescuers, fake a share of their listings as home within a week, and score how surprising the result is under the model."""),
co("R={}\n"+fr.replace("rng=np.random.default_rng(5);R={}","rng=np.random.default_rng(5)")+"\nprint(json.dumps(R,indent=1))"),
md("""It catches large-scale faking and misses modest faking. So the product relies on an adopter's own confirmation code, a 14-day wait before any charge and a cap per animal. This score only decides who gets a second look."""),
md("""## 7. Ship it

The website uses the coefficients below, and nothing else from the data."""),
co("""X=lin_design(x);m=fit_lr(X,y);sc,lr=m[0],m[1];coef=lr.coef_/sc.scale_;icpt=lr.intercept_-(lr.coef_*sc.mean_/sc.scale_).sum(1)
J=dict(features=list(X.columns),coef=np.round(coef,6).tolist(),intercept=np.round(icpt,6).tolist(),rescuer_sd=1.1,nodes=GX.tolist(),weights=GW.tolist())
open('model.json','w').write(json.dumps(J));print('model.json',len(json.dumps(J))/1024,'KB')"""),
md("""## Limits

- No donor behaviour is tested here. Whether people would rather promise than give today needs a live trial.
- Listings are several years old and from one country. Refit before using it elsewhere; the code above is all it takes.
- Estimates for people with a single listing run about 11 points high (section 3).\n- `AdoptionSpeed` records adoption, not whether the animal stayed.
- The estimates describe similar past listings. They are not advice that changing a field would change the outcome.
- The spread of 1.1 used in sections 5 and 6 was estimated on all folds together. Section 4 estimates it without the fold being tested, and four of five folds give the same 1.1."""),
]
nb=dict(cells=cells,metadata=dict(kernelspec=dict(display_name='Python 3',language='python',name='python3'),language_info=dict(name='python')),nbformat=4,nbformat_minor=5)
for i,c in enumerate(cells):c['id']=f'c{i}'
json.dump(nb,open('notebook/home-day.ipynb','w'),indent=1)

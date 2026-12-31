import pandas as pd, numpy as np
p='data/raw/petfinder-adoption-prediction/'
d=pd.read_csv(p+'train/train.csv');print(d.dtypes);print(d.isna().sum()[lambda s:s>0])
print(d.AdoptionSpeed.value_counts(normalize=True).sort_index())
print(d.describe().T[['mean','50%','max']])
g=d.groupby('RescuerID').size();print('rescuers',len(g),g.describe(),'top10 share',g.nlargest(10).sum()/len(d))
for c in ['Type','Gender','MaturitySize','FurLength','Vaccinated','Dewormed','Sterilized','Health']: print(d.groupby(c).AdoptionSpeed.agg(['size','mean',lambda s:(s==4).mean()]))
print(d.groupby(pd.cut(d.Age,[-1,1,3,6,12,36,300])).AdoptionSpeed.agg(['size',lambda s:(s<=2).mean(),lambda s:(s==4).mean()]))
print(d.groupby(d.PhotoAmt.clip(upper=6)).AdoptionSpeed.agg(['size',lambda s:(s==4).mean()]))
print(d.groupby(pd.cut(d.Fee,[-1,0,50,100,200,9999])).AdoptionSpeed.agg(['size',lambda s:(s==4).mean()]))
print(d.State.value_counts().head(5)); print(d.Quantity.value_counts().head(8))
r=d.groupby('RescuerID').AdoptionSpeed.agg(['size',lambda s:(s==4).mean()]);print(r.nlargest(10,'size'))

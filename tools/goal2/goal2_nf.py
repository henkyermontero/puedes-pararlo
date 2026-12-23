"""Goal 2 (0:43.8 in the reel). Calibrate, measure, smooth, and write src/goal2.json."""
import json, numpy as np
from scipy.optimize import least_squares
PY=610; k=1080/606.67; T0=43.8
def cam(p):
    pan,tilt,f=p; fw=np.array([-np.sin(pan)*np.cos(tilt),np.cos(pan)*np.cos(tilt),-np.sin(tilt)])
    r=np.cross(fw,[0,0,1]); r/=np.linalg.norm(r); return fw,r,np.cross(r,fw),f*1000
def proj(P,p,C):
    fw,r,u,f=cam(p); d=np.asarray(P,float)-C; z=d@fw; return np.array([540+f*(d@r)/z,PY-f*(d@u)/z])
def ray(uv,p):
    fw,r,u,f=cam(p); return fw+r*(uv[0]-540)/f-u*(uv[1]-PY)/f
def ground(uv,p,C,z=0): d=ray(uv,p); return C+d*(z-C[2])/d[2]
# landmarks in contact-sheet cell pixels
K={0:(dict(c18=(438,245),arc=(188,340)),{16.5:[(0,410)]}),.2:(dict(c18=(528,245),arc=(277,340)),{16.5:[(0,443)]}),
.4:(dict(arc=(379,340)),{16.5:[(0,482),(606,255)]}),.6:(dict(flag=(332,149),arc=(468,342)),{0:[(0,226)],16.5:[(606,290),(25,505)]}),
.8:(dict(flag=(423,148),six=(106,297),arc=(556,342)),{0:[(0,253)]}),1.0:(dict(flag=(504,148),six=(190,295)),{0:[(0,270)],16.5:[(606,352),(195,505)]}),
1.2:(dict(flag=(570,145),six=(257,293)),{0:[(0,298)],5.5:[(0,361)],16.5:[(606,352),(245,505)]}),
1.4:(dict(six=(313,293)),{0:[(606,149)],5.5:[(0,383)],16.5:[(606,370)]}),1.6:(dict(six=(358,294)),{0:[(0,313),(606,163)],5.5:[(0,392)],16.5:[(606,395),(355,505)]}),
1.8:(dict(six=(397,294),pf=(20,316),pft=(15,187)),{0:[(606,171)],5.5:[(0,402)],16.5:[(606,433)]}),
2.0:(dict(six=(430,295),pf=(50,312),pft=(47,187)),{0:[(606,181)],5.5:[(0,412)]}),2.2:(dict(six=(459,296),pf=(77,310),pft=(72,187)),{0:[(606,187)],5.5:[(0,418)]}),
2.4:(dict(six=(491,299),pf=(102,315),pft=(100,188)),{0:[(606,198)],5.5:[(0,430)]}),2.6:(dict(six=(516,302),pf=(128,319),pft=(124,188)),{0:[(606,205)],5.5:[(0,440)]}),
2.8:(dict(six=(540,304),pf=(145,320),pft=(143,189)),{5.5:[(0,450)]}),3.0:(dict(six=(555,305),pf=(159,322),pft=(154,189)),{0:[(606,218)],5.5:[(0,455)]}),
3.2:(dict(six=(563,306),pf=(164,323),pft=(158,189)),{5.5:[(0,458)]}),3.4:(dict(six=(571,305),pf=(168,323),pft=(164,187)),{5.5:[(0,458)]}),
3.6:(dict(six=(576,306),pf=(168,322),pft=(163,187)),{5.5:[(0,460)]}),3.8:(dict(six=(575,304),pf=(161,318)),{}),4.0:(dict(six=(575,304),pf=(157,318)),{})}
T=list(K)
def W(h): return dict(flag=(0,h,0),six=(5.5,9.16,0),c18=(16.5,20.16,0),arc=(16.5,7.31,0),pf=(0,3.72,0),pft=(0,3.72,2.5))
def res(x):
    C=x[:3];w=W(x[3]);o=[(x[3]-34)*60]
    for i,t in enumerate(T):
        p=x[4+3*i:7+3*i];pts,ln=K[t];pts={a:b for a,b in pts.items() if a!='flag'}
        for n,uv in pts.items(): o+=list(proj(w[n],p,C)-np.array(uv)*k)
        for X,us in ln.items():
            A=proj((X,0,0),p,C);B=proj((X,5,0),p,C);d=(B-A)/np.linalg.norm(B-A)
            for uv in us: e=np.array(uv)*k-A;o.append(.6*(d[0]*e[1]-d[1]*e[0]))
    if len(T)>1:
        P=x[4:].reshape(-1,3); o+=list(np.diff(P[:,2],2)*20)      # zoom changes gently
    return np.array(o)
best=None
for c in ((30,-55,12),(45,-75,12),(20,-60,18)):
    x0=[*c,34]
    for i,t in enumerate(T):
        d=np.array([12-7*i/len(T),10-6*i/len(T),0])-np.array(c);x0+=[np.arctan2(-d[0],d[1]),np.arctan2(-d[2],np.hypot(*d[:2])),6]
    r=least_squares(res,x0,loss='soft_l1',f_scale=5,x_scale='jac',max_nfev=300)
    if best is None or r.cost<best.cost: best=r
x=best.x;C=x[:3];cams=x[4:].reshape(-1,3);print('cam',C.round(1),'half width',x[3].round(1),'rms px',np.sqrt(np.mean(res(x)**2)).round(2),'f',cams[:,2].round(2).tolist())
def ci(t): return np.array([np.interp(t,T,cams[:,i]) for i in range(3)])
A=dict(
F=[(0,145,435),(.2,198,430),(.4,242,432),(.6,275,437),(.8,296,434),(1,317,427),(1.2,328,413),(1.4,333,418),(1.6,332,418),(1.8,333,406),(2,330,403),(2.2,322,399),(2.4,310,395),(2.6,305,388),(2.8,277,392),(3,280,387),(3.2,281,379),(3.4,292,372),(3.6,305,368),(3.8,325,358),(4,342,348)],
D3=[(0,165,392),(.2,223,382),(.4,255,380),(.6,315,384),(.8,361,389),(1,395,394),(1.2,415,403),(1.4,431,403),(1.6,430,410),(1.8,420,411),(2,400,406),(2.2,382,401),(2.4,367,395),(2.6,348,385),(2.8,332,383),(3,312,379),(3.4,277,369),(3.6,265,366),(3.8,245,363),(4,234,363)],
D20=[(.6,100,512),(.8,143,497),(1,179,500),(1.2,185,496),(1.4,193,496),(1.6,197,493),(1.8,197,481),(2,196,479),(2.2,204,469),(2.4,211,475),(2.6,213,472),(2.8,219,472),(3,230,474),(3.2,225,477),(3.4,230,479),(3.6,230,480),(3.8,228,482),(4,228,482)],
GK=[(2,23,364),(2.2,74,363),(2.4,112,370),(2.6,150,358),(2.8,185,372),(3,190,383),(3.2,188,392),(3.4,177,399),(3.6,178,393),(4,184,396)])
tr={n:[[t,*ground((u*k,v*k),ci(t),C)[:2]] for t,u,v in r] for n,r in A.items()}
END=4.2;ts=np.round(np.arange(0,END+.01,.1),2)
def smooth(v,s=.24):
    a=np.array(v,float);o=[]
    for t in ts:
        tt=min(max(t,a[0,0]),a[-1,0]);w=np.exp(-.5*((a[:,0]-tt)/s)**2)+1e-6;Z=np.c_[np.ones(len(a)),a[:,0]-tt]
        c=np.linalg.solve(Z.T@(Z*w[:,None])+np.diag([0,.02]),Z.T@(a[:,1:]*w[:,None]));vv=c[1];n=np.linalg.norm(vv);vv=vv*min(1,7.5/max(n,1e-6))
        e=t-tt;e=np.sign(e)*.6*(1-np.exp(-abs(e)/.6));o.append((c[0]+vv*e).round(2).tolist())
    return o
players={n:smooth(v) for n,v in tr.items()}
for n,v in players.items(): print(n,v[::4],'max m/s',(np.hypot(*np.diff(np.array(v),axis=0).T).max()/.1).round(1))
def at(n,t): f=min(t/.1,len(ts)-1.001);i=int(f);p=np.array(players[n]);return p[i]+(p[i+1]-p[i])*(f-i)
# --- ball: long pass, two touches, finish ---
def z1(i,u,v): return (45+i/15-T0,400+.947*u,480+.947*v)
def z2(i,u,v): return (46.2+i/30-T0,1.542*u,430+1.542*v)
passing=[(.6,598*k,118*k),(.8,531*k,159*k),(1.0,459*k,221*k),(1.2,375*k,304*k),z1(0,307,35),z1(1,282,62)]
touch=[z1(*q) for q in [(3,185,185),(4,177,200),(5,135,260),(6,140,220),(7,140,205),(8,143,161),(9,145,137),(10,145,127),(11,145,105),(12,143,95),(13,140,93),(14,130,92),(15,122,98),(16,123,100),(17,120,123),(18,113,138),(19,112,155),(20,105,195)]]
shot=[z2(*q) for q in [(6.5,308,163),(8,295,159),(9,271,140),(10,258,132),(11,246,127),(17,179,109),(21,147,83),(22,138,77),(24,120,66),(26,110,60),(27,89,43),(28,75,37),(30,55,25)]]
def onplane(t,u,v,Y): d=ray((u,v),ci(t));s=(Y-C[1])/d[1];return C+d*s
rows=[]
for t,u,v in touch: P=onplane(t,u,v,at('F',t)[1]-.05);rows.append([t,*P]);
for r in rows: print('touch t %.2f x %.2f y %.2f z %.2f | Fred %s'%(*r,at('F',r[0]).round(1)))
P0=np.array(rows[0][1:]);t0=rows[0][0]
def rp(vel):
    o=[]
    for t,u,v in passing: d=t-t0;o+=list((proj(P0+vel*d-np.array([0,0,4.9*d*d]),ci(t),C)-[u,v])/5)
    return o
q=least_squares(rp,[-8,-15,-6]);print('pass velocity',q.x.round(1),'px err',(np.sqrt(np.mean(np.array(q.fun)**2))*5).round(1))
for t,u,v in shot: print('shot t %.2f on ground %s | on goal line x=0: %s | back net x=-1.9: %s'%(t,ground((u,v),ci(t),C,.11).round(2),(lambda d:(C+d*(0-C[0])/d[0]).round(2))(ray((u,v),ci(t))),(lambda d:(C+d*(-1.9-C[0])/d[0]).round(2))(ray((u,v),ci(t)))))
np.savez('g2_nf.npz',C=C,cams=cams,T=T);json.dump(dict(players=players,rows=[list(map(float,r)) for r in rows],passv=q.x.tolist(),hw=x[3]),open('g2_nf.json','w'))

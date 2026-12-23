"""Smooth the measured tracks and write src/goal.json. X = metres from goal line, Y = along it (far side +), Z = up."""
import json, sys, numpy as np
sys.argv=['x']
o=json.load(open('out.json'));C=np.array(o['C']);cams={float(k):v for k,v in o['cams'].items()}
def ground(uv,p):
    pan,tilt,f=p;f*=1000;fw=np.array([-np.sin(pan)*np.cos(tilt),np.cos(pan)*np.cos(tilt),-np.sin(tilt)])
    r=np.cross(fw,[0,0,1]);r/=np.linalg.norm(r);u=np.cross(r,fw);d=fw+r*(uv[0]-540)/f-u*(uv[1]-560)/f
    return (C-d*C[2]/d[2])[:2]
tr=o['tracks']; END=4.8; ts=np.round(np.arange(0,END+.01,.1),2)
drop={('F',.4),('F',.6),('T80',2.8),('D6',3.0)}
tr={n:[p for p in v if (n,p[0]) not in drop] for n,v in tr.items()}
tr['T80'].append([4.5,*ground((780,546),cams[3.4])]);
tr['GK']=[[0,2.4,1.6],[2.2,2.1,2.4],[2.83,1.7,2.8]]+tr['GK']+[[4.5,*ground((825,508),cams[3.4])]]
tr['T26']=[[0,23.7,-25.7],[1,21.9,-25.3],[2,22,-23.3],[3.4,*ground((838,1123),cams[3.4])]]
def smooth(pts,s=.32):
    a=np.array(pts,float);out=[]
    for t in ts:
        tt=min(max(t,a[0,0]),a[-1,0]);w=np.exp(-.5*((a[:,0]-tt)/s)**2)+1e-6
        A=np.c_[np.ones(len(a)),a[:,0]-tt];G=A.T@(A*w[:,None])+np.diag([0,.02])
        c=np.linalg.solve(G,A.T@(a[:,1:]*w[:,None]));v=c[1];n=np.linalg.norm(v);v=v*min(1,7.5/max(n,1e-6))
        e=t-tt; e=np.sign(e)*.5*(1-np.exp(-abs(e)/.5))   # coast to a stop outside the measured window
        out.append((c[0]+v*e).round(2).tolist())
    return out
def fill(v):  # off camera: assume a steady run between the two sightings
    out=[]
    for p,q in zip(v,v[1:]):
        k=max(1,round((q[0]-p[0])/.2)); out+=[[p[j]+(q[j]-p[j])*i/k for j in range(3)] for i in range(k)]
    return out+[v[-1]]
tr={n:fill(v) if n!='ball' else v for n,v in tr.items()}
players={n:smooth(v) for n,v in tr.items() if n!='ball'}

# At the strike the close-up shows the left foot planted beside the ball: ease Montero (within ~0.5 m) onto that spot.
off=np.array([12.12,6.2])-np.array(players['F'][24])
players['F']=[(np.array(q)+off*np.exp(-.5*((t-2.42)/.35)**2)).round(2).tolist() for t,q in zip(ts,players['F'])]
SHOT=2.42; b=smooth([p for p in tr['ball'] if p[0]<=2.4],.2)
ball=[[t,*p,.11] for t,p in zip(ts.tolist(),b) if t<=2.3]
S=np.array([11.75,6.1]);N=np.array([-1.85,-3.35]);V=28.;D=np.linalg.norm(N-S);tn=SHOT+D/V;tg=SHOT+D*(S[0]/(S[0]-N[0]))/V
for k in np.linspace(0,1,9):
    p=S+(N-S)*k;ball.append([round(SHOT+k*D/V,3),*p.round(2).tolist(),round(.13+1.0*k-.12*k*k,2)])
ball+=[[3.3,-1.8,-3.3,1.0],[3.6,-1.45,-3.2,.95],[3.9,-1.1,-3.0,.62],[4.1,-.95,-2.75,.11],[4.25,-.9,-2.55,.3],[4.4,-.9,-2.4,.11],[4.8,-.9,-2.1,.11]]
f=players['F'];print('Fred path',f[::4]);print('T80',players['T80'][20::4]);print('GK',players['GK'][::8]);print('goal line at',round(tg,2),'net',round(tn,2),'to goal centre',np.linalg.norm(S).round(1))
[print(n,'max m/s',(np.hypot(*(np.diff(np.array(v),axis=0).T)).max()/.1).round(1)) for n,v in players.items()];sp=max(np.hypot(*(np.diff(np.array(v),axis=0).T))[:].max()/.1 for v in players.values());print('max speed m/s',round(sp,1))
ks=[k for k in sorted(cams) if k!=2.0]
json.dump(dict(end=END,step=.1,shot=SHOT,goal=round(tg,2),net=round(tn,2),halfWidth=round(o['hw'],1),tvPos=C.round(2).tolist(),tv=[[k,*np.round(cams[k],4).tolist()] for k in ks],players=players,ball=ball),open('../src/goal.json','w'))

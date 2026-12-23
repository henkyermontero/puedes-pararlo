import numpy as np, json
from scipy.optimize import least_squares
def cam(p):
    pan,tilt,f=p; fw=np.array([-np.sin(pan)*np.cos(tilt),np.cos(pan)*np.cos(tilt),-np.sin(tilt)])
    r=np.cross(fw,[0,0,1]); r/=np.linalg.norm(r); return fw,r,np.cross(r,fw),f*1000
def proj(P,p,C):
    fw,r,u,f=cam(p); d=np.asarray(P,float)-C; z=d@fw
    return np.array([540+f*(d@r)/z,560-f*(d@u)/z])
def ground(uv,p,C,z=0):
    fw,r,u,f=cam(p); d=fw+r*(uv[0]-540)/f-u*(uv[1]-560)/f
    return C+d*(z-C[2])/d[2]
a=1080/1050; b=1.8
K={0.0:(a,dict(flag=(658,125),six=(186,338),arc=(520,588)),{0:[(0,258)],5.5:[(0,376)],16.5:[(0,762),(985,445)]}),
0.2:(b,dict(flag=(435,80),six=(163,202)),{16.5:[(0,463)]}),0.4:(b,dict(flag=(487,97),six=(215,219)),{16.5:[(0,490)]}),
0.6:(b,dict(flag=(524,108),six=(250,232)),{}),0.8:(b,dict(flag=(527,118),six=(248,244)),{}),1.0:(b,dict(flag=(528,124),six=(250,250)),{}),
1.2:(a,dict(flag=(915,215),six=(422,437),arc=(760,702)),{0:[(0,403)],5.5:[(0,530)],16.5:[(1050,605),(230,875)]}),
1.4:(b,dict(flag=(512,118),six=(230,248)),{}),1.6:(b,dict(flag=(504,118),six=(222,247)),{}),1.8:(b,dict(flag=(495,118),six=(215,246)),{}),
2.0:(b,dict(flag=(498,118)),{0:[(0,221)],5.5:[(0,300)]}),2.2:(b,dict(flag=(518,122),six=(237,248)),{}),
2.4:(a,dict(flag=(937,212),six=(445,432),arc=(775,700)),{0:[(0,403)],5.5:[(0,535)],16.5:[(1050,607),(250,873)]}),
2.8:(a,dict(arc=(910,703)),{0:[(0,425),(1050,217)],5.5:[(0,565)],16.5:[(1050,635),(385,873)]}),
3.0:(1,dict(pf=(349,467),pft=(344,203),sixn=(143,672)),{0:[(0,547),(1080,327)],16.5:[(905,900),(1080,842)]}),
3.4:(1,dict(pn=(307,575),pnt=(303,297),pf=(729,484),pft=(724,220),sixn=(517,689)),{0:[(1080,420)],5.5:[(1080,555)]})}
T=list(K)
def W(h): return dict(flag=(0,h,0),six=(5.5,9.16,0),sixn=(5.5,-9.16,0),arc=(16.5,-7.31,0),pn=(0,-3.72,0),pf=(0,3.72,0),pnt=(0,-3.72,2.5),pft=(0,3.72,2.5))
def res(x):
    C=x[:3];h=x[3];w=W(h);o=[]
    for i,t in enumerate(T):
        p=x[4+3*i:7+3*i];s,pts,ln=K[t]
        for n,uv in pts.items():
            q=proj(w[n],p,C)-np.array(uv)*s; o+=list(q*(0.4 if n=='arc' else 1))
        for X,us in ln.items():
            for uv in us:
                A=proj((X,0,0),p,C);B=proj((X,5,0),p,C);d=(B-A)/np.linalg.norm(B-A);e=np.array(uv)*s-A;o.append(d[0]*e[1]-d[1]*e[0])
    o.append((h-34)*2); return np.array(o)
best=None
for cx in (20,35,50):
  for cy in (-50,-70):
    for cz in (10,18):
      x0=[cx,cy,cz,34]
      for t in T:
        d=np.array([5,8 if t<2.9 else -1,0])-np.array([cx,cy,cz]);x0+=[np.arctan2(-d[0],d[1]),np.arctan2(-d[2],np.hypot(*d[:2])),3]
      r=least_squares(res,x0,loss='soft_l1',f_scale=5,x_scale='jac',max_nfev=400)
      if best is None or r.cost<best.cost: best=r
x=best.x;C=x[:3];print('cam',C.round(1),'half width',x[3].round(1),'rms px',np.sqrt(np.mean(res(x)**2)).round(2))
cams={t:x[4+3*i:7+3*i] for i,t in enumerate(T)}
print({t:v.round(3).tolist() for t,v in cams.items()})
P={0.0:(a,dict(F=(722,462),D26=(712,440),D6=(440,560),T80=(515,582),D13=(565,725),D8=(858,632),D3=(1035,520),ball=(735,458))),
0.2:(b,dict(F=(420,268),D26=(398,270),D6=(312,316),T80=(360,333),D13=(388,413),D8=(549,355),D7=(56,414),ball=(452,267))),
0.4:(b,dict(F=(445,272),D26=(428,262),D6=(357,330),T80=(412,345),D13=(442,430),D7=(120,422),ball=(501,280))),
0.6:(b,dict(F=(462,318),D26=(422,308),D6=(385,342),T80=(465,342),D13=(486,433),D7=(168,433),D15=(8,485),ball=(534,300))),
0.8:(b,dict(F=(480,325),D26=(420,312),D6=(360,352),T80=(500,335),D13=(490,438),D7=(182,435),D15=(8,485),ball=(532,313))),
1.0:(b,dict(F=(505,322),D26=(425,320),D6=(336,350),T80=(500,350),D13=(490,442),D7=(197,442),D15=(10,490),ball=(533,320))),
1.2:(a,dict(F=(905,572),D26=(735,570),D6=(545,605),T80=(875,602),D13=(850,775),D7=(345,768),D15=(12,865),ball=(923,555))),
1.4:(b,dict(F=(510,315),D26=(415,325),D6=(290,335),T80=(455,335),D13=(465,425),D7=(195,430),ball=(527,303))),
1.6:(b,dict(F=(507,308),D26=(425,320),D6=(287,322),T80=(430,322),D13=(450,415),D7=(195,415),ball=(515,300))),
1.8:(b,dict(F=(510,298),D26=(416,300),D6=(280,318),T80=(380,315),D13=(433,412),D7=(190,412),D3=(572,315),D8=(597,350),ball=(512,290))),
2.0:(b,dict(F=(500,288),D26=(437,285),D6=(297,310),T80=(328,315),D13=(423,400),D7=(190,410),D3=(545,308),D8=(594,345),ball=(495,285))),
2.2:(b,dict(F=(490,280),D26=(457,280),D6=(325,305),T80=(290,315),D13=(432,397),D7=(207,400),D3=(520,307),ball=(488,277))),
2.4:(a,dict(F=(900,488),D26=(800,488),D6=(575,535),T80=(500,548),D13=(770,680),D7=(392,695),D3=(868,525),D15=(15,835),ball=(878,485))),
2.8:(a,dict(F=(990,478),D26=(880,460),D6=(605,515),T80=(450,505),D13=(858,672),D7=(478,668),D3=(838,490),D15=(110,810))),
3.0:(1,dict(GK=(465,493),T80=(880,555),D7=(980,682),D6=(1070,520),D15=(615,828))),
3.4:(1,dict(GK=(845,512),T80=(1077,578),D15=(972,842)))}
out={}
for t,(s,d) in P.items():
    for n,uv in d.items():
        g=ground(np.array(uv)*s,cams[t],C,.11 if n=='ball' else 0);out.setdefault(n,[]).append([t,round(g[0],2),round(g[1],2)])
for n,v in out.items(): print(n,v)
json.dump(dict(C=C.tolist(),cams={str(t):v.tolist() for t,v in cams.items()},tracks=out,hw=x[3]),open('out.json','w'))

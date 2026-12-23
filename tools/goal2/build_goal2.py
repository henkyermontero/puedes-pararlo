"""Turn the measured tracks (goal2_nf.py) into src/goal2.json. Same axes as goal.json."""
import json, numpy as np
d=json.load(open('g2_nf.json'));z=np.load('g2_nf.npz')
SHOT,NET,END=2.64,3.10,4.2
P0=np.array([12.95,-4.62,.86]);v=np.array(d['passv']);T1=1.4
ball=[]
for t in np.arange(0,T1,.1):                                     # the long pass drops out of the sky
    e=t-T1;p=P0+v*e-np.array([0,0,4.9*e*e]);ball.append([t,*p])
foot=np.array([11.75,-4.36,.17]);TF=1.55
ball+=[[T1,*P0],[TF,*foot]]
hit=np.array([6.65,-2.55,.26])
for k in np.linspace(0,1,12)[1:]:                                # up off the boot and down again: free flight
    t=k*(SHOT-TF);p=foot+(hit-foot)*k;p[2]=foot[2]+((hit[2]-foot[2])/(SHOT-TF)+4.2*(SHOT-TF))*t-4.2*t*t
    ball.append([TF+t,*p])
goal=3.04
ball+=[[2.7,5.45,-1.57,.29],[2.77,4.15,-.5,.33],[2.87,2.68,.72,.35],[2.97,1.2,1.95,.29],[goal,0,2.95,.2],[NET,-.62,3.55,.16],   # finish, brushing the side netting
 [3.2,-1.19,3.58,.37],[3.27,-1.5,3.56,.47],[3.3,-1.75,3.5,.66],[3.33,-1.86,3.28,.82],[3.4,-1.84,2.67,1.07],[3.55,-1.6,2.0,1.05],[3.75,-1.35,1.4,.55],[3.88,-1.2,1.05,.11],[4.0,-1.1,.8,.22],[4.1,-1.05,.6,.11],[4.2,-1,.45,.11]]
ball=[[round(float(q),3) for q in r] for r in ball]
C=z['C'];tv=[[float(t),*np.round(c,4).tolist()] for t,c in zip(z['T'],z['cams'])]
F=d['players']['F'];near=lambda t:np.array(F[round(t*10)])
print('apex z',max(r[3] for r in ball if 1.5<r[0]<2.6),'| Fred to ball at foot',np.linalg.norm(near(1.6)-foot[:2]).round(2),'at strike',np.linalg.norm(near(2.6)-hit[:2]).round(2),'| strike to goal centre',np.linalg.norm(hit[:2]).round(1),'m')
seg=[np.linalg.norm(np.subtract(b[1:],a[1:]))/(b[0]-a[0]) for a,b in zip(ball,ball[1:]) if SHOT<=a[0]<goal];print('shot m/s',np.round(seg,1))
json.dump(dict(end=END,step=.1,shot=SHOT,goal=goal,net=NET,halfWidth=round(d['hw'],1),tvPos=np.round(C,2).tolist(),tv=tv,players=d['players'],ball=ball,
 title='Fredy Montero, 17th minute',about='Thigh, left foot, finish, and the ball never bounces on the way. Player positions are measured from the TV footage. Ball height is an estimate.',
 moments=[[0,'Pass'],[1.4,'Thigh'],[SHOT,'Finish'],[NET,'Goal']],side=-1,turn=[-.86,.5],bulge=[-1.0,3.72,.3],
 lifts=[[1.4,.16,.95],[1.55,.16,.75]],fall=dict(from_=2.62,to=3.15,dir=[-.83,-.55],angle=1.2),
 numbers=dict(D3=''),
 kits=dict(home=dict(shirt='#125a38',ink='#f4f5ee',shorts='#f2a516',socks='#f4dc1f',boots='#e9efe6'),away=dict(shirt='#24262b',ink='#f0b79a',shorts='#1b1d21',socks='#1b1d21',boots='#f0643c'),keeper=dict(shirt='#f1f2ef',ink='#2a3350',shorts='#f1f2ef',socks='#f1f2ef',boots='#30363a')),
 seats=['#1d4f8f','#16396b','#8a3a34'],around='#33485a'),open('../../src/goal2.json','w'))

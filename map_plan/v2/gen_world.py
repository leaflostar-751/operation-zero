# Redwater City world generator v2 (natural, data-driven).  Numbers come from the screenshot analysis (see analysis notes).
import json, math, pickle, sys, time, os, numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE)
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator, RectBivariateSpline
T0=time.time()
SK=json.load(open(os.path.join(HERE,'..','skeleton.json'))); R=SK['roads']; PK=SK['parks']; LMK=SK['landmarks']
CL=sorted([tuple(p) for p in SK['canal']['centreline']],key=lambda p:p[1])
_cz=np.array([p[1] for p in CL]); _cx=np.array([p[0] for p in CL]); _xc=PchipInterpolator(_cz,_cx)
def canal_x(z):
    z=np.clip(z,_cz[0],_cz[-1]); return _xc(z)+8*np.sin(z/210.0)+4*np.sin(z/83.0+1.3)
def canal_w(z): z=np.asarray(z,float); return 88+9*np.sin(z/181.0+2.0)+5*np.sin(z/59.0)
BX0,BX1,BZ0,BZ1=-450,6700,-760,2250
rng=np.random.default_rng(20261129)
class Noise:
    def __init__(s,seed,cell,x0=BX0,x1=BX1,z0=BZ0,z1=BZ1):
        r=np.random.default_rng(seed); s.xs=np.arange(x0-2*cell,x1+3*cell,cell); s.zs=np.arange(z0-2*cell,z1+3*cell,cell)
        s.sp=RectBivariateSpline(s.xs,s.zs,r.uniform(-1,1,(len(s.xs),len(s.zs))),kx=3,ky=3)
    def __call__(s,x,z): return s.sp.ev(x,z)
NW1,NW2=Noise(1,140),Noise(2,140)
def warp(amp):
    return lambda x,z:(amp*NW1(x,z),amp*NW2(x,z))
# ---------------------------------------------------------------- major features -> occupancy raster (2 m)
ORES=2.0; OW=int((BX1-BX0)/ORES); OH=int((BZ1-BZ0)/ORES)
occ=Image.new('L',(OW,OH),0); od=ImageDraw.Draw(occ)
def Tm(p): return ((p[0]-BX0)/ORES,(BZ1-p[1])/ORES)
def occ_line(pts,w): od.line([Tm(p) for p in pts],fill=255,width=max(1,int(round(w/ORES))),joint='curve')
zz=np.linspace(BZ0,BZ1,200); CANAL=[(float(canal_x(z)),float(z)) for z in zz]
occ_line(CANAL,float(canal_w(0))+60)
H1N=[(float(canal_x(z)-canal_w(z)/2-72),float(z)) for z in np.linspace(300,BZ1,90)]
H1=[tuple(p) for p in R['H1']['pts'][:-1]]+H1N[1:]     # drop the skeleton's last vertex: it lay beyond H1N[1] and made a hairpin
def join_to(pts,target,end=0,maxext=300.0):
    """extend the first/last point of pts along its own direction until it reaches polyline `target`"""
    p=np.array(pts[0] if end==0 else pts[-1],float); q=np.array(pts[1] if end==0 else pts[-2],float); u=p-q; u/=np.linalg.norm(u); best=None
    for s0,s1 in zip(target[:-1],target[1:]):
        s0=np.array(s0);s1=np.array(s1);v=s1-s0;den=u[0]*v[1]-u[1]*v[0]
        if abs(den)<1e-9: continue
        r=s0-p; t=(r[0]*v[1]-r[1]*v[0])/den; s=(r[0]*u[1]-r[1]*u[0])/den
        if 0<=s<=1 and 0<t<maxext and (best is None or t<best): best=t
    if best is None: return pts
    n=tuple(p+u*best); return [n]+list(pts) if end==0 else list(pts)+[n]
roads=[]  # (name,cls,pts)
for k,v in R.items():
    pts=H1 if k=='H1' else [tuple(p) for p in v['pts']]
    if k=='B1': pts=join_to(pts,H1,0)        # Crestview Boulevard meets the ring highway
    roads.append((k,v['name'],v['cls'],pts))
from road_spec import occupancy_width
OW_={'channel':14,'rail':14,'track':0}
for k,n,c,pts in roads:
    if c in('highway','avenue','street'): occ_line(pts,occupancy_width(k,c,pts))
    elif OW_.get(c,0): occ_line(pts,OW_[c])
for k,v in PK.items():
    if v['kind'] in('park','water','ring'): od.polygon([Tm(tuple(p)) for p in v['pts']],fill=255)
for nm,kd,p in LMK:
    if kd=='bridge': pass
occA=np.array(occ)
def busy(p):
    ix=int((p[0]-BX0)/ORES); iz=int((BZ1-p[1])/ORES)
    return ix<0 or iz<0 or ix>=OW or iz>=OH or occA[iz,ix]>0
# ---------------------------------------------------------------- districts
def district(x,z):
    cx=canal_x(z); w=canal_w(z)
    if abs(x-cx)<w/2+40: return 'canal'
    if x<cx: return 'west' if x<cx-w/2-100 else 'canal'
    if x<1480 and z<1000: return 'old'
    if (1490<=x<=3480 and -240<=z<=2150) or (1380<=x<1490 and 1000<=z<=2150): return 'crest'
    return 'field'
# ---------------------------------------------------------------- bilinear helpers
def bil(Q,s,t):
    (x0,z0),(x1,z1),(x2,z2),(x3,z3)=Q
    return ((1-s)*(1-t)*x0+s*(1-t)*x1+s*t*x2+(1-s)*t*x3,(1-s)*(1-t)*z0+s*(1-t)*z1+s*t*z2+(1-s)*t*z3)
def sl(a,b): return math.hypot(b[0]-a[0],b[1]-a[1])
def sub(Q,s0,s1,t0,t1): return [bil(Q,s0,t0),bil(Q,s1,t0),bil(Q,s1,t1),bil(Q,s0,t1)]
def centroid(Q): return (sum(p[0] for p in Q)/4,sum(p[1] for p in Q)/4)
ROOFS=[(172,166,154),(150,138,120),(128,124,118),(196,190,178),(140,126,106),(164,152,128),(100,98,96),(180,170,150),(138,104,86)]
ROOFW=[.2,.18,.2,.08,.1,.08,.09,.04,.03]
def pick(ws): return int(rng.choice(len(ws),p=np.array(ws)/sum(ws)))
buildings=[]; plots=[]; lanes=[]; trees=[]; fields=[]; sheds=[]
ORIGIN='plot'
def add_tree(x,z,r,kind='tree'): trees.append((float(x),float(z),float(r),kind,float(rng.uniform(0,1)),ORIGIN))
def make_building(Q,floors,zone,kind='house'):
    b=dict(q=Q,fl=floors,h=3.2*floors+(0.9 if kind=='house' else 0.0),col=pick(ROOFW),kind=kind,feat=[],zone=zone)
    f=b['feat']; w=(sl(Q[0],Q[1])+sl(Q[3],Q[2]))/2; d=(sl(Q[0],Q[3])+sl(Q[1],Q[2]))/2
    if kind=='house' and w>4.5 and d>4.5:
        if rng.random()<0.55:  # stair-head room (mumty)
            s0=rng.uniform(.05,.55); t0=rng.uniform(.05,.55); f.append(('mumty',sub(Q,s0,s0+min(.4,3.2/w),t0,t0+min(.4,3.2/d)),2.6))
        if rng.random()<0.55:  # water tanks
            for _ in range(int(rng.integers(1,3))): f.append(('tank',bil(Q,rng.uniform(.15,.85),rng.uniform(.15,.85)),float(rng.uniform(.55,.9))))
        solar_p={'west':0.30,'old':0.14,'crest':0.28}.get(zone,0.1)
        if rng.random()<solar_p:
            s0=rng.uniform(.08,.35); t0=rng.uniform(.08,.35); f.append(('solar',sub(Q,s0,min(.95,s0+rng.uniform(.35,.6)),t0,min(.95,t0+rng.uniform(.3,.55)))))
        for _ in range(int(rng.integers(0,4))):
            s0=rng.uniform(.05,.9); t0=rng.uniform(.05,.9); f.append(('clutter',sub(Q,s0,min(.98,s0+.07),t0,min(.98,t0+.07)),int(rng.integers(0,2))))
    buildings.append(b); return b
def jit_q(Q,j):
    return [(p[0]+float(rng.normal(0,j)),p[1]+float(rng.normal(0,j))) for p in Q] if j>0 else Q
def split_block(Q,lane,depth_rows,wrange,zone,built_p,floors_fn,setb,vac_trees,sheds_p=0.0,dmax=24,merge_p=0.0,dep=(1,1),jit=0.0,annex_p=0.0):
    """subdivide block quad Q into 1-2 rows of plots that FILL the block; neighbouring plots may merge into one wide building"""
    Lu=(sl(Q[0],Q[1])+sl(Q[3],Q[2]))/2; Lv=(sl(Q[0],Q[3])+sl(Q[1],Q[2]))/2
    if Lu<lane*2.2 or Lv<lane*2.2: return 0
    inner_v=Lv-lane
    if inner_v>=2*depth_rows[0]*0.85:
        d=min(dmax,inner_v/2); rows=[(lane/2,lane/2+d,0),(Lv-lane/2-d,Lv-lane/2,1)]
    else: rows=[(lane/2,Lv-lane/2,0)]
    n=0
    for (a,b,side) in rows:
        t0,t1=a/Lv,b/Lv; d_m=b-a; s=lane/2/Lu; end=1-lane/2/Lu
        while s<end-1e-6:
            w=float(rng.uniform(*wrange))
            while rng.random()<merge_p and w<wrange[1]*3: w+=float(rng.uniform(*wrange))
            s1=s+w/Lu
            if s1>end-0.5*wrange[0]/Lu: s1=end
            pq=sub(Q,s,s1,t0,t1); c=centroid(pq); wm=(s1-s)*Lu
            s=s1
            if busy(c) or busy(pq[0]) or busy(pq[2]) or busy(pq[1]) or busy(pq[3]): continue
            n+=1
            built=rng.random()<built_p(c)
            plots.append(dict(q=pq,built=built,zone=zone,plow=(not built) and rng.random()<0.2))
            if built:
                fs,sd,bk=setb(); sm=sd/wm
                dm=float(rng.uniform(*dep)); fr=fs/d_m; bkr=max(bk/d_m,1-fr-dm)
                bt0,bt1=(fr,1-bkr) if side==0 else (bkr,1-fr)
                if bt1-bt0<0.22 or 1-2*sm<0.4: continue
                bq=jit_q(sub(pq,sm,1-sm,bt0,bt1),jit); fl=floors_fn(c)
                if sheds_p and rng.random()<sheds_p and wm>10: make_building(bq,1,zone,'shed')
                else: make_building(bq,fl,zone)
                if annex_p and rng.random()<annex_p and bkr>0.18 and wm>7:   # rear annex (L-shape / rooftop room block)
                    ab=jit_q(sub(pq,sm+.05,sm+.05+rng.uniform(.3,.55),(1-bkr+0.03) if side==0 else 0.0, 1.0 if side==0 else bkr-0.03),jit)
                    if side==0 or bkr>0.1: make_building(ab,max(1,fl-1),zone)
                if zone=='crest' and rng.random()<0.3: add_tree(*bil(pq,rng.uniform(.2,.8),rng.uniform(.2,.8)),rng.uniform(2.0,3.6))
                elif rng.random()<0.035: add_tree(*bil(pq,rng.uniform(.2,.8),rng.uniform(.2,.8)),rng.uniform(1.8,3.0))
            else:
                k=int(rng.poisson(vac_trees(c)))
                for _ in range(k): add_tree(*bil(pq,rng.uniform(.08,.92),rng.uniform(.08,.92)),rng.uniform(1.1,3.2),'bush' if rng.random()<.8 else 'tree')
    return n
def lattice(us,vs,theta,origin,wf):
    ca,sa=math.cos(theta),math.sin(theta); P={}
    for i,u in enumerate(us):
        for j,v in enumerate(vs):
            x=origin[0]+u*ca-v*sa; z=origin[1]+u*sa+v*ca
            if wf: dx,dz=wf(x,z); x+=dx; z+=dz
            P[i,j]=(float(x),float(z))
    return P
def steps(lo,hi,total,rn=None):
    a=[0.0]
    while a[-1]<total: a.append(a[-1]+float(rng.uniform(lo,hi)) if rn is None else a[-1]+rn())
    return np.array(a)
def run_lattice(P,nu,nv,zone,inreg,lane,depth_rows,wrange,built_p,floors_fn,setb,vac_trees,lane_cls,**kw):
    nb=0; active=set()
    for i in range(nu-1):
        for j in range(nv-1):
            Q=[P[i,j],P[i+1,j],P[i+1,j+1],P[i,j+1]]; c=centroid(Q)
            if not inreg(c): continue
            if split_block(Q,lane,depth_rows,wrange,zone,built_p,floors_fn,setb,vac_trees,**kw)>0: nb+=1
            active.add((i,j))
    # lanes along lattice edges that touch an active block
    done=set()
    for (i,j) in active:
        for e in (((i,j),(i+1,j)),((i,j+1),(i+1,j+1)),((i,j),(i,j+1)),((i+1,j),(i+1,j+1))):
            if e in done: continue
            done.add(e); a,b=P[e[0]],P[e[1]]
            if not busy(((a[0]+b[0])/2,(a[1]+b[1])/2)): lanes.append((a,b,lane,lane_cls))
    return nb

# ================================================================ part 2: districts, fields, trees
def rect_quad(c,w,d,th):
    ca,sa=math.cos(th),math.sin(th); out=[]
    for u,v in ((-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)): out.append((c[0]+u*ca-v*sa,c[1]+u*sa+v*ca))
    return out
def reserve(c,w,d,th,margin=8):
    od.polygon([Tm(p) for p in rect_quad(c,w+margin*2,d+margin*2,th)],fill=255)
LMS=[]  # special landmark buildings
def lw(seq_name): 
    for n,k,p in LMK:
        if n==seq_name: return tuple(p)
GP=lw('Grand Pavilion'); EYE=lw('Clearview Eye Hospital'); HP=lw('Health Post'); SU=lw('Summit University')
LMS.append(('Grand Pavilion','wedding',[(GP,48,26,0.35,2),((GP[0]-8,GP[1]+34),20,14,0.35,1)],dict(lawn=(GP[0]+14,GP[1]-34,64,34,0.35))))
LMS.append(('Clearview Eye Hospital','hospital',[(EYE,44,16,0.0,4),((EYE[0]-20,EYE[1]-22),16,30,0.0,4)],dict()))
LMS.append(('Health Post','community',[(HP,22,12,-0.4,1)],dict()))
LMS.append(('Summit University','university',[((SU[0]-40,SU[1]),50,18,0,3),((SU[0]+30,SU[1]+10),50,18,0,3),((SU[0],SU[1]-40),18,44,0,3)],dict(lawn=(SU[0],SU[1]+14,70,24,0))))
for n,k,parts,ex in LMS:
    for c,w,d,th,fl in parts: reserve(c,w,d,th,10)
    if 'lawn' in ex: l=ex['lawn']; reserve((l[0],l[1]),l[2],l[3],l[4],4)
occA=np.array(occ)
t=time.time()
# ---------------- West Quarter: dense, slightly irregular grid, 1-4 floors, rooftop solar common, big sheds near the highway
th=0.05; us=steps(62,82,4200)-300; vs=steps(54,72,3600)-900
P=lattice(us+(-450),vs,th,(0,0),warp(7.0)); 
inreg=lambda c:district(c[0],c[1])=='west' and BX0<c[0]
nb=run_lattice(P,len(us),len(vs),'west',inreg,4.5,(11,17),(6,12),lambda c:0.93,lambda c:int(rng.choice([1,2,3,4,5],p=[.10,.32,.36,.17,.05])),
    lambda:(rng.uniform(0,.8),rng.uniform(.1,.35),rng.uniform(.4,2.0)),lambda c:0.5,(125,115,102),sheds_p=0.04,dmax=34,merge_p=0.35,dep=(.7,1.0),jit=0.35,annex_p=0.25)
print('west blocks',nb,'bld',len(buildings),round(time.time()-t,1),'s'); t=time.time()
# ---------------- Old Quarter: very dense, tilted with the canal, lanes 3.5 m, 1-4 floors
n0=len(buildings); th=math.radians(-24); us=steps(30,52,2600)-1300; vs=steps(26,42,2600)-1300
P=lattice(us,vs,th,(1250,120),warp(9.0)); inreg=lambda c:district(c[0],c[1])=='old'
nb=run_lattice(P,len(us),len(vs),'old',inreg,3.4,(8,14),(4.5,9),lambda c:0.96,lambda c:int(rng.choice([1,2,3,4,5],p=[.08,.28,.36,.22,.06])),
    lambda:(rng.uniform(0,.4),rng.uniform(.05,.25),rng.uniform(.2,1.0)),lambda c:0.3,(118,106,90),dmax=20,merge_p=0.5,dep=(.7,1.0),jit=0.35,annex_p=0.25)
print('old blocks',nb,'bld',len(buildings)-n0,round(time.time()-t,1),'s'); t=time.time()
# ---------------- Crestview Estates: rectilinear, plots 5/10 marla (7.5-12 m wide, 17-21 m deep), built fraction falls with distance from the oval park
n0=len(buildings); ax=[1500,1950,2420,2880,3340,3470]; us=[ax[0]]
for a,b in zip(ax,ax[1:]):
    n=max(1,math.ceil((b-a)/125)); us+= [a+(b-a)*k/n for k in range(1,n+1)]
us=np.array(us,float); vs=[-240.0]
while vs[-1]<2150: vs.append(vs[-1]+float(rng.choice([55.0,62.0])))
vs=np.array(vs)
for az in (70,420,1090,1700,2000):
    vs[int(np.argmin(np.abs(vs-az)))]=az
vs=np.unique(vs)
NB=Noise(9,260)
def crest_built(c):
    d=math.hypot(c[0]-2150,c[1]-250); return float(np.clip(0.30*math.exp(-d/1400)+0.14+0.30*NB(c[0],c[1]),0.04,0.80))   # patchy: screenshots show 20-60 % of plots built, not a solid carpet
P=lattice(us,vs,0.0,(0,0),warp(1.5)); inreg=lambda c:district(c[0],c[1])=='crest'
nb=run_lattice(P,len(us),len(vs),'crest',inreg,9.0,(17,21),(7.5,12),crest_built,lambda c:int(rng.choice([1,2,3],p=[.05,.55,.40])),
    lambda:(rng.uniform(3,5),rng.uniform(1,2),rng.uniform(2,4)),lambda c:4.0,(92,92,96),dmax=25)
print('crest blocks',nb,'bld',len(buildings)-n0,round(time.time()-t,1),'s'); t=time.time()
ORIGIN='landmark'
# ---------------- landmark buildings (large, special)
for n,k,parts,ex in LMS:
    for c,w,d,th,fl in parts:
        b=make_building(rect_quad(c,w,d,th),fl,'lm','landmark'); b['name']=n; b['lk']=k; b['col']=3
    if 'lawn' in ex:
        l=ex['lawn']; plots.append(dict(q=rect_quad((l[0],l[1]),l[2],l[3],l[4]),built=False,zone='lawn'))
        for _ in range(26): 
            ux,uy=rng.uniform(-.48,.48)*l[2],rng.uniform(-.48,.48)*l[3]; add_tree(l[0]+ux,l[1]+uy,rng.uniform(2,3.6))
ORIGIN='fieldline'
# ---------------- fields (east + around) on a skewed, warped lattice; tracks; tree lines
th=0.10; us=steps(70,210,5600); vs=steps(60,170,5200)
P=lattice(us+1400,vs-1700,th,(0,0),warp(14.0))
CROP=[(66,100,48),(88,122,58),(112,136,72),(132,128,72),(108,84,64),(172,156,112),(96,128,60),(150,120,84)]
CW=[.2,.2,.14,.12,.12,.1,.08,.04]; tracks=[]
uon=rng.random(len(us))<0.30; von=rng.random(len(vs))<0.22
for i in range(len(us)-1):
    for j in range(len(vs)-1):
        Q=[P[i,j],P[i+1,j],P[i+1,j+1],P[i,j+1]]; c=centroid(Q)
        if district(c[0],c[1])!='field' or busy(c): continue
        ang=float(rng.choice([th,th+math.pi/2])); fields.append(dict(q=sub(Q,.02,.98,.02,.98),col=pick(CW),ang=ang))
        for e in (((i,j),(i+1,j)),((i,j),(i,j+1))):
            if (uon[i] if e[1][1]==j else von[j]):          # whole lattice lines are farm tracks (continuous, they run into roads), not random single edges
                a,b=P[e[0]],P[e[1]]; tracks.append((a,b,3.4))
                if rng.random()<0.3:
                    L=sl(a,b); k=int(L/9)
                    for q in range(k):
                        f=(q+rng.uniform(0,.8))/k; off=rng.choice([-1,1])*4.5; ux,uz=(b[0]-a[0])/L,(b[1]-a[1])/L
                        if rng.random()<.85: add_tree(a[0]+ux*L*f-uz*off,a[1]+uz*L*f+ux*off,rng.uniform(2.2,4.2))
print('fields',len(fields),'tracks',len(tracks),round(time.time()-t,1),'s'); t=time.time()
# farm clusters
ORIGIN='farm'
for _ in range(60):
    for _try in range(30):
        c=(float(rng.uniform(1500,6600)),float(rng.uniform(-700,2100)))
        if district(*c)=='field' and not busy(c): break
    else: continue
    th=float(rng.uniform(0,math.pi)); 
    for k in range(int(rng.integers(4,10))):
        u,v=rng.uniform(-38,38),rng.uniform(-30,30); big=rng.random()<.3
        w,d=(rng.uniform(10,16),rng.uniform(9,13)) if not big else (rng.uniform(14,24),rng.uniform(7,10))
        ca,sa=math.cos(th),math.sin(th); cc=(c[0]+u*ca-v*sa,c[1]+u*sa+v*ca)
        make_building(rect_quad(cc,w,d,th+(0 if k%2 else .1)),1 if not big else 1,'farm','shed' if big else 'house')
    for k in range(int(rng.integers(8,18))): add_tree(c[0]+rng.normal(0,34),c[1]+rng.normal(0,28),rng.uniform(2.2,4.8))
ORIGIN='park'
# ---------------- parks (trees, paths)
paths=[]
for k,v in PK.items():
    if v['kind']!='park': continue
    pts=[tuple(p) for p in v['pts']]; xs=[p[0] for p in pts]; zs=[p[1] for p in pts]; area=0.5*abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(pts,pts[1:]+pts[:1])))
    cnt=int(area/110); got=0
    for _ in range(cnt*6):
        p=(rng.uniform(min(xs),max(xs)),rng.uniform(min(zs),max(zs)))
        if sum(1 for a,b in zip(pts,pts[1:]+pts[:1]) if (a[1]>p[1])!=(b[1]>p[1]) and p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1]+1e-9)+a[0])%2==1:
            add_tree(p[0],p[1],rng.uniform(2.6,5.8)); got+=1
            if got>=cnt: break
    cxp,czp=sum(xs)/len(xs),sum(zs)/len(zs)
    paths.append([(cxp+(p[0]-cxp)*.62,czp+(p[1]-czp)*.62) for p in pts]+[(cxp+(pts[0][0]-cxp)*.62,czp+(pts[0][1]-czp)*.62)])
ORIGIN='canalbelt'
# ---------------- canal tree belts (both banks), road avenues, channels, rail verge
NT=Noise(5,60)
for z in np.arange(BZ0,BZ1,3.5):
    cx=float(canal_x(z)); w=float(canal_w(z)); dx=float(canal_x(z+1)-canal_x(z-1))/2; nx,nz=1/math.hypot(1,dx),-dx/math.hypot(1,dx)
    for side in (-1,1):
        dens=2.8+1.8*float(NT(cx+side*40,z))
        for _ in range(int(rng.poisson(max(0.2,dens)))):
            off=w/2+float(rng.uniform(3,5))+float(rng.exponential(8)); 
            if off>w/2+34: continue
            add_tree(cx+side*off*nx,z+side*off*nz,float(np.clip(rng.lognormal(math.log(4.2),.32),2.4,8.0)))
def trees_along(pts,off,step,rlo,rhi,skip=.3,jit=2.0,both=True):
    for a,b in zip(pts,pts[1:]):
        L=sl(a,b) or 1; ux,uz=(b[0]-a[0])/L,(b[1]-a[1])/L; t_=float(rng.uniform(0,step))
        while t_<L:
            for sd in ((-1,1) if both else (1,)):
                if rng.random()>skip: 
                    o=off+float(rng.uniform(-jit,jit)); add_tree(a[0]+ux*t_-uz*o*sd,a[1]+uz*t_+ux*o*sd,float(rng.uniform(rlo,rhi)))
            t_+=step*float(rng.uniform(.75,1.3))
ORIGIN='road'
for k,n,c,pts in roads:
    if c=='highway': trees_along(pts,19.5,8,2.8,5.0,.12)
    elif c=='avenue': trees_along(pts,11.5,16,2.0,3.2,.35)
    elif c=='channel': trees_along(pts,8,18,1.8,3.4,.4,3)
    elif c=='rail': trees_along(pts,7.5,12,1.1,2.1,.35,1.5)
# ---------------- save
data=dict(buildings=buildings,plots=plots,lanes=lanes,trees=trees,fields=fields,tracks=tracks,paths=paths,roads=roads,crop=CROP,roofs=ROOFS,
          canal=[(float(canal_x(z)),float(z),float(canal_w(z))) for z in np.arange(BZ0,BZ1+1,5.0)],parks=PK,lms=[(n,k) for n,k,_,_ in LMS],bounds=(BX0,BX1,BZ0,BZ1))
pickle.dump(data,open(os.path.join(HERE,'world_v2.pkl'),'wb'))   # generated, not committed
import collections
print('TOTAL buildings',len(buildings),'plots',len(plots),'trees',len(trees),'lanes',len(lanes),'fields',len(fields),'time',round(time.time()-T0,1),'s')
print(collections.Counter(b['kind'] for b in buildings))

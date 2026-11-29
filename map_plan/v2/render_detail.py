import pickle, math, sys, json, os, numpy as np, cv2, collections
HERE=os.path.dirname(os.path.abspath(__file__))
from PIL import Image, ImageDraw
D=pickle.load(open(os.path.join(HERE,os.environ.get('WORLD_PKL','world_v2.pkl')),'rb'))
NAT=os.environ.get('ROADS','natural')=='natural'      # natural = irregular roads (width noise, wobble, gravel shoulders, flares); flat = old constant-width roads
import zlib, sys
sys.path.insert(0,HERE)
from road_spec import width_profile, median_profile
from scipy import ndimage as _ndi
from scipy.spatial import cKDTree as _KD
CAN=np.array(D['canal']); CZ,CX,CW=CAN[:,1],CAN[:,0],CAN[:,2]
CELL=200.0
def build_index(items,bbox_fn):
    ix=collections.defaultdict(list)
    for i,it in enumerate(items):
        x0,z0,x1,z1=bbox_fn(it)
        for a in range(int(x0//CELL),int(x1//CELL)+1):
            for b in range(int(z0//CELL),int(z1//CELL)+1): ix[(a,b)].append(i)
    return ix
def bq(q): xs=[p[0] for p in q]; zs=[p[1] for p in q]; return min(xs),min(zs),max(xs),max(zs)
IDX=dict(
 b=build_index(D['buildings'],lambda b:bq(b['q'])),
 p=build_index(D['plots'],lambda p:bq(p['q'])),
 t=build_index(D['trees'],lambda t:(t[0]-8,t[1]-8,t[0]+8,t[1]+8)),
 l=build_index(D['lanes'],lambda l:(min(l[0][0],l[1][0]),min(l[0][1],l[1][1]),max(l[0][0],l[1][0]),max(l[0][1],l[1][1]))),
 f=build_index(D['fields'],lambda f:bq(f['q'])),
 k=build_index(D['tracks'],lambda l:(min(l[0][0],l[1][0]),min(l[0][1],l[1][1]),max(l[0][0],l[1][0]),max(l[0][1],l[1][1]))))
def gather(name,box,pad=40):
    x0,x1,z0,z1=box; out=set()
    for a in range(int((x0-pad)//CELL),int((x1+pad)//CELL)+1):
        for b in range(int((z0-pad)//CELL),int((z1+pad)//CELL)+1): out.update(IDX[name].get((a,b),[]))
    return sorted(out)
SUN=np.array([-0.78,0.62]); SUN/=np.linalg.norm(SUN)
def _mouths():
    pts=[]
    for k,n,c,p in D['roads']:
        if c in('channel','rail','track'): continue
        P=np.array(p,float)
        for u,v in zip(P[:-1],P[1:]):
            m_=max(1,int(np.hypot(*(v-u))/4)); pts+=[u+(v-u)*i/m_ for i in range(m_+1)]
    kd=_KD(np.array(pts)); out=[]
    for a_,b_,wd,cl in D['lanes']:
        for e in (a_,b_):
            if kd.query(e)[0]<16.0: out.append((e[0],e[1],wd,cl))
    return out
MOUTHS=_mouths() if NAT else []
def _free_ends():
    """street ends that join nothing get a round turning bulb (cul-de-sac) instead of stopping as a bare line"""
    dense=[]
    for k,n,c,p in D['roads']:
        if c in('channel','rail','track'): continue
        P=np.array(p,float)
        for u,v in zip(P[:-1],P[1:]):
            m_=max(1,int(np.hypot(*(v-u))/6)); dense+=[(k,u+(v-u)*i/m_) for i in range(m_+1)]
    out=[]
    for k,n,c,p in D['roads']:
        if c!='street': continue
        for e in (p[0],p[-1]):
            near=[q for kk_,q in dense if kk_!=k and np.hypot(*(q-np.array(e)))<18]
            if not near: out.append((float(e[0]),float(e[1])))
    return out
FREE_ENDS=_free_ends() if NAT else []
def _runs(rg,total,m_on,m_off,sig=.6):
    out=[];pos=0.0;cur=rg.random()<m_on/(m_on+m_off)
    while pos<total:
        ln=float(rg.lognormal(math.log(max(m_on if cur else m_off,1))-sig*sig/2,sig))
        if cur: out.append((pos,min(total,pos+ln)))
        pos+=ln;cur=not cur
    return out
def noise(h,w,scale,seed):
    r=np.random.default_rng(seed); n=r.random((max(2,int(h/scale)+2),max(2,int(w/scale)+2))).astype(np.float32)
    return cv2.resize(n,(w,h),interpolation=cv2.INTER_CUBIC)-0.5
def render(box,mpp,out,S=2,seed=3,bar=True):
    x0,x1,z0,z1=box; W=int((x1-x0)/mpp); H=int((z1-z0)/mpp); w,h=W*S,H*S
    def T(p): return ((p[0]-x0)/mpp*S,(z1-p[1])/mpp*S)
    m=lambda L:max(1.0,L/mpp*S)           # metres -> px
    # ---- ground
    xs=np.linspace(x0,x1,W)[None,:]; zs=np.linspace(z1,z0,H)[:,None]
    cx=np.interp(zs,CZ,CX); cw=np.interp(zs,CZ,CW); dxc=xs-cx
    zone=np.full((H,W),4,np.uint8)
    zone=np.where(dxc<-(cw/2+100),1,zone); zone=np.where((dxc>=-(cw/2+100))&(dxc<=cw/2+40),0,zone)
    east=dxc>cw/2+40; zone=np.where(east&(xs<1480)&(zs<1000),2,zone)
    zone=np.where(east&(((xs>=1490)&(xs<=3480)&(zs>=-240)&(zs<=2150))|((xs>=1380)&(xs<1490)&(zs>=1000)&(zs<=2150))),3,zone)
    n1=noise(H,W,max(2,12/mpp),seed); n2=noise(H,W,max(1.5,3/mpp),seed+1); n3=np.random.default_rng(seed+2).normal(0,1,(H,W)).astype(np.float32)
    base=np.zeros((H,W,3),np.float32)
    cols={1:(96,88,76),2:(92,84,72),0:(168,148,114),4:(150,150,100)}
    for z_,c in cols.items(): base[zone==z_]=c
    scrub=np.array((62,74,54),np.float32); soil=np.array((98,88,70),np.float32)      # Crestview vacant plots: dark grey-green weeds, little bare soil
    n4=noise(H,W,max(1.2,2.2/mpp),seed+11); mix=((0.5*n1+0.9*n2+0.6*n4)>0.30)[...,None]
    cr=np.where(mix,soil,scrub); base=np.where((zone==3)[...,None],cr,base)
    base=base+(34*n1+20*n2+7*n3)[...,None]*np.array([1,1,.8],np.float32)
    im=Image.fromarray(np.clip(base,0,255).astype(np.uint8)).resize((w,h),Image.BILINEAR)
    d=ImageDraw.Draw(im,'RGBA')
    def poly(q,fill,outline=None): d.polygon([T(p) for p in q],fill=fill,outline=outline)
    def line(pts,wm,fill): 
        pp=[T(p) for p in pts]; wp=int(round(m(wm))); d.line(pp,fill=fill,width=wp,joint='curve')
        if wp>2:
            r=wp/2
            for q in (pp[0],pp[-1]): d.ellipse([q[0]-r,q[1]-r,q[0]+r,q[1]+r],fill=fill)
    # ---- fields
    rn=np.random.default_rng(seed+9)
    for i in gather('f',box,120):
        f=D['fields'][i]; c=D['crop'][f['col']]; v=int(rn.integers(-10,10)); col=tuple(int(np.clip(a+v,0,255)) for a in c)
        poly(f['q'],col+(255,))
        if mpp<1.6:   # crop rows
            q=f['q']; cxf=sum(p[0] for p in q)/4; czf=sum(p[1] for p in q)/4; ang=f['ang']; ca,sa=math.cos(ang),math.sin(ang); span=260
            for k in range(-int(span/3.4),int(span/3.4)):
                a=(cxf+(-span)*ca-k*3.4*-sa, czf+(-span)*sa+k*3.4*ca); b=(cxf+span*ca-k*3.4*-sa, czf+span*sa+k*3.4*ca)
                # clip row line to the field by drawing into a mask
            mk=Image.new('L',(w,h),0); ImageDraw.Draw(mk).polygon([T(p) for p in q],fill=255)
            rows=Image.new('RGBA',(w,h),(0,0,0,0)); rd=ImageDraw.Draw(rows)
            for k in range(-int(span/3.4),int(span/3.4)):
                a=(cxf-span*ca+k*3.4*sa, czf-span*sa-k*3.4*ca); b=(cxf+span*ca+k*3.4*sa, czf+span*sa-k*3.4*ca)
                rd.line([T(a),T(b)],fill=(40,30,20,34),width=max(1,int(m(.6))))
            im.paste(rows,(0,0),Image.composite(rows.split()[3],Image.new('L',(w,h),0),mk)); d=ImageDraw.Draw(im,'RGBA')
    for i in gather('k',box,60):
        a,b,wd=D['tracks'][i]; line([a,b],wd,(186,162,120,255))
    # ---- canal
    zc=np.arange(z0-60,z1+60,8.0); cxz=np.interp(zc,CZ,CX); cwz=np.interp(zc,CZ,CW)
    def band(o): return [(cxz[i]+o*cwz[i]/2,zc[i]) for i in range(len(zc))]
    poly(band(-1.0)[:]+[(cxz[i]+1.0*cwz[i]/2+0,zc[i]) for i in range(len(zc))][::-1],(0,0,0,0))
    bank=[(cxz[i]-cwz[i]/2-4,zc[i]) for i in range(len(zc))]+[(cxz[i]+cwz[i]/2+4,zc[i]) for i in range(len(zc))][::-1]; poly(bank,(146,128,100,255))   # narrow bank: the originals show trees/houses right at the water
    for sd in (-1,1): line([(cxz[i]+sd*(cwz[i]/2+6.5),zc[i]) for i in range(len(zc))],2.2,(176,152,114,255))
    water=[(cxz[i]-cwz[i]/2,zc[i]) for i in range(len(zc))]+[(cxz[i]+cwz[i]/2,zc[i]) for i in range(len(zc))][::-1]; poly(water,(128,115,106,255))
    for k in range(int(40*(z1-z0)/400+10)):
        zi=int(rn.integers(0,len(zc))); off=rn.uniform(-.45,.45); L=int(rn.integers(3,10))
        pts=[(cxz[min(len(zc)-1,zi+q)]+off*cwz[min(len(zc)-1,zi+q)],zc[min(len(zc)-1,zi+q)]) for q in range(L)]
        line(pts,rn.uniform(.8,2.2),(142,128,118,70) if rn.random()<.5 else (112,100,92,70))
    # ---- lanes
    LC={(125,115,102):(122,113,100),(118,106,90):(118,108,94),(92,92,96):(92,92,96)}
    for i in gather('l',box,30):
        a,b,wd,cl=D['lanes'][i]; 
        if cl==(92,92,96): line([a,b],wd+2.5,(176,170,154,255)); line([a,b],wd,(146,144,138,255))      # Crestview streets are pale concrete in the screenshots
        else: line([a,b],wd,(84,78,70,255) if cl[0]<130 else LC.get(cl,cl)+(255,))
    # ---- parks / ponds
    for k,v in D['parks'].items():
        q=[tuple(p) for p in v['pts']]
        if v['kind']=='park': poly(q,(94,120,70,255),(70,95,52,255))
        elif v['kind']=='water': poly(q,(62,72,80,255),(150,140,110,255))
        elif v['kind']=='ring': d.line([T(p) for p in q]+[T(q[0])],fill=(176,170,154,255),width=int(m(11.5))); d.line([T(p) for p in q]+[T(q[0])],fill=(146,144,138,255),width=int(m(9)))
    for pth in D['paths']: d.line([T(p) for p in pth],fill=(214,204,180,255),width=int(m(2.6)),joint='curve')
    # ---- plots (vacant ground, walls)
    for i in gather('p',box,20):
        p=D['plots'][i]
        if p['zone']=='lawn': poly(p['q'],(98,126,72,255)); continue
        if p['zone']=='crest':
            if p['built']: poly(p['q'],(122,112,92,235))
            elif p.get('plow'): poly(p['q'],(112,88,66,255))
            d.line([T(q) for q in p['q']]+[T(p['q'][0])],fill=(176,168,150,150 if p['built'] else 55),width=max(1,int(m(.4))))
        elif p['built']: poly(p['q'],(104,96,82,255))
    # ---- junction flares: a lane mouth widens where it meets the road (drawn before the asphalt so the road covers the overlap)
    if NAT:
        for (mx,mz,mw,mc) in MOUTHS:
            if not(x0-20<mx<x1+20 and z0-20<mz<z1+20): continue
            q=T((mx,mz)); rr=m(mw*0.85); col_=(146,144,138,255) if mc==(92,92,96) else ((84,78,70,255) if mc[0]<130 else mc+(255,))
            d.ellipse([q[0]-rr,q[1]-rr,q[0]+rr,q[1]+rr],fill=col_)
    def natural_road(k,c,pts,wd,col):
        rg=np.random.default_rng(zlib.crc32(k.encode())+seed)
        P=np.array(pts,float)
        if P[:,0].max()<x0-60 or P[:,0].min()>x1+60 or P[:,1].max()<z0-60 or P[:,1].min()>z1+60: return
        cum=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; n=max(3,int(cum[-1]/5)+1); s_=np.linspace(0,cum[-1],n)
        X=np.interp(s_,cum,P[:,0]); Z=np.interp(s_,cum,P[:,1]); kk=5
        Xs=_ndi.uniform_filter1d(X,2*kk+1,mode='nearest'); Zs=_ndi.uniform_filter1d(Z,2*kk+1,mode='nearest')
        tx=np.gradient(Xs); tz=np.gradient(Zs); q_=np.hypot(tx,tz)+1e-9; nx=-tz/q_; nz=tx/q_
        ph=rg.uniform(0,6.28,6); wn=.6*np.sin(s_/37+ph[0])+.4*np.sin(s_/11+ph[1]); cw=.6*np.sin(s_/53+ph[2])+.4*np.sin(s_/17+ph[3])
        hi=(c=='highway'); cx_=X+nx*cw*(0 if hi else .55); cz_=Z+nz*cw*(0 if hi else .55)
        wprof=np.interp(s_,cum,width_profile(k,c,pts)); mprof=np.interp(s_,cum,median_profile(k,c,pts)); hw=wprof/2*(1+(.035 if hi else .07)*wn)
        if float(np.mean(P[:,0]))>1400: col=(142,140,134) if c=='street' else (134,132,126)          # Crestview roads are pale concrete/dusty asphalt, not dark
        def strip_(i0,i1,side,o1,o2,fill):
            i0=max(0,i0); i1=min(n-1,i1)
            if i1-i0<1: return
            o1_=o1[i0:i1+1] if hasattr(o1,'__len__') else np.full(i1-i0+1,o1); o2_=o2[i0:i1+1] if hasattr(o2,'__len__') else np.full(i1-i0+1,o2)
            A=[(cx_[i]+nx[i]*side*o1_[i-i0],cz_[i]+nz[i]*side*o1_[i-i0]) for i in range(i0,i1+1)]
            B=[(cx_[i]+nx[i]*side*o2_[i-i0],cz_[i]+nz[i]*side*o2_[i-i0]) for i in range(i0,i1+1)]
            d.polygon([T(p) for p in A+B[::-1]],fill=fill)
        for side in (-1,1):
            shw=2.25+.5*(.5*np.sin(s_/29+ph[4])+.5*np.sin(s_/9+ph[5]))
            strip_(0,n-1,side,hw-.3,hw+shw,(168,162,148,255))                                  # dust / compacted shoulder
            for a_,b_ in _runs(rg,cum[-1],70,45):                                            # pale gravel or darker dirt patches
                g=(190,174,142,255) if rg.random()<.65 else (146,134,110,255); w1=float(rg.uniform(1.2,2.2))
                strip_(int(a_/5),int(b_/5),side,hw+.2,hw+.2+w1,g)
            if c in('avenue','highway') and k not in('MKT','MKT2'):
                for a_,b_ in _runs(rg,cum[-1],110 if c=='avenue' else 60,100 if c=='avenue' else 260):   # footpath, not everywhere
                    strip_(int(a_/5),int(b_/5),side,hw+.35,hw+1.95,(208,200,178,255))
        A=[(cx_[i]-nx[i]*hw[i],cz_[i]-nz[i]*hw[i]) for i in range(n)]; B=[(cx_[i]+nx[i]*hw[i],cz_[i]+nz[i]*hw[i]) for i in range(n)]
        d.polygon([T(p) for p in A+B[::-1]],fill=col+(255,))
        for sg in (-1,1): strip_(0,n-1,sg,0.0,0.14+0.0*hw,(228,226,212,200))               # centre line
        if mprof.max()>0.5:                                                                   # median: kerb + planted strip (trees are added by roadside_trees.py)
            mk=lambda o:[(cx_[i]+nx[i]*o*mprof[i]/2,cz_[i]+nz[i]*o*mprof[i]/2) for i in range(n)]
            d.polygon([T(p) for p in mk(-1)+mk(1)[::-1]],fill=(176,170,156,255) if mprof.max()>3 else (72,72,76,255))
            if mprof.max()>3:
                mg=lambda o:[(cx_[i]+nx[i]*o*(mprof[i]/2-.55),cz_[i]+nz[i]*o*(mprof[i]/2-.55)) for i in range(n)]
                d.polygon([T(p) for p in mg(-1)+mg(1)[::-1]],fill=(84,98,68,255))
        for i in range(0,n-3,12):                                                             # repair patches
            if rg.random()<.30:
                L_=int(rg.integers(1,3)); f=float(rg.uniform(.35,.9)); o=float(rg.uniform(-1,1))*hw[i]*(1-f)
                a1=[(cx_[j]+nx[j]*(o-f*hw[j]),cz_[j]+nz[j]*(o-f*hw[j])) for j in range(i,min(n,i+L_+1))]; b1=[(cx_[j]+nx[j]*(o+f*hw[j]),cz_[j]+nz[j]*(o+f*hw[j])) for j in range(i,min(n,i+L_+1))]
                sh_=-12 if rg.random()<.6 else 10; d.polygon([T(p) for p in a1+b1[::-1]],fill=tuple(int(np.clip(v+sh_,0,255)) for v in col)+(120,))
    if NAT:
        for (ex,ez) in FREE_ENDS:
            if not(x0-20<ex<x1+20 and z0-20<ez<z1+20): continue
            q=T((ex,ez)); rb=m(7.5); d.ellipse([q[0]-rb-m(2.2),q[1]-rb-m(2.2),q[0]+rb+m(2.2),q[1]+rb+m(2.2)],fill=(168,162,148,255)); d.ellipse([q[0]-rb,q[1]-rb,q[0]+rb,q[1]+rb],fill=(142,140,134,255))
    # ---- major roads
    STY={'highway':(30,(96,96,100)),'avenue':(13,(104,104,108)),'street':(8.5,(112,112,116)),'track':(5,(176,152,112))}
    for k,n,c,pts in D['roads']:
        if c=='channel': line(pts,9,(120,126,118,255)); line(pts,4.5,(104,112,114,255)); continue
        if c=='rail':
            line(pts,9,(120,114,104,255)); line(pts,6.5,(142,136,126,255)); continue
        if k in('MKT','MKT2'): line(pts,11,(196,174,134,255)); line(pts,7,(186,162,120,255)); continue
        wd,col=STY[c]
        if NAT: natural_road(k,c,pts,wd,col)
        else:
            line(pts,wd+4.5,(168,162,148,255)); line(pts,wd,col+(255,))
        if c in('highway',) and not NAT: 
            line(pts,3.2,(78,84,60,255)); line(pts,.35,(238,236,224,255))
    for k,n,c,pts in D['roads']:
        if c=='rail':
            for sd in (-.75,.75):
                pp=[]; 
                for a,b in zip(pts,pts[1:]):
                    L=math.hypot(b[0]-a[0],b[1]-a[1]) or 1; ux,uz=(b[0]-a[0])/L,(b[1]-a[1])/L
                    pp+= [(a[0]-uz*sd,a[1]+ux*sd),(b[0]-uz*sd,b[1]+ux*sd)]
                d.line([T(p) for p in pp],fill=(60,58,56,255),width=max(1,int(m(.35))))
    for nm,x,z,ang,L,W_ in [('overpass',64,11,0.146,26,14),('bridge',892,162,-0.55,60,16)]:
        ca,sa=math.cos(ang),math.sin(ang); c=(x,z)
        q=[(c[0]+u*ca-v*sa,c[1]+u*sa+v*ca) for u,v in ((-L/2,-W_/2),(L/2,-W_/2),(L/2,W_/2),(-L/2,W_/2))]
        poly(q,(104,104,108,255),(176,172,162,255))
    # ---- shadows
    sh=Image.new('RGBA',(w,h),(0,0,0,0)); sd_=ImageDraw.Draw(sh)
    for i in gather('t',box,10):
        x,z,r,kind,s=D['trees'][i][:5]; ht=(2.2+1.4*r) if kind!='bush' else 0.8+0.5*r
        c=(x+SUN[0]*ht*.8,z+SUN[1]*ht*.8); q=T(c); rr=m(r)*(1.0 if kind!='bush' else .9)
        sd_.ellipse([q[0]-rr,q[1]-rr,q[0]+rr,q[1]+rr],fill=(8,12,6,110))
    bl=[D['buildings'][i] for i in gather('b',box,40)]
    for b in bl:
        q=b['q']; v=(SUN[0]*b['h']*1.0,SUN[1]*b['h']*1.0); q2=[(p[0]+v[0],p[1]+v[1]) for p in q]
        for k in range(4):
            a,c_=q[k],q[(k+1)%4]; sd_.polygon([T(a),T(c_),T(q2[(k+1)%4]),T(q2[k])],fill=(6,6,8,150))
        sd_.polygon([T(p) for p in q2],fill=(6,6,8,150))
    im.paste(sh,(0,0),sh); d=ImageDraw.Draw(im,'RGBA')
    # ---- roofs
    ROOF=D['roofs']; ROOFC=[(214,208,194),(196,186,168),(226,222,212),(180,170,150),(160,150,136),(205,198,182)]; rb=np.random.default_rng(seed+5)
    for b in bl:
        q=b['q']; base=np.array(ROOFC[b['col']%6] if b.get('zone')=='crest' else ROOF[b['col']],float); k=1+rb.uniform(-.07,.07)+0.012*b['fl']
        col=tuple(int(np.clip(c*k,0,255)) for c in base)
        if b['kind']=='shed': col=(150,150,148) if rb.random()<.6 else (122,138,152)
        poly(q,col+(255,),tuple(int(c*.62) for c in col)+(255,))
        if rb.random()<.6 and b['kind']!='landmark':
            s0=rb.uniform(0,.6); t0=rb.uniform(0,.6); poly(sub_(q,s0,s0+rb.uniform(.2,.5),t0,t0+rb.uniform(.2,.5)),(30,26,22,int(rb.integers(25,60))))
        for f in b['feat']:
            if f[0]=='mumty':
                v=(SUN[0]*2.2,SUN[1]*2.2); poly([(p[0]+v[0],p[1]+v[1]) for p in f[1]],(6,6,8,110)); poly(f[1],tuple(min(255,c+14) for c in col)+(255,),tuple(int(c*.7) for c in col)+(255,))
            elif f[0]=='tank':
                c_=T(f[1]); r=m(f[2]); d.ellipse([c_[0]-r,c_[1]-r,c_[0]+r,c_[1]+r],fill=(26,30,38,255)); d.ellipse([c_[0]-r*.45,c_[1]-r*.5,c_[0]-r*.05,c_[1]-r*.1],fill=(90,100,112,200))
            elif f[0]=='solar':
                poly(f[1],(34,48,74,255),(150,160,170,255)); q_=f[1]
                for u in (.33,.66): d.line([T(bil_(q_,u,0)),T(bil_(q_,u,1))],fill=(92,110,142,255),width=max(1,int(m(.12))))
                d.line([T(bil_(q_,0,.5)),T(bil_(q_,1,.5))],fill=(92,110,142,255),width=max(1,int(m(.12))))
            elif f[0]=='clutter': poly(f[1],(88,84,78,255) if f[2] else (204,198,186,255))
    # ---- vehicles on the highways
    rv=np.random.default_rng(seed+7); VC=[(226,226,222),(180,184,190),(40,42,48),(150,60,54),(70,92,128),(176,160,96),(96,100,104),(214,214,208)]
    for k,n,c,pts in D['roads']:
        if c!='highway' or mpp>1.2: continue
        for a,b in zip(pts,pts[1:]):
            L=math.hypot(b[0]-a[0],b[1]-a[1]) or 1; ux,uz=(b[0]-a[0])/L,(b[1]-a[1])/L; t_=float(rv.uniform(0,10))
            if max(a[0],b[0])<x0-30 or min(a[0],b[0])>x1+30 or max(a[1],b[1])<z0-30 or min(a[1],b[1])>z1+30: continue
            while t_<L:
                w_=float(width_profile(k,c,[a])[0]); lane=float(rv.choice([-w_*.25,w_*.25] if w_<12 else ([-w_*.31,-w_*.14,w_*.14,w_*.31] if w_<20 else [-w_*.36,-w_*.25,-w_*.14,w_*.14,w_*.25,w_*.36]))); p=(a[0]+ux*t_-uz*lane,a[1]+uz*t_+ux*lane); ln=float(rv.choice([4.2,4.6,5.0,9.0])) 
                q=[(p[0]+ux*u-uz*v,p[1]+uz*u+ux*v) for u,v in ((-ln/2,-.95),(ln/2,-.95),(ln/2,.95),(-ln/2,.95))]
                qs=[(pp[0]+SUN[0]*1.2,pp[1]+SUN[1]*1.2) for pp in q]; poly(qs,(0,0,0,110)); poly(q,VC[int(rv.integers(0,len(VC)))]+(255,))
                t_+=float(rv.uniform(7,26))
    # ---- crowns
    cols=[((28,48,30),(44,70,40)),((36,58,34),(56,82,44)),((44,66,36),(68,92,50))]; bcol=((52,66,40),(76,92,54))
    tr=[D['trees'][i] for i in gather('t',box,10)]; rt=np.random.default_rng(seed+6)
    for x,z,r,kind,s,*_ in tr:
        c=T((x,z)); rr=m(r)
        dk,lt=(bcol if kind=='bush' else cols[int(s*3)%3])
        nv=9 if rr>3 else 6; ang0=rt.uniform(0,6.28)
        d.polygon([(c[0]+math.cos(ang0+k*6.283/nv)*rr*rt.uniform(.78,1.14),c[1]+math.sin(ang0+k*6.283/nv)*rr*rt.uniform(.78,1.14)) for k in range(nv)],fill=dk+(255,))
        if rr>3:
            for _ in range(4):
                ox,oy=rt.uniform(-.45,.45,2)*rr; r2=rr*rt.uniform(.45,.65)
                d.ellipse([c[0]+ox-r2,c[1]+oy-r2,c[0]+ox+r2,c[1]+oy+r2],fill=tuple(int(a+(b_-a)*rt.uniform(0,.8)) for a,b_ in zip(dk,lt))+(255,))
            r3=rr*.35; d.ellipse([c[0]+rr*.12-r3,c[1]-rr*.28-r3,c[0]+rr*.12+r3,c[1]-rr*.28+r3],fill=tuple(min(255,a+34) for a in lt)+(150,))
    im=im.resize((W,H),Image.LANCZOS)
    if bar:
        dd=ImageDraw.Draw(im); L=100 if mpp<1 else 500; px=L/mpp; dd.rectangle([8,H-22,8+px,H-18],fill=(255,255,255)); dd.text((8,H-36),f'{L} m',fill=(255,255,255))
    im.save(out); return im
def sub_(Q,s0,s1,t0,t1): return [bil_(Q,s0,t0),bil_(Q,s1,t0),bil_(Q,s1,t1),bil_(Q,s0,t1)]
def bil_(Q,s,t):
    (x0,z0),(x1,z1),(x2,z2),(x3,z3)=Q
    return ((1-s)*(1-t)*x0+s*(1-t)*x1+s*t*x2+(1-s)*t*x3,(1-s)*(1-t)*z0+s*(1-t)*z1+s*t*z2+(1-s)*t*z3)
if __name__=='__main__':
    import time; t=time.time()
    which=sys.argv[1] if len(sys.argv)>1 else 'deliver'
    if which=='boxes':
        spec=json.load(open(sys.argv[2])); outdir=sys.argv[3]; os.makedirs(outdir,exist_ok=True)
        for nm,bx,mp in spec: render(tuple(bx),mp,os.path.join(outdir,nm+'.png'),S=2,bar=False); print(nm,round(time.time()-t,1),'s')
        sys.exit(0)
    if which=='deliver':
        render((-450,6700,-760,2250),3.0,os.path.join(HERE,'overview.png'),S=1,bar=True)
        for nm,bx,mp in [('west_highway',(-200,500,-160,290),0.7),('canal_old',(780,1480,-260,190),0.7),('crest_oval',(1750,2450,-40,410),0.7),('crest_boulevard',(2050,2750,1180,1630),0.7),('fields_farm',(3800,4700,600,1200),1.0)]:
            render(bx,mp,os.path.join(HERE,f'detail_{nm}.png'),S=2); print(nm,round(time.time()-t,1),'s')

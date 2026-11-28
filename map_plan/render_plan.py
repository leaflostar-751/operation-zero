import json, math, random, numpy as np, sys
from PIL import Image, ImageDraw, ImageFont
from scipy.interpolate import PchipInterpolator
import os
HERE=os.path.dirname(os.path.abspath(__file__))
F=json.load(open(os.path.join(HERE,'skeleton.json'))); R=F['roads']; PK=F['parks']; LM=F['landmarks']
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'; FB='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
# ---- canal centreline comes from skeleton.json (fitted from the water colour in 4 screenshots + extension)
CL=[tuple(p) for p in F['canal']['centreline']]
CL=sorted(CL,key=lambda p:p[1]); cz=np.array([p[1] for p in CL]); cx=np.array([p[0] for p in CL])
xc=PchipInterpolator(cz,cx)
CANAL_W=F['canal']['width']
def canal_x(z): return float(xc(min(max(z,cz[0]),cz[-1])))
BX0,BX1,BZ0,BZ1=-450,6700,-760,2250
def build(res,box=None,out='plan_full.png',label_scale=1.0):
    x0,x1,z0,z1=box or (BX0,BX1,BZ0,BZ1)
    Wd=int((x1-x0)/res); Ht=int((z1-z0)/res)
    S=2  # supersample
    im=Image.new('RGB',(Wd*S,Ht*S),(150,168,112)); d=ImageDraw.Draw(im,'RGBA')
    def T(p): return ((p[0]-x0)/res*S,(z1-p[1])/res*S)
    def poly(pts,fill=None,outline=None,width=1): d.polygon([T(p) for p in pts],fill=fill,outline=outline)
    def line(pts,w_m,fill,min_px=1.0):
        pp=[T(p) for p in pts]; wpx=max(min_px,w_m/res*S)
        d.line(pp,fill=fill,width=int(round(wpx)),joint='curve')
        r=wpx/2
        for q in (pp[0],pp[-1]): d.ellipse([q[0]-r,q[1]-r,q[0]+r,q[1]+r],fill=fill)
    # ---- districts tint (raster-like polygons)
    z_a,z_b=BZ0,BZ1
    def ctr(z0_,z1_,n=40): return [(canal_x(z),z) for z in np.linspace(z0_,z1_,n)]
    west=[(BX0,BZ0)]+[(canal_x(z)-60,z) for z in np.linspace(BZ0,BZ1,60)]+[(BX0,BZ1)]
    poly(west,fill=(176,160,128))                                # West Quarter (dense)
    oq=[(canal_x(z)+60,z) for z in np.linspace(BZ0,1000,40)]+[(1490,1000),(1490,BZ0)]
    poly(oq,fill=(170,150,120))                                   # Old Quarter (very dense)
    poly([(1490,-260),(3480,-260),(3480,2150),(1380,2150),(1380,1000),(1490,1000)],fill=(165,175,125))  # Crestview Estates
    poly([(3480,-260),(BX1,-260),(BX1,BZ1),(3480,BZ1)],fill=(150,170,105))
    # fields (east + north of estates), seeded
    rnd=random.Random(7)
    cols=[(110,150,70),(125,160,80),(160,150,90),(140,120,80),(95,135,65),(175,165,105),(120,140,75)]
    def fields(xa,xb,za,zb,minw=60,maxw=190):
        z=za
        while z<zb:
            hh=rnd.uniform(minw,maxw); x=xa
            while x<xb:
                ww=rnd.uniform(minw,maxw)
                poly([(x+3,z+3),(x+ww-3,z+3),(x+ww-3,z+hh-3),(x+3,z+hh-3)],fill=rnd.choice(cols)+(255,))
                x+=ww
            z+=hh
    fields(3520,BX1,-240,2150,90,260)
    # ---- canal + tree belts
    cl=ctr(BZ0,BZ1,120)
    def off(pts,o):
        out=[]
        for i,p in enumerate(pts):
            a=pts[max(i-1,0)]; b=pts[min(i+1,len(pts)-1)]; dx,dz=b[0]-a[0],b[1]-a[1]; L=math.hypot(dx,dz) or 1
            out.append((p[0]-dz/L*o,p[1]+dx/L*o))
        return out
    for o in (-1,1):
        line(off(cl,o*(CANAL_W/2+16)),26,(52,100,52,255))        # tree belt
    line(cl,CANAL_W+12,(190,170,130,255))                           # bank / embankment
    line(cl,CANAL_W,(112,128,150,255))                              # water

    # ---- occupancy mask (1x) so houses never sit on water / major roads / parks
    occ=Image.new('L',(Wd,Ht),0); od=ImageDraw.Draw(occ)
    Tm=lambda p:((p[0]-x0)/res,(z1-p[1])/res)
    def occ_line(pts,w_m): od.line([Tm(p) for p in pts],fill=255,width=max(1,int(round(w_m/res))),joint='curve')
    occ_line(cl,CANAL_W+70,)
    for k,v in PK.items():
        if v['kind'] in ('park','water','field'): od.polygon([Tm(p) for p in v['pts']],fill=255)
    Hh=R['H1']['pts']+[(canal_x(z)-CANAL_W/2-70,z) for z in np.linspace(300,2200,60)]
    occ_line(Hh,44)
    for k,v in R.items():
        if v['cls'] in ('avenue','street','highway') and k!='H1': occ_line(v['pts'],{'highway':40,'avenue':22,'street':14}[v['cls']])
        if v['cls']=='channel': occ_line(v['pts'],16)
    occA=np.array(occ)
    def busy(p):
        px,pz=int((p[0]-x0)/res),int((z1-p[1])/res)
        return px<0 or pz<0 or px>=Wd or pz>=Ht or occA[pz,px]>0
    def populate(inreg,box,theta,dx,dz,lane,lane_col,ground,hs,pitch,dens,roofs,seed):
        rn=random.Random(seed); ca,sa=math.cos(theta),math.sin(theta)
        def rot(u,v): return (u*ca-v*sa, u*sa+v*ca)
        bx0,bx1,bz0,bz1=box; ext=max(bx1-bx0,bz1-bz0)*1.5; cxm=(bx0+bx1)/2; czm=(bz0+bz1)/2
        # lane background
        reg=[(bx0,bz0),(bx1,bz0),(bx1,bz1),(bx0,bz1)]
        nu=int(ext/dx)+1; nv=int(ext/dz)+1
        for iu in range(-nu,nu):
            for iv in range(-nv,nv):
                u0=iu*dx; v0=iv*dz
                c=rot(u0+dx/2,v0+dz/2); c=(c[0]+cxm,c[1]+czm)
                if not (bx0<=c[0]<=bx1 and bz0<=c[1]<=bz1) or not inreg(c) or busy(c): continue
                quad=[rot(u0,v0),rot(u0+dx,v0),rot(u0+dx,v0+dz),rot(u0,v0+dz)]
                quad=[(q[0]+cxm,q[1]+czm) for q in quad]
                poly(quad,fill=lane_col)
        for iu in range(-nu,nu):
            for iv in range(-nv,nv):
                u0=iu*dx; v0=iv*dz
                c=rot(u0+dx/2,v0+dz/2); c=(c[0]+cxm,c[1]+czm)
                if not (bx0<=c[0]<=bx1 and bz0<=c[1]<=bz1) or not inreg(c) or busy(c): continue
                bl=[rot(u0+lane/2,v0+lane/2),rot(u0+dx-lane/2,v0+lane/2),rot(u0+dx-lane/2,v0+dz-lane/2),rot(u0+lane/2,v0+dz-lane/2)]
                poly([(q[0]+cxm,q[1]+czm) for q in bl],fill=ground)
                uu=u0+lane/2+1
                while uu+hs[0]<u0+dx-lane/2:
                    vv=v0+lane/2+1
                    while vv+hs[1]<v0+dz-lane/2:
                        if rn.random()<dens:
                            w_=hs[0]*rn.uniform(.7,1); d_=hs[1]*rn.uniform(.7,1)
                            q=[rot(uu,vv),rot(uu+w_,vv),rot(uu+w_,vv+d_),rot(uu,vv+d_)]
                            q=[(a+cxm,b+czm) for a,b in q]
                            if not busy(((q[0][0]+q[2][0])/2,(q[0][1]+q[2][1])/2)): poly(q,fill=rn.choice(roofs))
                        vv+=pitch[1]
                    uu+=pitch[0]
    wq=lambda p:p[0]<canal_x(p[1])-CANAL_W/2-95
    oqf=lambda p:(canal_x(p[1])+CANAL_W/2+25<p[0]<1480) and p[1]<1000
    est=lambda p:(1490<p[0]<3470 and -240<p[1]<2150) or (1380<p[0]<1490 and 1000<p[1]<2150)
    populate(wq,(BX0,canal_x(0)-30,BZ0,BZ1),0.0,76,66,6,(150,140,118),(128,116,92),(13,11),(16,13),0.78,[(186,176,160),(172,152,132),(200,190,170),(150,142,132),(205,170,140)],11)
    populate(oqf,(canal_x(-760)+40,1480,BZ0,1000),math.radians(-24),48,40,4,(140,124,98),(112,98,78),(10,9),(12,11),0.9,[(180,168,150),(165,150,130),(150,140,128),(190,175,150)],12)
    populate(est,(1380,3470,-240,2150),0.0,112,64,9,(104,104,108),(162,170,118),(8,15),(11,19),0.42,[(228,222,205),(215,205,185),(235,228,210),(200,185,160)],13)
    # ---- areas
    for k,v in PK.items():
        if v['kind']=='park': poly(v['pts'],fill=(70,130,70,255),outline=(40,90,40))
        elif v['kind']=='water': poly(v['pts'],fill=(60,80,110,255))
        elif v['kind']=='field': poly(v['pts'],fill=(80,140,70,255))
        elif v['kind']=='ring': d.line([T(p) for p in v['pts']]+[T(v['pts'][0])],fill=(95,95,100,255),width=int(10/res*S))
    # ---- channels / tracks / rail
    for k,v in R.items():
        if v['cls']=='channel': line(v['pts'],10,(90,130,175,255),1.5)
        if v['cls']=='track': line(v['pts'],5,(170,150,110,255),1)
    CLS={'highway':(30,(60,60,66,255),(225,225,225,255)),'avenue':(14,(78,78,84,255),None),'street':(9,(96,96,102,255),None)}
    for k,v in R.items():
        if v['cls']=='rail':
            pp=[T(p) for p in v['pts']]; d.line(pp,fill=(40,40,40,255),width=int(7/res*S)); d.line(pp,fill=(220,220,220,255),width=max(1,int(2/res*S)))
    # highway: ring highway extension north along canal west bank
    H=R['H1']['pts']
    hw=[p for p in H]
    ext=[(canal_x(z)-CANAL_W/2-70,z) for z in np.linspace(300,2200,60)]
    hw=hw+ext
    # tree verge north side of highway
    R2=dict(R); R2['H1']=dict(R['H1'],pts=hw)
    for k,v in R2.items():
        if v['cls'] in CLS:
            w_m,fill,cen=CLS[v['cls']]; line(v['pts'],w_m+4,(35,35,38,255)); line(v['pts'],w_m,fill)
            if cen: line(v['pts'],1.2,(235,235,235,255),1)
    # bridge marks
    for nm,kd,p in LM:
        if kd=='bridge': q=T(p); r=14/res*S; d.rectangle([q[0]-r,q[1]-r*0.6,q[0]+r,q[1]+r*0.6],fill=(210,190,120,255),outline=(60,50,30,255))

    rt=random.Random(5)
    def trees_along(pts,off_m,step,col=(46,110,46,255),r=2.6):
        acc=0; 
        for a,b in zip(pts,pts[1:]):
            L=math.hypot(b[0]-a[0],b[1]-a[1]) or 1; ux,uz=(b[0]-a[0])/L,(b[1]-a[1])/L
            t=0
            while t<L:
                for sd in (-1,1):
                    p=(a[0]+ux*t-uz*off_m*sd,a[1]+uz*t+ux*off_m*sd)
                    q=T(p); rr=r/res*S*rt.uniform(.8,1.2); d.ellipse([q[0]-rr,q[1]-rr,q[0]+rr,q[1]+rr],fill=col)
                t+=step
    for k,v in R2.items():
        if v['cls']=='highway': trees_along(v['pts'],19,14)
        elif v['cls']=='avenue': trees_along(v['pts'],11,18,r=2.2)
    trees_along(cl,CANAL_W/2+14,10,r=3.4)
    for k,v in PK.items():
        if v['kind']=='park':
            xs_=[p[0] for p in v['pts']]; zs_=[p[1] for p in v['pts']]
            for _ in range(int(len(v['pts'])*14)):
                p=(rt.uniform(min(xs_),max(xs_)),rt.uniform(min(zs_),max(zs_)))
                if sum(1 for a,b in zip(v['pts'],v['pts'][1:]+v['pts'][:1]) if (a[1]>p[1])!=(b[1]>p[1]) and p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1]+1e-9)+a[0])%2==1:
                    q=T(p); rr=3.4/res*S; d.ellipse([q[0]-rr,q[1]-rr,q[0]+rr,q[1]+rr],fill=(34,96,40,255))
    # ---- labels
    fs=lambda px: ImageFont.truetype(FONT,int(px*label_scale*S))
    fb=lambda px: ImageFont.truetype(FB,int(px*label_scale*S))
    def text(p,t,f,fill=(20,20,20,255),halo=True,anchor='mm'):
        q=T(p)
        if halo:
            for dx in (-1,1):
                for dy in (-1,1): d.text((q[0]+dx*S,q[1]+dy*S),t,font=f,fill=(255,255,255,220),anchor=anchor)
        d.text(q,t,font=f,fill=fill,anchor=anchor)
    text((-120,1700),'WEST QUARTER',fb(13),(70,50,30,255))
    text((-120,-560),'WEST QUARTER (dense blocks)',fs(10),(70,50,30,255))
    text((1150,-560),'OLD QUARTER (lanes 2-5 m)',fb(11),(70,45,25,255))
    text((2500,1900),'CRESTVIEW ESTATES (villa plots 5/10 marla)',fb(13),(55,70,35,255))
    text((5100,1300),'HARVEST FIELDS',fb(15),(40,70,30,255))
    text((canal_x(300)+8,300),'REDWATER CANAL',fb(10),(255,255,255,255),halo=False)
    for k,t,p in [('H1','RING HIGHWAY',(150,-30)),('B1','CRESTVIEW BOULEVARD',(2050,1385)),('MKT','Market Road',(1125,-60)),('OV','Oval Avenue',(1952,330)),('AC','Alder Channel',(3980,300)),('RC1','Reed Channel',(1020,-170)),('RAIL','Rail Line',(40,-400))]:
        text(p,t,fb(9),(20,20,20,255))
    for k,v in PK.items():
        if v['name']:
            cxp=sum(p[0] for p in v['pts'])/len(v['pts']); czp=sum(p[1] for p in v['pts'])/len(v['pts'])
            text((cxp,czp),v['name'],fs(9),(255,255,255,255) if v['kind']!='field' else (0,0,0,255),halo=False)
    for nm,kd,p in LM:
        q=T(p); r=5*S; d.ellipse([q[0]-r,q[1]-r,q[0]+r,q[1]+r],fill=(220,60,50,255),outline=(255,255,255,255),width=S)
        text((p[0],p[1]+22),nm,fs(9),(120,20,20,255),anchor='mt')
    # ---- grid 500 m
    gx=math.ceil(x0/500)*500
    while gx<=x1:
        d.line([T((gx,z0)),T((gx,z1))],fill=(255,255,255,70),width=1); text((gx,z1-18),str(int(gx)),fs(8),(30,30,30,255),anchor='mt'); gx+=500
    gz=math.ceil(z0/500)*500
    while gz<=z1:
        d.line([T((x0,gz)),T((x1,gz))],fill=(255,255,255,70),width=1); text((x0+6,gz),str(int(gz)),fs(8),(30,30,30,255),anchor='lm'); gz+=500
    # scale bar + north
    sb=T((x0+60,z0+70)); sb2=T((x0+60+1000,z0+70)); d.line([sb,sb2],fill=(0,0,0,255),width=3*S); text((x0+560,z0+100),'1 km',fb(10),(0,0,0,255))
    text((x1-80,z1-110),'N',fb(18),(0,0,0,255)); d.polygon([T((x1-80,z1-60)),T((x1-100,z1-130)),T((x1-60,z1-130))],fill=(0,0,0,255))
    im=im.resize((Wd,Ht),Image.LANCZOS); im.save(out)
    return im
if __name__=='__main__':
    out=sys.argv[1] if len(sys.argv)>1 else os.path.join(HERE,'plan_full.png')
    build(3.0,out=out)
    print('ok')

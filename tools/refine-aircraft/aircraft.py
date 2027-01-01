"""Rebuild the game's aircraft meshes from their source GLBs and repair smeared paint.

  python3 aircraft.py angel|voodoo|vulcan|corsair SOURCE.glb OUTPUT.glb
  python3 aircraft.py vulcan vulcan_70mm_source.glb ../../assets/models/vulcan_70mm_optimized.glb

ANGEL, Voodoo and Corsair start from the supplied 2 M triangle originals, Vulcan from the
supplied optimized file (no original available).  Never feed an output back in.
Needs numpy numba scipy Pillow, `npm i --no-save meshoptimizer`, and FONT_DIR with
the OFL fonts named below (github.com/google/fonts).
After this, run tools/rig-aircraft.mjs where it exists.
"""
import sys
from paint import *
from shape import smooth_shape
from repair import *
from reduce import *
RS='RacingSansOne-Regular.ttf';EX='Exo2-Italic%5Bwght%5D.ttf';MO='Montserrat%5Bwght%5D.ttf';DA='Damion-Regular.ttf'
def angel():
    m=Model(SOURCE);m.color=half(m.color,2048);m.mr=half(m.mr,1024);m.json['nodes']=[{'name':'ANGEL F3A','mesh':0}]
    b=lambda x,y,z:(lambda P:(P[:,0]>x[0])&(P[:,0]<x[1])&(P[:,1]>y[0])&(P[:,1]<y[1])&(P[:,2]>z[0])&(P[:,2]<z[1]))
    # Left tail: a one-sided ragged slot beside the lettering.  Right wheel pant: embossed gibberish.
    i=b((-.04,-.004),(.1385,.1615),(-.397,-.349));o=b((-.04,-.004),(.131,.168),(-.407,-.339));patch_surface(m,i,lambda P:o(P)&~i(P))
    i2=b((.147,.19),(.026,.064),(.217,.315));o2=b((.147,.19),(.018,.072),(.208,.324));patch_surface(m,i2,lambda P:o2(P)&~i2(P))
    ON,ok=detail_normals(m);s=Paint(m,[(212,214,221),(231,73,42),(15,8,13),(98,95,98)]);c0=-.0054
    flat=s.box(x=(0,.1),y=(.1335,.166),z=(-.362,-.160))|s.box(x=(-.1,0),y=(.1335,.166),z=(-.397,-.152))|s.box(x=(.14,.19),y=(.022,.068),z=(.212,.32))|s.box(x=(c0-.016,c0+.020),y=(0,.12),z=(-.022,.214))
    flat|=s.box(y=(.15,.25),z=(-.040,.002))&(np.abs(s.x)>.255)&(np.abs(s.x)<.46)
    top=s.N[:,1]>.3;bot=s.N[:,1]<-.3
    gear=s.box(y=(-1,.1),z=(.19,1))&(np.abs(s.x-c0)>.045)
    canopy=s.box(x=(c0-.05,c0+.05),y=(.204,1),z=(-.05,.262));nose=s.z>.404
    intake=s.box(x=(c0-.022,c0+.022),y=(0,.16),z=(.315,.40))
    keep=canopy|nose|intake|gear|s.box(y=(0,.097),z=(-1,-.45))|s.box(x=(c0-.03,c0+.03),y=(0,.12),z=(.222,.29))
    W,O,K,G=range(4)
    for b in ((.255,.455,-.040,.002),(-.440,-.262,-.040,.002)):s.fill(s.box(x=b[:2],z=b[2:])&top&s.box(y=(.15,.25)),W)
    s.fill(s.box(x=(-.455,-.262),z=(-.040,.002))&bot,W)
    s.fill(s.box(x=(c0-.016,c0+.020),y=(0,.12),z=(-.022,.214))&bot,K)
    s.fill(s.box(x=(-.031,.022),y=(0,.12),z=(-.056,-.037))&bot,O)
    side=np.abs(s.N[:,0])>.35
    s.fill(s.box(x=(0,.1),y=(.1335,.166),z=(-.362,-.160))&side,W);s.fill(s.box(x=(-.1,0),y=(.1335,.166),z=(-.392,-.152))&side,W)
    pant=gear&(s.y<.082)&(np.abs(s.x-c0)>.115);sat=s.C.max(1)-s.C.min(1);s.fill(pant&s.box(x=(.15,.18),y=(.024,.066),z=(.214,.318)),O)
    s.mirror(s.box(x=(c0+.022,1),z=(-1,-.395),y=(.11,.17))&bot,c0)
    s.fill(s.box(x=(.32,.45),z=(.05,.125))&bot&(s.C.max(1)<125)&(s.y>.16),K)
    s.fill(s.box(x=(-.031,.022),y=(0,.12),z=(-.145,-.084))&bot,O)
    s.clean(keep,.0009)
    grey=(98,95,98)
    sw,an=text('SKYWING',RS,grey),text('ANGEL',RS,grey)
    s.decal('top',(.355,-.019),.178,sw,180);s.decal('top',(-.351,-.019),.125,an,180);s.decal('bot',(-.357,-.019),.172,sw,180)
    s.decal('bot',(c0,.098),.205,text('SKYWING',RS,(226,228,233)),90)
    s.decal('left',(-.262,.1495),.150,an,2);s.decal('right',(-.262,.1495),.150,an,-2)
    s.finish()
    smooth_detail(m,ON,s,flat);reduce(m,(125000,));encode(m,ON,ok)
    return m,None
def half(im,n):return np.array(Image.fromarray(im).resize((n,n),Image.BOX))
def smooth_detail(m,O,s,mask,ss=.004):
    """Remove embossed gibberish from the detail normals under repainted lettering."""
    i=np.nonzero(mask)[0];g=Grid(s.P,3*ss).args();n=O[s.yy[i],s.xx[i]];W=np.ones(len(s.P))
    for _ in range(2):n=smooth_normals(s.P[i],unit(n*.3+s.N[i]*.7),s.P,s.N,W,g,ss,.6)
    O[s.yy[i],s.xx[i]]=n
def voodoo():
    m=Model(SOURCE);m.color=half(m.color,2048);m.mr=half(m.mr,1024);transform_voodoo(m)
    b=lambda x,y,z:(lambda P:(P[:,0]>x[0])&(P[:,0]<x[1])&(P[:,1]>y[0])&(P[:,1]<y[1])&(P[:,2]>z[0])&(P[:,2]<z[1]))
    for xr in ((.0006,.03),(-.03,-.0006)):
        i=b(xr,(.273,.2985),(.414,.4485));o=b(xr,(.262,.309),(.404,.4485));patch_surface(m,i,lambda P:o(P)&~i(P))
        i2=b(xr,(.273,.2985),(.4485,.488));o2=b(xr,(.262,.309),(.4575,.492));patch_surface(m,i2,lambda P:o2(P)&~i2(P))
    split_rotor(m);ON,ok=detail_normals(m);s=Paint(m,[(67,22,80),(229,180,32),(139,178,40),(13,11,11),(232,229,228),(117,112,110)]);V,Y,Gn,K,W,Gr=range(6)
    ax=np.abs(s.x);hull=(ax<.075);side=np.abs(s.N[:,0])>.2;L=s.label();flat=np.zeros(len(s.P),bool)
    canopy=s.box(y=(.222,1),z=(-.112,0))&hull&(L!=V);rotor=s.z<-.4285;exhaust=s.box(y=(.180,.226),z=(-.412,-.281))&hull&((L==Gr)|(L==K)|(L==W))
    wells=s.box(x=(-.2,.2),y=(-1,.142),z=(-.27,-.155))&(ax>.05)|(s.y<.085)&(s.z<-.15)
    tailgear=s.box(y=(-1,.098),z=(.26,.35));vent=s.box(x=(-.016,.016),y=(-1,.13),z=(.172,.24))
    belly=.157-.2126*(s.z+.405)
    def put(mask,c):
        nonlocal flat;s.fill(mask,c);flat|=mask
    z=s.box(z=(-.374,-.2765),y=(.118,.1805))&hull&side;put(z&(s.y>belly),V);put(z&(s.y<=belly),Y)
    put(s.box(z=(-.404,-.37),y=(.146,.1805))&hull&side&(s.y>belly+.001),V)
    put(s.box(z=(-.082,-.012),y=(.2085,.2215))&hull&(L!=Gn),V)
    put(s.box(x=(-.06,0),z=(.158,.232),y=(.176,.2))&hull&((L==W)|(L==Gr)|(L==K)),V)
    put(s.box(z=(-.052,.014),y=(.1035,.128))&hull&(L!=Gn)&(s.N[:,1]>-.6)&(s.box(y=(.1,.13))),V)
    s.fill(s.box(z=(-.05,.032),y=(.05,.109))&hull&((L==W)|(L==Gr)),Y)
    fin=s.box(x=(-.02,.02),z=(.408,.490),y=(.268,.3015));put(fin,V)
    bar=fin&(s.y>.279)&(s.y<.2925)&(s.z>.418+(s.y-.279)*.45)&(s.z<.4735+(s.y-.279)*.45);s.fill(bar,Y)
    red=(s.C[:,0]-s.C[:,1]>62)&(s.C[:,0]>120)&(s.C[:,2]<130)
    door=s.box(y=(.02,.140),z=(-.27,-.165))&(ax>.1835)&(ax<.2)&(np.abs(s.N[:,0])>.6)&(red|(L==Y));put(door,Y)
    spin=rotor&(np.hypot(s.x,s.y-.214)<.0375)&(s.C.sum(1)>200);s.fill(spin,(224,222,222))
    s.clean(canopy|rotor|exhaust|wells|tailgear|vent,.0008,2)
    vo=text('Voodoo',DA,(229,180,32),stroke=8,shear=.12);s.decal('left',(-.3245,.1585),.086,vo,-9);s.decal('right',(-.3245,.1585),.086,vo,9)
    smooth_detail(m,ON,s,flat);yel=(np.array([s.xx[bar][len(s.xx[bar])//2],s.yy[bar][len(s.xx[bar])//2]])+.5)/2048
    s.finish();reduce(m,(125000,2600,6000));encode(m,ON,ok)
    Q=np.array([[0,.2795,.434],[0,.2795,.470],[0,.292,.470],[0,.292,.434]])
    for sx,F in ((1,[[0,2,1],[0,3,2]]),(-1,[[0,1,2],[0,2,3]])):append(m,Q+[sx*.0012,0,0],np.tile([sx,0,0],(4,1)),F,yel)
    return m,None
def transform_corsair(h,pitch=7.3):
    """Original faces the other way, has an arbitrary scale and sits 7.3 degrees nose up
    (read from the chords of wing and tail plane). Level it: -Z is the datum line, tyres at y=0."""
    lo,hi=h.P.min(0),h.P.max(0);k=1.4/(hi[0]-lo[0]);P=h.P*[-k,k,-k]+[(lo[0]+hi[0])/2*k,-lo[1]*k,.802+lo[2]*k]
    c,s=np.cos(np.radians(pitch)),np.sin(np.radians(pitch));turn=lambda a:np.stack([a[:,0],a[:,1]*c+a[:,2]*s,a[:,2]*c-a[:,1]*s],1)
    h.P=turn(P);h.P[:,1]-=h.P[:,1].min();h.N=unit(turn(h.N*[-1,1,-1]))
def insignia(blue,white,red,size=1200):
    """US national insignia (1947 pattern), drawn, not copied from the smeared scan."""
    r=size//4;im=Image.new('RGBA',(size+80,2*r+80),(*blue,0));D=ImageDraw.Draw(im);cx,cy=im.width/2,im.height/2;e=r/16
    bar=lambda g,c,y=.5,y0=-.0:D.rectangle([cx-2*r-g,cy-r*y/1-g+y0,cx+2*r+g,cy+r*y+g+y0],fill=(*c,255))
    bar(e,blue,.25);bar(0,white,.25);bar(0,red,.25/3);D.ellipse([cx-r-e,cy-r-e,cx+r+e,cy+r+e],fill=(*blue,255))
    pts=[(cx+(r if i%2==0 else r*.382)*np.sin(i*np.pi/5),cy-(r if i%2==0 else r*.382)*np.cos(i*np.pi/5)) for i in range(10)];D.polygon(pts,fill=(*white,255));return im
def corsair():
    m=Model(SOURCE);m.color=half(m.color,2048);m.mr=half(m.mr,1024);transform_corsair(m)
    hub=(0.,.2575);split_rotor(m,-.4125,hub,.0265,'F4U_Corsair_1400mm')
    # The scanned blades span 0.45 m, lean forward unequally and are not square to each
    # other. Bring them to the supplied 14 x 8 inch propeller, 90 degrees apart.
    a,b=m.parts[2];q=m.P[a:b].copy();X,Y=q[:,0]-hub[0],q[:,1]-hub[1];R=np.hypot(X,Y)
    for sx in (-1,1):
        for sy in (-1,1):
            k=(np.sign(X)==sx)&(np.sign(Y)==sy);e=k&(R>R[k].max()-.004);tip=np.array([X[e].mean(),Y[e].mean()]);top=R[k].max()
            t=(np.arctan2(sy,sx)-np.arctan2(tip[1],tip[0]))*ramp(R[k],.03,.06);f=.1778/top
            m.P[a:b][k]=np.stack([hub[0]+f*(X[k]*np.cos(t)-Y[k]*np.sin(t)),hub[1]+f*(X[k]*np.sin(t)+Y[k]*np.cos(t)),q[k,2]-(q[e,2].mean()+.427)*R[k]/top],1)
    ON,ok=detail_normals(m);s=Paint(m,[(47,56,77),(226,226,226),(36,33,96),(190,40,48)]);ax=np.abs(s.x);flat=np.zeros(len(s.P),bool)
    from scipy.spatial import cKDTree
    def erase(zone):
        """Unreadable lettering: take the paint of the surrounding skin."""
        nonlocal flat
        from scipy.ndimage import binary_dilation
        navy=(np.abs(s.C-s.pal[0]).max(1)<26);bad=zone&~navy;im=np.zeros(s.ok.shape,bool);im[s.yy[bad],s.xx[bad]]=True;bad=zone&binary_dilation(im,iterations=3)[s.yy,s.xx]
        good=zone&~bad;d,i=cKDTree(s.P[good]).query(s.P[bad],k=24,workers=-1);s.C[bad]=s.C[good][i].mean(1);flat|=zone
    top=s.N[:,1]>.3;bot=s.N[:,1]<-.3
    side=np.abs(s.N[:,0])>.3
    for zone in (top&s.box(x=(-.668,-.448),z=(-.0865,.003)),top&s.box(x=(.436,.66),z=(-.0865,-.025)),
                 bot&s.box(x=(.482,.668),z=(-.094,-.008)),bot&s.box(x=(-.668,-.47),z=(-.094,-.022)),
                 side&s.box(z=(.580,.650),y=(.245,.2795))&(ax>.0135),
                 (s.y>.3222+(s.z-.6)*.0957)&s.box(z=(.690,.722),y=(.32,.346))&(ax<.03),
                 s.box(x=(-.03,0),z=(.545,.6005),y=(.364,.378)),side&s.box(x=(-.2,0),z=(-.2835,-.2435),y=(.237,.249))):erase(zone)
    smooth_detail(m,ON,s,flat,.003)
    # Reducing the mesh bends the paint a little. Read every texel again from the full
    # surface, then place the drawn markings on the final mesh so that they stay straight.
    full=np.hstack([s.P,s.N*.004]);old=s.C;detail=ON[s.yy,s.xx];rough=np.array(Image.fromarray(m.mr).resize((2048,2048),Image.BILINEAR))[s.yy,s.xx]
    reduce(m,(125000,1800,5000));s=Paint(m,s.pal);d,i=cKDTree(full).query(np.hstack([s.P,s.N*.004]),k=3,workers=-1);w=1/(d+1e-4)**2;w=(w/w.sum(1,keepdims=True))[:,:,None]
    from shape import dilate
    s.C=(old[i]*w).sum(1);ON=np.zeros((2048,2048,3));ON[s.yy,s.xx]=unit((detail[i]*w).sum(1))
    mr=np.zeros((2048,2048,3),np.uint8);mr[s.yy,s.xx]=(rough[i]*w).sum(1);m.mr=half(dilate(mr,s.ok),1024)
    star=insignia((33,32,89),(226,226,226),(190,40,48));code=text('66 F','BarlowCondensed-SemiBold.ttf',(226,226,226),sx=1.15)
    # Place and order follow the maker's photographs of its other blue F4U of this size.
    s.decal('top',(-.535,-.074),.185,star);s.decal('bot',(.535,-.074),.185,star)
    s.decal('top',(.535,-.060),.15,code);s.decal('bot',(-.535,-.060),.15,code)
    ok=s.ok;s.finish();encode(m,ON,ok)
    return m,None
def vulcan():
    m=Model(SOURCE);s=Paint(m,[(226,156,32),(178,177,177),(18,39,82),(44,43,46),(10,9,11),(230,232,232)]);Y,Gy,B,C,K,W=range(6)
    top=s.N[:,1]>.3;ax=np.abs(s.x)
    canopy=s.box(y=(.155,1),z=(-.445,-.088))&(ax<.046);gear=s.y<.088;jet=s.box(y=(.10,.20),z=(.50,.58))&(ax<.036)
    s.mirror(s.box(x=(.088,.40),z=(.055,.205))&top,0.)
    s.fill(s.box(z=(-.062,-.012),y=(.198,.224))&(ax<.06),Y);s.fill(s.box(z=(.38,.42),y=(.18,.2))&(ax<.05)&(s.C[:,1]<120)&(s.C[:,2]<60),Y)
    s.fill(s.box(z=(-.092,.096),y=(.1475,.1725))&(ax<.1)&(np.abs(s.N[:,0])>.2)&(s.y>.1462+.053*(s.z+.09))&(s.label()!=B),Y)
    from scipy.spatial import cKDTree
    # Halftone zone between the two blue bands: measure ink coverage, redraw as a regular screen.
    zone=top&(ax>.245)&(ax<.50)&(s.z>.03)&(s.z<.19)&(s.z>.060+(ax-.27)*.47)&(s.z<.115+(ax-.27)*.315)
    ink=np.clip((178-s.C[:,0])/160,0,1);near=top&(ax>.23)&(ax<.52)&(s.z>.02)&(s.z<.22)
    T=cKDTree(s.P[near]);d,i=T.query(s.P[zone],k=90,workers=-1);w=np.exp(-d**2/(2*.003**2));cov=(ink[near][i]*w).sum(1)/w.sum(1)
    keep=(canopy&(s.C.sum(1)<260))|gear|jet
    s.clean(keep,.0008)
    u=ax[zone]*.94+s.z[zone]*.34;v=s.z[zone]*.94-ax[zone]*.34;p=.0042
    cell=(np.cos(2*np.pi*u/p)+np.cos(2*np.pi*v/p))/4+.5;t=np.clip((cov-(1-cell))*5+.5,0,1)[:,None];t[cov>.85]=1;t[cov<.06]=0
    s.C[zone]=s.med[Gy]*(1-t)+s.med[B]*t
    wing=top&(s.y<.17)&(s.z<.24);L0=lambda x:.091+(x-.130)*.314;xs=np.linspace(.13,.5255,40);up=.065+(.262-.1135)*.29
    s.poly(wing,ax,s.z,[(x,L0(x)) for x in (.13,.5255)]+[(.5255,L0(.5255)+.007),(.512,L0(.512)+.018),(.36,L0(.36)+.018),(.13,L0(.13)+.009)],Y)
    s.poly(wing,ax,s.z,[(.0885,.153),(.1135,.065),(.262,up),(.300,L0(.3)-.019),(.5255,L0(.5255)-.019),(.5255,L0(.5255)),(.130,.091)],B)
    s.poly(wing,ax,s.z,[(.235,L0(.235)-.0085),(.300,L0(.3)-.0155),(.5255,L0(.5255)-.0155),(.5255,L0(.5255)-.0085)],Gy)
    s.poly(wing,ax,s.z,[(.133,-.030),(.185,.003),(.245,.0385),(.2545,.026),(.263,.036),(.260,.066),(.200,.017),(.160,-.009)],B)
    s.poly(s.box(z=(.43,.6),y=(.1,.2))&top,ax,s.z,[(.150,.500),(.197,.5235),(.2215,.5445),(.221,.56),(.205,.548),(.160,.520)],B)
    fin=(ax<.02)&(s.y>.234)&(s.z>.40);Z,H=s.z,s.y
    s.poly(fin,Z,H,[(.437,.2345),(.4405,.36),(.59,.376),(.59,.305),(.545,.300)],Y)
    s.poly(fin,Z,H,[(.43,.330),(.455,.330),(.455,.358),(.44,.358)],Y)
    s.poly(fin,Z,H,[(.40,.3575),(.496,.361),(.478,.311),(.5155,.357),(.529,.3605),(.59,.374),(.59,.41),(.40,.41)],B)
    s.poly(fin,Z,H,[(.455,.353),(.4895,.3567),(.4705,.299),(.5115,.353),(.529,.3565),(.529,.327),(.442,.253)],Gy)
    s.poly(fin,Z,H,[(.5295,.3565),(.59,.370),(.59,.3655),(.560,.350),(.5455,.3265),(.5470,.3445),(.5295,.334)],Gy)
    s.line(fin,Z,H,[(.4505,.341),(.437,.240),(.529,.3225)],.0027,B);s.line(fin,Z,H,[(.5305,.3275),(.545,.337),(.541,.311),(.562,.344),(.59,.361)],.0027,B)
    s.decal('top',(.212,.1215),.165,text('Vulcan',EX,(19,40,83),axis=[900],stroke=18,edge=(238,241,240),shear=.15,track=6),-15)
    s.decal('top',(.246,.1615),.150,text('HIGH PERFORMANCE SPORT JET',EX,(238,241,240),axis=[800],stroke=14,edge=(19,40,83),track=10),-15)
    j=text('70MM SPORT JET',MO,(238,241,240),axis=[800],stroke=12,edge=(30,30,34))
    s.decal('left',(0,.1605),.165,j,2.5);s.decal('right',(0,.1605),.165,j,-2.5)
    s.finish()
    fine=lambda P:((P[:,1]<.088)|((P[:,2]>.5)&(np.abs(P[:,0])<.036)&(P[:,1]>.10)&(P[:,1]<.20))).astype(float)
    return m,fine
if __name__=='__main__':
    n,SOURCE,out=sys.argv[1:4];m,fine=globals()[n]()
    if fine:smooth_shape(m,fine)
    m.save(out,(90,88,88))

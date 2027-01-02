"""Rebuild the game's aircraft meshes from their source GLBs and repair smeared paint.

  python3 aircraft.py angel|voodoo|dago|vulcan|corsair SOURCE.glb OUTPUT.glb
  python3 aircraft.py vulcan vulcan.glb ../../assets/models/vulcan_70mm_optimized.glb

ANGEL, Voodoo, Dago Red and Corsair start from the supplied 2 M triangle originals, Vulcan from the
supplied vulcan.glb (already reduced; only its textures are full size).  Never feed an output back in.
Needs numpy numba scipy Pillow, `npm i --no-save meshoptimizer`, and FONT_DIR with
the OFL fonts named below (github.com/google/fonts).
After this, run tools/rig-aircraft.mjs where it exists.
"""
import sys
from paint import *
from shape import smooth_shape,loft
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
def repaint(m,s,ON,targets,extra=None):
    """Reducing the mesh bends the paint a little.  Read every texel again from the full
    surface, so that drawn markings can go on the final mesh and stay straight."""
    from scipy.spatial import cKDTree
    from shape import dilate
    P=s.P if extra is None else extra;full=np.hstack([P,s.N*.004]);old,at,facing=s.C,s.P,s.N;detail=ON[s.yy,s.xx];rough=np.array(Image.fromarray(m.mr).resize((2048,2048),Image.BILINEAR))[s.yy,s.xx]
    reduce(m,targets);s=Paint(m,s.pal);d,i=cKDTree(full).query(np.hstack([s.P,s.N*.004]),k=3,workers=-1);w=1/(d+1e-4)**2;w=(w/w.sum(1,keepdims=True))[:,:,None]
    s.C=(old[i]*w).sum(1);ON=np.zeros((2048,2048,3));ON[s.yy,s.xx]=unit((detail[i]*w).sum(1))
    mr=np.zeros((2048,2048,3),np.uint8);mr[s.yy,s.xx]=(rough[i]*w).sum(1);m.mr=half(dilate(mr,s.ok),1024)
    if extra is not None:s.P=s.P+((at-P)[i]*w).sum(1);s.x,s.y,s.z=s.P.T;s.N=unit((facing[i]*w).sum(1))
    return s,ON
def transform_dago(h):
    """Turn and scale the scan onto the Voodoo's game model: the two are one FMS airframe.
    The numbers are the best fit of the two scans (median distance 2 mm)."""
    R=np.array([[1,.000327393,-.000192115],[-.000319051,.999120838,.041921938],[.000205671,-.041921873,.999120871]])
    h.P=.97733454*(h.P*[-1,1,-1])@R.T+[.00453672,.01631306,-.05077073];h.N=unit(h.N*[-1,1,-1]@R.T)
def dago_shape(P):
    """Where the scans differ, follow the Voodoo, so that both can share every flight value:
    span 1.10 m, spinner position, tyres on y=0 and the place of the tail wheel."""
    x,y,z=P.T;ax=np.abs(x);o=P.copy()
    o[:,0]=np.sign(x)*(np.minimum(ax,.1)+np.maximum(ax-.1,0)*(.45/.46115))
    leg=(ax>.15)&(ax<.2)&(z<-.16);o[:,1]-=.0086*(1-ramp(y,.068,.117))*leg
    tail=ramp(z,.188,.213)*(1-ramp(z,.285,.40));o[:,1]+=.0098*tail*(1-ramp(y,.098,.125))*(ax<.05)
    o[:,2]+=.0425*tail*(1-ramp(y,.135,.165))*(ax<.05)-.0105*ramp(-z,.25,.418)*((ax<.06)|(z<-.42))
    # The scan leaves a 6 mm slot ahead of the elevators; bring the tailplane up to them.
    slot=ramp(ax,.0272,.0284)*(1-ramp(ax,.1573,.1585))*(z<.405)*(y>.14)*(y<.18);o[:,2]+=.0052*slot*ramp(z,.375,.4005)
    return o
def reshape(m,f,e=1e-5):
    """Move the vertices by f and turn the normals with it."""
    J=np.stack([(f(m.P+e*k)-f(m.P-e*k))/(2*e) for k in np.eye(3)],2);m.P,m.N=f(m.P),unit(np.linalg.solve(np.swapaxes(J,1,2),m.N[:,:,None])[:,:,0])
def metal(mask,stops=((0,238),(.42,120),(.46,40),(.62,120),(1,240)),edge=0,rim=(12,12,14)):
    """Chrome lettering: brightness steps down the picture, optional dark rim."""
    from PIL import ImageFilter
    h,w=mask.height,mask.width;g=np.interp(np.arange(h)/h,*zip(*stops));im=np.zeros((h,w,4),np.uint8);a=np.array(mask,float)/255
    o=np.array(mask.filter(ImageFilter.MaxFilter(2*edge+1)).filter(ImageFilter.GaussianBlur(1.5)),float)/255 if edge else a
    for k in range(3):im[:,:,k]=rim[k]*(1-a)+g[:,None]*a
    im[:,:,3]=255*np.maximum(o,a);return Image.fromarray(im)
def race_four():
    """Racing number 4, 62 x 96 mm, outline read from the scan."""
    k=12;im=Image.new('L',(62*k,96*k),0);D=ImageDraw.Draw(im);q=lambda pts:[((z-404)*k,(273-y)*k) for z,y in pts]
    D.polygon(q([(434.5,271),(460.5,269),(458.7,220),(465.5,218.5),(464.3,196),(455,196.5),(453.8,178.5),(431.5,179.5),(433,199),(415,200),(408.5,203.5),(405.8,211),(407,222)]),fill=255)
    D.polygon(q([(447.5,252),(430.8,223.5),(434.5,218.5),(446,219.5)]),fill=0);D.line(q([(447.5,252),(451.5,268.5)]),fill=0,width=k)
    return metal(im,((0,232),(.25,205),(.52,120),(.545,45),(.63,80),(.78,190),(1,238)))
def us_flag():
    im=Image.new('RGBA',(260,137),(232,232,232,255));D=ImageDraw.Draw(im);s=137/13
    for i in range(0,13,2):D.rectangle([0,i*s,260,(i+1)*s-1],fill=(190,30,45,255))
    D.rectangle([0,0,104,7*s],fill=(40,50,105,255))
    for r in range(9):
        for c in range(6-r%2):x=(c+.5+.5*(r%2))*104/6;y=(r+1)*7*s/10;D.ellipse([x-2.6,y-2.6,x+2.6,y+2.6],fill=(232,232,232,255))
    return im
def shell_wings():
    im=Image.new('RGBA',(660,150),(238,190,20,0));D=ImageDraw.Draw(im);c=(238,190,20,255)
    for sx in (-1,1):
        for i in range(4):D.polygon([(330+sx*30,40+i*20),(330+sx*(325-i*55),8+i*25),(330+sx*(300-i*55),24+i*25),(330+sx*30,58+i*20)],fill=c)
    D.pieslice([262,10,398,146],180,360,fill=c);D.polygon([(262,78),(398,78),(355,125),(305,125)],fill=c)
    for a in (-50,-25,0,25,50):D.line([(330,122),(330+68*np.sin(np.radians(a)),78-68*np.cos(np.radians(a))+6)],fill=(200,40,25,255),width=4)
    return im
def dago():
    """Same airframe as the Voodoo in Dago Red paint. Unreadable lettering is set again only
    where the maker's photographs show the words; the left cowl names stay off."""
    m=Model(SOURCE);m.color=half(m.color,2048);m.mr=half(m.mr,1024);transform_dago(m)
    s=Paint(m,[(236,24,5),(122,13,18),(244,191,2),(74,40,100),(229,224,222),(12,11,12)]);R,M,Y,V,W,K=range(6);ax=np.abs(s.x);hull=ax<.06;side=np.abs(s.N[:,0])>.3
    flat=np.zeros(len(s.P),bool)
    def put(mask,c):
        nonlocal flat;s.fill(mask,c);flat|=mask
    L=s.label();r=np.hypot(s.x,s.y-.213);rotor=s.z<-.4195
    put(hull&s.box(z=(-.345,-.195),y=(.205,.2455))&(s.y>.2185-.085*(s.z+.39))&(L!=M),R)   # smeared name
    put(hull&s.box(z=(-.415,-.39),y=(.19,.235)),R)
    put(hull&s.box(z=(-.165,.03),y=(.188,.240))&(s.y>.1885)&~s.box(z=(-.17,-.012),y=(.2185,1)),R)   # crew names, flag
    put(hull&s.box(z=(.19,.272),y=(.1655,.191))&(L!=V)&((s.z<.235)|(s.y>.168)),R)
    put(hull&s.box(z=(-.022,.016),y=(.2135,.240))&((L==W)|(L==V))&(s.C.sum(1)>150),R)
    put(s.box(z=(-.42,-.385),x=(-.02,.02),y=(.14,.164))&(s.N[:,1]<-.3),M)
    low=.1665-.06*np.clip(-.30-s.z,0,1);put(hull&s.box(z=(-.397,-.255),y=(.12,.1655))&(s.y<low)&((L==W)|(L==K)|(L==Y)|(L==V)),M)
    put(hull&s.box(z=(-.394,-.36),y=(.148,.166))&(s.y<low-.0015),M)
    put(s.box(z=(-.4135,-.406),y=(.15,.1765))&hull,M)
    put(s.box(z=(.1165,.14),x=(-.03,.03),y=(-1,.097))&(s.N[:,1]<-.3),Y)
    put(hull&side&s.box(z=(.325,.361),y=(.1095,.1172)),W)
    s.mirror(s.box(x=(0,.03),z=(.322,.366),y=(.1172,.150))&side,0.)
    fin=s.box(x=(-.02,.02),z=(.395,.4925),y=(.1755,.290));put(fin&(s.label()!=V)&~((s.label()==W)&(s.z>.475)&(s.y<.185)),R)
    canopy=hull&(L==K)&s.box(y=(.21,1),z=(-.13,.0));exhaust=hull&(L==K)&s.box(y=(.185,.225),z=(-.40,-.28))
    flames=hull&s.box(z=(-.42,.5),y=(.098,.1925))&((s.z>-.27)&(s.y>.1)|(s.y>low));gear=(ax>.14)&(ax<.21)&(s.z<-.15)&(s.y<.1175)
    tailgear=s.box(x=(-.02,.02),y=(-1,.101),z=(.24,.28));links=(ax>.15)&(s.y<.15)&(s.z>-.115)&(L!=R)
    hub=np.hypot(s.y-.0787,s.z-.2602);wheel=tailgear&(s.y<.0935);s.fill(wheel,K);s.fill(wheel&(ax<.0045)&(hub<.0062)&(np.abs(s.N[:,0])>.5),W);s.fill(wheel&(ax>.0045),(150,150,152))
    s.clean(canopy|exhaust|flames|gear|tailgear|links|rotor,.0009,2)
    spin=rotor&(r<.0375);s.fill(spin,(214,215,218));blade=rotor&~spin;s.fill(blade,(20,20,21));silver=blade&(r>.083)&(s.N[:,2]<0);s.fill(silver,(206,208,211))
    # Chrome spinner, satin paint.
    gy,gx=s.yy//2,s.xx//2
    for q,rough,met in ((~rotor&~canopy&~exhaust&~gear&~tailgear,105,0),(canopy,38,0),(spin,36,255),(silver,80,60),(blade&~silver,120,0)):m.mr[gy[q],gx[q]]=[0,rough,met]
    full=dago_shape(s.P);reshape(m,dago_shape);split_rotor(m,-.430,(0,.213),.0372,'P51_Dago_Red_1100mm');ON,ok=detail_normals(m);smooth_detail(m,ON,s,flat)
    s,ON=repaint(m,s,ON,(125000,2600,6000),full)   # positions of the markings below are those of the scan
    PA,BI,BC,CR,JO='PaytoneOne-Regular.ttf','BarlowCondensed-SemiBoldItalic.ttf','BarlowCondensed-SemiBold.ttf','CrimsonText-Bold.ttf','Jost%5Bwght%5D.ttf';white=(238,234,232)
    name=text('Dago Red',PA,white,size=340,shear=.06,track=4).getchannel('A');pad=Image.new('L',(name.width+40,name.height+40));pad.paste(name,(20,20));name=metal(pad,((0,240),(.40,150),(.45,60),(.60,105),(.85,235),(1,240)),edge=13)
    four=race_four();flag=us_flag();wings=shell_wings()
    for view,sg in (('left',-1),('right',1)):
        own=s.x*sg>0;put_=lambda at,w,im,a=0:s.decal(view,at,w,im,a*sg,-1,own)   # also into the panel lines
        put_((-.2715,.2265),.129,name,4.2);put_((.4345,.225),.062,four);put_((-.0015,.2265),.026,flag,9)
        put_((.2325,.1805),.052,wings,8);put_((.2325,.1725),.037,text('AeroShell',JO,white,axis=[700]),8)
        put_((.3425,.1133),.030,text('N5410V',BC,(30,26,40)),0)
        put_((-.0630,.2105),.046,text('PDAU SKIP HOLM',CR,white),6);put_((-.0630,.2056),.050,text('BRUCE LOCKWOOD',CR,white),6)
        put_((-.0650,.1975),.064,text('2003 THOMPSON TROPHY WINNER',BI,white),5);put_((-.0650,.1926),.034,text('512.164 M.P.H',BI,white),5)
    s.decal('right',(-.1440,.2145),.027,text('Rescue',DA,white,stroke=6),3,-1,own)
    for t,z,y,w in (('DEDE WILSON',-.345,.1605,.025),('GODFREY TRACKING',-.302,.1600,.036),('CAROL BLAND',-.3035,.1550,.025),('PETE MINGO-LIZ',-.3050,.1500,.030),('MARK KALLIO',-.3165,.1450,.025),('MARGARET WATT',-.3185,.1400,.031)):s.decal('right',(z,y),w,text(t,BI,white),0,-1,own)
    s.decal('bot',(.440,-.137),.066,four,90,-.35)
    ok=s.ok;s.finish();encode(m,ON,ok);return m,None
def transform_corsair(h,pitch=7.3):
    """Original faces the other way, has an arbitrary scale and sits 7.3 degrees nose up
    (read from the chords of wing and tail plane). Level it: -Z is the datum line, tyres at y=0.
    Working size is 1.4 m span, as all measured cuts use it; rig-aircraft.mjs sets the real size."""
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
    hub=(0.,.2575);split_rotor(m,-.4125,hub,.0265,'F4U_Corsair_1700mm')
    # The scanned blades span 0.45 m, lean forward unequally and are not square to each
    # other. Bring them to the published 18 inch propeller (.1883 here is .2286 m after
    # rig-aircraft.mjs brings the 1.4 m working size to 1.7 m), 90 degrees apart.
    a,b=m.parts[2];q=m.P[a:b].copy();X,Y=q[:,0]-hub[0],q[:,1]-hub[1];R=np.hypot(X,Y)
    for sx in (-1,1):
        for sy in (-1,1):
            k=(np.sign(X)==sx)&(np.sign(Y)==sy);e=k&(R>R[k].max()-.004);tip=np.array([X[e].mean(),Y[e].mean()]);top=R[k].max()
            t=(np.arctan2(sy,sx)-np.arctan2(tip[1],tip[0]))*ramp(R[k],.03,.06);f=.18826/top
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
    s,ON=repaint(m,s,ON,(125000,1800,5000))
    star=insignia((33,32,89),(226,226,226),(190,40,48));code=text('66 F','BarlowCondensed-SemiBold.ttf',(226,226,226),sx=1.15)
    # The wing chord shrinks by 4.6 % against the span when the tool sets the final size.
    star,code=[q.resize((q.width,round(q.height/.954)),Image.LANCZOS) for q in (star,code)]
    # Place and order follow the maker's photographs of its other blue F4U of this size.
    s.decal('top',(-.535,-.074),.185,star);s.decal('bot',(.535,-.074),.185,star)
    s.decal('top',(.535,-.060),.15,code);s.decal('bot',(-.535,-.060),.15,code)
    ok=s.ok;s.finish();encode(m,ON,ok)
    return m,None
def transform_vulcan(h):
    """The 4096-texture file has the game's mesh facing the other way at 92 % size."""
    k=1.08699334;h.P=h.P*[-k,k,-k]+[-.000827193,0,.0934487281];h.N=unit(h.N*[-1,1,-1])
def tuck_wells(m):
    """Torn scraps hang from the main gear wells.  Lay them flat on the wing skin; keep doors, legs and wheels."""
    FN=unit(np.cross(m.P[m.F[:,1]]-m.P[m.F[:,0]],m.P[m.F[:,2]]-m.P[m.F[:,0]]));down=np.zeros(len(m.P),bool);down[m.F[FN[:,1]<-.9].ravel()]=True
    for sx in (-1,1):
        x,y,z=m.P[:,0]*sx,m.P[:,1],m.P[:,2];near=(x>.1)&(x<.24)&(z>-.01)&(z<.145)&down;A=lambda q:np.stack([np.ones(q.sum()),x[q],z[q],x[q]*z[q],z[q]**2],1);f=near.copy()
        for _ in range(6):c=np.linalg.lstsq(A(f),y[f],rcond=None)[0];r=y[near]-A(near)@c;f=near.copy();f[np.nonzero(near)[0][np.abs(r-np.median(r))>.0012]]=False
        zone=(x>.1)&(x<.1595)&(z>.03)&(z<.14);a,b=np.array([.1775,.0725]),np.array([.0845,.0535]);d=(b-a)/np.linalg.norm(b-a);off=np.abs((x-a[0])*d[1]-(z-a[1])*d[0])
        i=np.nonzero(zone&(y>.05))[0];fit=np.zeros(len(x));fit[i]=A(zone&(y>.05))@c;loose=np.zeros(len(x),bool);loose[i]=(y[i]<fit[i]-.0012)&((off[i]>.0045)|(y[i]<.072))
        print('well scraps',loose.sum(),'deepest mm',(fit-y)[loose].max()*1000 if loose.any() else 0);m.P[loose,1]=fit[loose]-.0002;m.N[loose]=[0,-1,0]
def vulcan():
    m=Model(SOURCE);m.color=half(m.color,2048);m.mr=half(m.mr,1024);transform_vulcan(m);tuck_wells(m);m.json['nodes']=[{'name':'Freewing_Vulcan_70mm','mesh':0}];m.json['meshes'][0]['name']='Freewing_Vulcan_70mm_Mesh'
    axis=lambda z:np.interp(z,[-.60,-.45,-.20,.5],[.108,.125,.150,.150])
    loft(m,(-.585,-.200),axis,.009,lambda x,y,z:np.clip((y-.0935)/.004,0,1))
    m.fields=[loft(m,(-.085,.345),axis,.018,lambda x,y,z:np.clip((y-np.interp(z,[-.1,.1,.19,.24],[.137,.137,.130,.110]))/.006,0,1)*(np.abs(x)<.1)*np.clip((.345-z)/.03+(np.abs(x)-.018)/.01,0,1))]
    s=Paint(m,[(226,156,32),(178,177,177),(18,39,82),(44,43,46),(10,9,11),(230,232,232)]);Y,Gy,B,C,K,W=range(6)
    tri,bc,_=raster(m.T,m.F,2048);s.N=unit((m.N[m.F[tri[s.yy,s.xx]]]*bc[s.yy,s.xx][:,:,None]).sum(1))
    top=(s.N[:,1]>.3)&(s.y>.0965);ax=np.abs(s.x)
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
    # Tailplane trim, mirrored.
    tail=(ax>.036)&(s.y>.14)&(s.y<.19)&(s.N[:,1]>-.15)&(s.z>.438)&(s.z<.60);s.fill(tail&(s.N[:,1]>.25)&((s.label()==B)|(s.label()==K))&~((ax<.04)&(s.z<.48)),Y)
    for p in ([(.027,.498),(.066,.5035),(.2036,.5555),(.124,.487),(.124,.46),(.30,.46),(.30,.5975),(.2235,.5817),(.069,.5125),(.0738,.5245),(.054,.509)],
              [(.0405,.4475),(.1035,.487),(.1035,.440),(.1215,.440),(.1215,.5085),(.1035,.4915)]):s.poly(tail,ax,s.z,p,B)
    # Side stripes: one clean set of straight lines for both sides.
    from scipy.interpolate import PchipInterpolator as curve
    out=s.N[:,0]*np.sign(s.x);side=(out>.2)&(ax<.095)&(s.y>.1)&~jet
    lo=curve([-.63,-.5,-.3,-.114,-.113,0,.15,.24,.40,.60],[.1045,.109,.1165,.1215,.126,.1315,.1330,.1225,.1275,.136]);hi=curve([-.63,-.5,-.3,-.114,-.113,0,.2,.428,.43,.47,.60],[.1115,.1205,.133,.1405,.146,.1535,.164,.1735,.1735,.158,.1595])
    wing_root=(s.z>-.07)&(s.z<.17)&(s.y<.1335);rod=(s.z>.47)&(s.y>.1575)
    band=side&(s.y>lo(s.z))&(s.y<hi(s.z))&~wing_root&~rod;s.fill(band,Y)
    for p,c in (([(-.612,.1085),(-.5,.1180),(-.4,.1255),(-.3,.1305),(-.1135,.1375),(-.1135,.1325),(-.3,.1262),(-.4,.1218),(-.5,.1160)],B),
                ([(-.585,.1095),(-.5,.1148),(-.4,.1203),(-.3,.1240),(-.1135,.1297),(-.1135,.1248),(-.3,.1197),(-.4,.1165),(-.5,.1118)],Gy),
                ([(-.1135,.1428),(0,.1508),(.1,.1560),(.2,.1617),(.3,.1670),(.423,.1717),(.414,.1610),(.3,.1568),(.2,.1530),(.1,.1478),(0,.1445),(-.1135,.1372)],B),
                ([(-.1135,.1350),(0,.1422),(.1,.1462),(.2,.1510),(.3,.1550),(.4,.1590),(.3,.1445),(.255,.1283),(.3,.1297),(.4,.1352),(.5,.1438),(.58,.1500),(.58,.1400),(.5,.1380),(.4,.1305),(.3,.1267),(.237,.1262),(.285,.1437),(.2,.1405),(.1,.1368),(0,.1342),(-.1135,.1292)],Gy),
                ([(.268,.1300),(.4,.1410),(.5,.1508),(.58,.1565),(.58,.1525),(.5,.1455),(.4,.1368)],B)):s.poly(side&~wing_root&~rod,s.z,s.y,p,c)
    # Canopy: one even smoked tint with a smooth outline and a thin seam.
    q=np.array([(-.437,.1632),(-.40,.1648),(-.35,.1672),(-.27,.1715),(-.20,.1747),(-.16,.1785),(-.139,.1838),(-.124,.194),(-.115,.207),(-.103,.221),(-.0915,.2335)])
    u=np.linspace(0,1,120);e=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))];e/=e[-1];edge=np.stack([curve(e,q[:,0])(u),curve(e,q[:,1])(u)],1)
    hull=(ax<.05)&(s.z<-.06)&(s.y>.158);s.fill(hull&(s.label()!=Y),Y);tint=(33,34,37)
    s.poly(hull,s.z,s.y,[*map(tuple,edge),(-.085,.27),(-.437,.27)],tint)
    t=np.gradient(edge,axis=0);t/=np.linalg.norm(t,axis=1,keepdims=True);seam=edge+np.stack([t[:,1],-t[:,0]],1)*.0042;s.line(hull,s.z,s.y,[tuple(w) for w in seam[::4]],.0007,(150,98,18))
    # Two ragged grey chips under the belly.
    s.fill(s.box(x=(-.06,.06),y=(-1,.1),z=(.135,.18))&(s.N[:,1]<-.5)&(s.label()!=Y),Y)
    s.decal('top',(.212,.1215),.165,text('Vulcan',EX,(19,40,83),axis=[900],stroke=18,edge=(238,241,240),shear=.15,track=6),-15)
    s.decal('top',(.246,.1615),.150,text('HIGH PERFORMANCE SPORT JET',EX,(238,241,240),axis=[800],stroke=14,edge=(19,40,83),track=10),-15)
    j=text('70MM SPORT JET',MO,(238,241,240),axis=[800],stroke=12,edge=(30,30,34))
    s.decal('left',(0,.1605),.165,j,2.5);s.decal('right',(0,.1605),.165,j,-2.5)
    s.finish()
    # Even gloss per paint instead of smudges.
    Lr,g=(s.C.sum(1)<115)&hull,(s.yy//2,s.xx//2)
    for z in (Lr,(s.y>.1)&~Lr&~jet&~rod):
        mr=m.mr[g][z];m.mr[g[0][z],g[1][z]]=np.median(mr,0).astype(np.uint8)
    fine=lambda P:((P[:,1]<.088)|((P[:,2]>.5)&(np.abs(P[:,0])<.036)&(P[:,1]>.10)&(P[:,1]<.20))).astype(float)
    def skin(P,N):
        """Plain skin away from hinges, lips, seams between bodies and edges."""
        x,y,z=np.abs(P[:,0]),P[:,1],P[:,2];le=-.055+.515*(x-.085);hinge=.1826+.118*(x-.0815)
        q=(z<-.205)&(y>.0925)|(z<-.085)&(y>.178)&(x<.046)|(x<.1)&(y>.138)&(z>-.078)&(z<.33)
        q|=(z>-.10)&(z<.42)&(y>.138)&(y<.178)&(x>.03)&(x<.1)|(z>.195)&(z<.53)&(y>.1)&(y<.148)&(x<.075)
        q|=(x<.07)&(y<.105)&((z>-.10)&(z<.04)|(z>.19)&(z<.55))
        q|=(x>.105)&(x<.50)&(z>le+.012)&(z<hinge-.004)&((N[:,1]>.5)|(N[:,1]<-.5)&(z<.14)&((x>.205)|(z<.03)))
        q|=(x<.02)&(y>.235)&(z>.42+(y-.25)*.5)&(z<.520)
        q|=(x>.1)&(x<.158)&(z>.03)&(z<.14)&(N[:,1]<-.5)&(y>.088)
        lofted=(x<.1)&(y>.143)&(z>-.073)&(z<.33);return np.where(lofted,.99,q.astype(float))
    m.soft=skin;return m,fine
if __name__=='__main__':
    n,SOURCE,out=sys.argv[1:4];m,fine=globals()[n]()
    if fine:smooth_shape(m,fine,soft=getattr(m,'soft',None),fields=getattr(m,'fields',()),limit=.003,nsize=2048)
    m.save(out,(90,88,88))

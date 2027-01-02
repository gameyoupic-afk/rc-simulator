"""Step 4: simplify, project the bake, add levers, sticks and sliders as parts of their own, write the GLB."""
import numpy as np,fast_simplification as fs,io,sys
from PIL import Image
from scipy.spatial import cKDTree
from common import glb
S=.25                      # source units to the metres of the other radio
Z=np.load('clean.npz');P=Z['P'].astype('f8');N=Z['N'];C=Z['C'].astype(float);I=Z['I']
v,f=fs.simplify(P.astype('f4'),I.astype('i4'),target_count=int(sys.argv[1]) if len(sys.argv)>1 else 40000)
v=v.astype(float);tree=cKDTree(P);_,q=tree.query(v);n=N[q]
fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]);fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-12
c=v[f].mean(1)
px=lambda p,d:((d*p[...,0]+.38)/.76,(1.0876-p[...,1])/1.0916)
def depth(side):
    a=np.asarray(Image.open(side+'_depth.png').convert('L')).astype(float)/255*.6-.3;return a
seen={}
for side,d in(('front',1),('back',-1)):
    a=depth(side);u,w=px(c,d);zz=a[np.clip((w*a.shape[0]).astype(int),0,a.shape[0]-1),np.clip((u*a.shape[1]).astype(int),0,a.shape[1]-1)]
    seen[side]=(d*fn[:,2]>.22)&(d*(zz-c[:,2])<.008)
fr=seen['front'];ba=seen['back']&~fr;rest=~fr&~ba
hr=np.minimum(np.hypot(abs(c[:,0])-.276,c[:,1]-.652),np.hypot(abs(c[:,0])-.216,c[:,1]-.66))
rest&=~((hr<.042)&(c[:,2]<-.1))
for x0 in(-.2185,.2165):
    w_=(abs(c[:,0]-x0)<.040)&(abs(c[:,1]-.4705)<.0155)&(c[:,2]>.02);fr&=~w_;rest&=~w_
print('faces',len(f),fr.sum(),ba.sum(),rest.sum())
def island(mask,d,off):
    u,i=np.unique(f[mask],return_inverse=True);a,b=px(v[u],d);return v[u],n[u],np.c_[off[0]+a*off[2],off[1]+b*off[3]],i.reshape(-1,3)
# atlas: front 912x1310, back half size beside it
AW,AH=1376,1312
A=Image.new('RGB',(AW,AH),(176,183,196));M=Image.new('RGB',(AW,AH),(128,128,255));R=Image.new('RGB',(AW,AH),(255,140,0))
def mend(im):
    # the pressed-flat areas of the back take the shade of the skin around them
    from scipy.ndimage import gaussian_filter as g
    a=np.asarray(im).astype(float);h,w=a.shape[:2];yy,xx=np.mgrid[0:h,0:w];X=.38-(xx+.5)/w*.76;Y=1.0876-(yy+.5)/h*1.0916
    r=np.minimum(np.hypot(abs(X)-.276,Y-.652),np.hypot(abs(X)-.216,Y-.66));hole=(r<.041)|((abs(X)>.19)&(abs(X)<.315)&(Y>.655)&(Y<.708))
    ok=(~hole&(Y<.70)&(abs(X)<.325)&(abs(X)>.165)&(Y>.58)).astype(float);s=.02/.76*w;m=g(ok,s)+1e-9
    f=np.stack([g(a[...,i]*ok,s)/m for i in range(3)],2);return Image.fromarray(np.where(hole[...,None],f,a).astype('u1'))
def nrm(side):
    a=np.asarray(Image.open(side+'_normal.png').convert('RGB')).astype(float)
    if side=='back':a[...,0]=255-a[...,0];a[...,2]=255-a[...,2]   # view space to object space
    im=Image.fromarray(a.astype('u1'));return mend(im) if side=='back' else im
def dilate(im,mask):
    from scipy.ndimage import distance_transform_edt as edt
    k=edt(~mask,return_distances=False,return_indices=True);return Image.fromarray(np.asarray(im)[k[0],k[1]])
for side,x,(w,h) in(('front',0,(912,1310)),('back',916,(456,655))):
    m=np.asarray(Image.open(side+'_depth.png').convert('L'))>0
    from scipy.ndimage import binary_erosion
    m=binary_erosion(m,iterations=2)
    col=dilate(mend(Image.open(side+'_paint.png')) if side=='back' else Image.open(side+'_paint.png'),m).resize((w,h),Image.LANCZOS);A.paste(col,(x,0));M.paste(dilate(nrm(side),m).resize((w,h),Image.LANCZOS),(x,0))
    l=np.asarray(col).astype(float).mean(2);k=np.clip((l-90)/60,0,1)
    R.paste(Image.fromarray(np.stack([np.full_like(l,255),150-k*45,k*120],2).astype('u1')),(x,0))
p1=island(fr,1,(0,0,912/AW,1310/AH));p2=island(ba,-1,(916/AW,0,456/AW,655/AH))
body=dict(P=np.r_[p1[0],p2[0]]*S,N=np.r_[p1[1],p2[1]],U=np.r_[p1[2],p2[2]],I=np.r_[p1[3],p2[3]+len(p1[0])],mat=0)
# the other faces: one flat paint per face, taken from the source colours
lin=lambda c:np.where(np.asarray(c)/255<.04045,np.asarray(c)/255/12.92,((np.asarray(c)/255+.055)/1.055)**2.4)*255
SIL,BLK=lin([176,183,196]),lin([30,31,36])
_,k=tree.query(np.r_[c[rest],v[f[rest]].reshape(-1,3)*.5+np.repeat(c[rest],3,0)*.5],k=1);g=C[k].mean(1).reshape(4,-1) if 0 else C[k].mean(1)
m=rest.sum();light=(g[:m]+g[m:].reshape(m,3).sum(1))/4>95
cc=c[rest];dk=(cc[:,1]<.034)&(abs(cc[:,0])<.26)
for x0 in(-.2185,.2165):dk|=(np.hypot(cc[:,0]-x0,cc[:,1]-.47)<.1085)&(cc[:,2]>0)
paint=np.where((light&~dk)[:,None],SIL,BLK)
parts=[dict(P=v[f[rest]].reshape(-1,3),N=n[f[rest]].reshape(-1,3),C=np.repeat(paint,3,0),I=np.arange(3*m).reshape(-1,3))]
# --- simple solids ---------------------------------------------------------
def loft(sections,col,flat=False):
    """sections: list of Nx3 rings, closed with caps"""
    n_=len(sections[0]);V=[];T=[]
    def tri(a,b,c_):T.append((len(V),len(V)+1,len(V)+2));V.extend((a,b,c_))
    for a,b in zip(sections,sections[1:]):
        for i in range(n_):
            j=(i+1)%n_;tri(a[i],a[j],b[j]);tri(a[i],b[j],b[i])
    for s,o in((sections[0],-1),(sections[-1],1)):
        m=s.mean(0)
        for i in range(n_):
            j=(i+1)%n_;tri(*((m,s[i],s[j]) if o>0 else (m,s[j],s[i])))
    V=np.array(V);T=np.array(T);fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]);fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-12
    Nn=np.repeat(fn,3,0)
    if not flat:
        key=np.round(V,7);_,inv=np.unique(key,axis=0,return_inverse=True);inv=inv.reshape(-1);o=Nn.copy()
        for a in range(len(V)):pass
        # average normals of neighbours less than 40 degrees apart
        order=np.argsort(inv);st=np.searchsorted(inv[order],np.arange(inv.max()+2))
        for g_ in range(inv.max()+1):
            ids=order[st[g_]:st[g_+1]];w=Nn[ids]@Nn[ids].T>.75;o[ids]=w@Nn[ids]
        Nn=o/np.linalg.norm(o,axis=1,keepdims=True)
    return dict(P=V,N=Nn,C=np.tile(np.asarray(col,float),(len(V),1)),I=T)
def circ(r,z,k=24,axis='z',ph=0,rr=None):
    a=np.arange(k)/k*2*np.pi+ph;r=np.asarray(r)*np.ones(k)
    p=np.c_[r*np.cos(a),r*np.sin(a),np.full(k,z)]
    return p if axis=='z' else p[:,[2,0,1]]
def rect(w,h,z,e=.25):
    x,y=w/2,h/2;b=min(x,y)*e;return np.array([(x,-y+b,z),(x,y-b,z),(x-b,y,z),(-x+b,y,z),(-x,y-b,z),(-x,-y+b,z),(-x+b,-y,z),(x-b,-y,z)])
def merge(ms,mat=None):
    o={k:np.concatenate([m[k] for m in ms]) for k in('P','N','C')};b=0;t=[]
    for m in ms:t.append(m['I']+b);b+=len(m['P'])
    o['I']=np.concatenate(t);o['P']=o['P']*S
    key=np.c_[np.round(o['P'],6),np.round(o['N'],2),np.round(o['C'])][o['I'].reshape(-1)];_,a,inv=np.unique(key,axis=0,return_index=True,return_inverse=True)
    a=o['I'].reshape(-1)[a];o.update(P=o['P'][a],N=o['N'][a],C=o['C'][a],I=inv.reshape(-1,3))
    if mat is not None:o['mat']=mat
    return o
def move(m,R=None,t=(0,0,0)):
    R=np.eye(3) if R is None else R;return dict(m,P=m['P']@R.T+np.array(t),N=m['N']@R.T)
def frame(z,x=(1,0,0)):
    z=np.array(z,float);z/=np.linalg.norm(z);y=np.cross(z,x);y/=np.linalg.norm(y);return np.c_[np.cross(y,z),y,z]
CHR,MID,DRK=lin([214,219,228]),lin([120,125,136]),lin([12,12,15])
# a sheet just under the mended skin, for the pinholes simplification leaves there
K=np.load('skin.npy')
for sx in(-1,1):
    gx,gy=np.meshgrid(np.linspace(-.062,.062,9),np.linspace(-.034,.034,6));gx,gy=gx.ravel(),gy.ravel();k=K*[1,sx,1,1,sx,1]
    V=np.c_[gx+sx*.246,gy+.656,k[0]+k[1]*gx+k[2]*gy+k[3]*gx*gx+k[4]*gx*gy+k[5]*gy*gy+.0016];T=[]
    for j_ in range(5):
        for i_ in range(8):q0=j_*9+i_;T+=[(q0,q0+9,q0+1),(q0+1,q0+9,q0+10)]
    parts.append(dict(P=V,N=np.tile([0,0,-1.],(len(V),1)),C=np.tile(SIL*.72,(len(V),1)),I=np.array(T)))
# slide levers LS and RS on the back, beside the grips (manual page 17)
for sx in(-1,1):
    cx,cy=sx*.262,.545;near=(np.hypot(P[:,0]-cx,P[:,1]-cy)<.05)&(P[:,2]<-.1);d=P[near]-[cx,cy,0];k=np.linalg.lstsq(np.c_[np.ones(len(d)),d[:,:2]],d[:,2],rcond=None)[0]
    Rm=frame((k[1],k[2],-1));t=(cx,cy,k[0]-.001)
    parts.append(move(loft([rect(.036,.094,-.006,.5),rect(.036,.094,.003,.5),rect(.032,.090,.005,.5)],SIL*.8),Rm,t))
    parts.append(move(loft([rect(.022,.078,.0045,.4),rect(.022,.078,.0056,.4)],DRK,True),Rm,t))
    parts.append(move(loft([rect(.020,.024,.005),rect(.020,.022,.016),rect(.017,.018,.020)],BLK),Rm,t))
    for i in range(4):parts.append(move(loft([rect(.019,.002,.0195),rect(.018,.0012,.022)],MID,True),Rm,np.array(t)+Rm@np.array([0,(i-1.5)*.0045,0])))
nodes=[dict(name='body',mesh=body)]
# dark cups under the levers and behind the sticks
GX=(-.2185,.2165)
for x0 in GX:parts.append(move(loft([rect(.100,.046,.0,.1),rect(.100,.046,.004,.1)],DRK,True),None,(x0,.4705,.03)))
# collars that close the cut shoulder boots
UP={-1:np.array([-.34,.94,0]),1:np.array([.34,.94,0])}
for sx in(-1,1):
    for z0 in(.0285,-.0915):
        parts.append(move(loft([circ(.0215,-.012),circ(.0205,.002),circ(.0165,.006),circ(.0125,.006)],MID),frame(UP[sx]),(sx*.3255,.7045,z0)))
        parts.append(move(loft([circ(.012,.0055),circ(.012,.0066)],DRK,True),frame(UP[sx]),(sx*.3255,.7045,z0)))
for sx in(-1,1):
    for cx,cy in((.276,.652),(.2175,.6585)):parts.append(move(loft([circ(.013,0),circ(.013,.002)],DRK,True),None,(sx*cx,cy,.1215)))
nodes.append(dict(name='detail',mesh=merge(parts,1)))
def lever(L,d):
    # flat bat, wider toward the tip, standing off the swing axis (x)
    R_=frame(d);return merge([move(loft([rect(.0075,.0075,-.004),rect(.0085,.0075,L*.35),rect(.0165,.0085,L*.92),rect(.0165,.0085,L-.002),rect(.0135,.006,L)],CHR),R_)],1)
SHORT,LONG=.064,.100
sw={'SA':((-.276,.652,.116),SHORT,(0,0,1)),'SB':((-.2175,.6585,.118),LONG,(-.05,0,1)),'SC':((.2175,.6585,.118),LONG,(.05,0,1)),'SD':((.276,.652,.116),SHORT,(0,0,1)),
 'SE':((-.3265,.703,.0285),SHORT,(-.50,.87,0)),'SF':((-.3235,.703,-.0915),LONG,(-.36,.93,0)),'SG':((.3265,.703,.0285),SHORT,(.50,.87,0)),'SH':((.3235,.703,-.0915),LONG,(.36,.93,0))}
for k,(t,L,d) in sw.items():nodes.append(dict(name='sw_'+k,mesh=lever(L,d),translation=[a*S for a in t]))
star=lambda r,a:np.where(np.arange(24)%3==0,r*.84,r)
for side,x0 in zip('LR',GX):
    i=len(nodes)
    nodes.append(dict(name='stick_'+side,mesh=merge([loft([circ(.0062,.0),circ(.0062,.098)],CHR),
      loft([circ(.0085,.094),circ(star(.0135,0),.099),circ(star(.0135,0),.128),circ(star(.0115,0),.133),circ(.006,.1335),circ(.0052,.129)],CHR,True),
      loft([circ(.005,.1285),circ(.005,.1295)],DRK,True)],1)))
    a=np.linspace(-1.2,1.2,15);arc=lambda r,x:np.c_[np.full(15,x),r*np.sin(a),r*np.cos(a)]
    half=lambda r,x:np.r_[arc(r,x),[[x,r*.9,-.002],[x,-r*.9,-.002]]][::-1]
    nodes.append(dict(name='gimbal_'+side,children=[i],translation=[x0*S,.4705*S,.045*S],mesh=merge([loft([half(.0215,-.043),half(.0215,-.0135)][::1],CHR),loft([half(.0215,.0135),half(.0215,.043)],CHR),loft([half(.019,-.0135),half(.019,.0135)],MID)],1)))
lw,lh=.1955,.1125
nodes.append(dict(name='LCD',translation=[-.0005*S,.1705*S,.1232*S],mesh=dict(P=np.array([(-lw,-lh,0),(lw,-lh,0),(lw,lh,0),(-lw,lh,0)])*S,N=np.tile([0,0,1.],(4,1)),U=np.array([(0,1),(1,1),(1,0),(0,0)],float),I=np.array([(0,1,2),(0,2,3)]),mat=2)))
def enc(im,q,t='JPEG'):
    b=io.BytesIO();im.save(b,t,quality=q,subsampling=0 if q>85 else 2);return b.getvalue()
ims=[('t_color','image/jpeg',enc(A,86)),('t_normal','image/jpeg',enc(M,88)),('t_orm','image/jpeg',enc(R,70))]
mats=[{'name':'T18SZ','pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':2}},'normalTexture':{'index':1},'extras':{'objectSpaceNormals':True}},
 {'name':'detail','pbrMetallicRoughness':{'metallicFactor':.47,'roughnessFactor':.42}},
 {'name':'LCD','emissiveFactor':[.05,.05,.05],'pbrMetallicRoughness':{'baseColorFactor':[0,0,0,1],'metallicFactor':0,'roughnessFactor':.35}}]
kids=[i for i in range(len(nodes)) if not nodes[i]['name'].startswith('stick_')]
nodes.append(dict(name='T18SZ',children=kids))
out=sys.argv[2] if len(sys.argv)>2 else 't18sz_web.glb'
glb(out,nodes,mats,ims,[{'source':i,'sampler':0} for i in range(3)],[{'minFilter':9987,'magFilter':9729,'wrapS':33071,'wrapT':33071}])
import os;print(os.path.getsize(out),'bytes',sum(len(n['mesh']['I']) for n in nodes if 'mesh' in n),'triangles')
# where each control is on the 192x277 mm picture: percent of width and height
h0,h1,w=-.0015,.2755,.192
for k,(t,L,d) in sw.items():
    tip=np.array(t)+np.array(d)/np.linalg.norm(d)*L*.6;m=(tip+0)*S;print(k,round(50+m[0]/w*100,1),round((h1-m[1])/(h1-h0)*100,1))
for k,x,y in(('LX',GX[0],.47),('RX',GX[1],.47),('LD',-.0685,.675),('RD',.0585,.675),('LS',-.365,.545),('RS',.365,.545)):print(k,round(50+x*S/w*100,1),round((h1-y*S)/(h1-h0)*100,1))

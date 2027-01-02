"""Ground obstacles from their source GLBs: a tank truck and a green steel container.

  python3 obstacles.py truck|container SOURCE.glb OUTPUT.glb

Writes OUTPUT.glb for close views and OUTPUT_far.glb for the distance. Both stand on y=0, centred
on x and z, and face +Z.  Sizes: the truck's body is 2.5 m wide (the European limit that the Volvo
FH is built to), the container 2.4 m (usual for hook-lift and compactor containers); the other
lengths follow from the models.

The scans have thousands of tiny texture islands, which tear when the mesh is reduced. So the bare
shape is reduced, unwrapped again, and every texel is read from the nearest place of the scan.
Needs the packages of aircraft.py (without meshoptimizer), fast_simplification and xatlas.
"""
import sys
import fast_simplification,xatlas
from scipy.spatial import cKDTree
from refine import *
from shape import dilate
def drop(m,faces):m.F=m.F[~faces]
def add(m,P,N,T,F):m.F=np.vstack([m.F,F+len(m.P)]);m.P=np.vstack([m.P,P]);m.N=np.vstack([m.N,N]);m.T=np.vstack([m.T,T])
def piece(m,faces):
    u,i=np.unique(m.F[faces],return_inverse=True);return m.P[u],m.N[u],m.T[u],i.reshape(-1,3)
def truck(m,xc=-.0068):
    """The scan has no right wheel and mudguard on the first rear axle: mirror the left ones."""
    x,y,z=m.P[m.F].mean(1).T;drop(m,(x<-.069)&(y>.066)&(y<.115)&(z>-.2175)&(z<-.199))   # lamp of the next mudguard
    x,y,z=m.P[m.F].mean(1).T;P,N,T,F=piece(m,(x>.069)&(y<.1165)&(z>-.2175)&(z<-.088))
    add(m,P*[-1,1,1]+[2*xc,0,0],N*[-1,1,1],T,F[:,[0,2,1]]);return 2.5/.2664,(-.0068,.0520)
def container(m):
    """The pilot's container (2027-01-02): both ends closed, and a lid of two leaves that are
    hinged on the side walls and open in the middle. The scan has one open end and lids hinged
    on one side; the closed end is mirrored and each lid becomes a pair of narrower leaves."""
    lo,hi=m.P.min(0),m.P.max(0);zc=ZC
    x,y,z=m.P[m.F].mean(1).T
    wall=piece(m,(np.abs(x+.0006)<.255)&(y>.065)&(y<.50)&(z<WALL))
    P,N,T,F=wall;add(m,P*[1,1,-1]+[0,0,2*zc],N*[1,1,-1],T,F[:,[0,2,1]])
    x,y,z=m.P[m.F].mean(1).T;lid=(np.abs(x)<.2)&(y>LID);P,N,T,F=piece(m,lid);drop(m,lid)
    # Lid frame: a runs from the hinge to the free edge, b is the height above the leaf.
    a0=np.arctan2(TIP[1]-HINGE[1],HINGE[0]-TIP[0]);c,s=np.cos(a0),np.sin(a0);d=P[:,:2]-HINGE
    a=-d[:,0]*c+d[:,1]*s;b=d[:,0]*s+d[:,1]*c;na=-N[:,0]*c+N[:,1]*s;nb=N[:,0]*s+N[:,1]*c
    width=np.percentile(a,99.5);k=LEAF/width;print('lid angle',np.degrees(a0),'width',width,'z',P[:,2].min(),P[:,2].max())
    for side in(1,-1):
        Q=np.stack([side*(SIDE-(a*k*c-b*s)),RAIL+a*k*s+b*c,P[:,2]],1);M=unit(np.stack([-side*(na/k*c-nb*s),na/k*s+nb*c,N[:,2]],1))
        add(m,Q-[.0006,0,0],M,T,F if side>0 else F[:,[0,2,1]])
    return 2.4/.558,(-.0006,(lo[2]+hi[2])/2)
ZC,WALL,LID,HINGE,TIP,LEAF,SIDE,RAIL=.0065,-.36,.532,np.array([.135,.548]),np.array([-.158,.675]),.262,.262,.536
def crease(P,F,angle=42):
    """Vertex normals that stay sharp at folds. Returns one normal per corner."""
    fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);u=unit(fn);key=np.unique(np.round(P,5),axis=0,return_inverse=True)[1].ravel()[F]
    o=np.argsort(key.ravel(),kind='stable');k=key.ravel()[o];first=np.r_[0,np.nonzero(np.diff(k))[0]+1,len(k)];out=np.zeros((F.size,3));cs=np.cos(np.radians(angle))
    for a,b in zip(first,first[1:]):
        t=o[a:b];f=t//3;w=(u[f]@u[f].T)>cs;out[t]=w@fn[f]
    return unit(out).reshape(-1,3,3)
@njit(parallel=True,cache=True)
def depths(Q,F,n):
    """One picture per direction (Q: directions x points x 3): which face is in front at each pixel."""
    ids=np.full((len(Q),n,n),-1,np.int32)
    for k in prange(len(Q)):
        far=np.full((n,n),-1e9)
        for t in range(len(F)):
            a=Q[k,F[t,0]];b=Q[k,F[t,1]];c=Q[k,F[t,2]];d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
            if abs(d)<1e-9:continue
            for y in range(max(0,int(np.ceil(min(a[1],b[1],c[1])))),min(n-1,int(np.floor(max(a[1],b[1],c[1]))))+1):
                for x in range(max(0,int(np.ceil(min(a[0],b[0],c[0])))),min(n-1,int(np.floor(max(a[0],b[0],c[0]))))+1):
                    v=((x-a[0])*(c[1]-a[1])-(y-a[1])*(c[0]-a[0]))/d;w=((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))/d
                    if v<-1e-6 or w<-1e-6 or v+w>1+1e-6:continue
                    z=a[2]+(b[2]-a[2])*v+(c[2]-a[2])*w
                    if z>far[y,x]:far[y,x]=z;ids[k,y,x]=t
    return ids
def outside(V,F,n=1400):
    """Faces that can be seen from level height or above, from any side."""
    Q=[];g=(1+5**.5)/2
    for i in range(90):
        h=-.08+1.08*(i+.5)/90;a=2*np.pi*i/g;d=np.array([np.cos(a)*np.sqrt(1-h*h),h,np.sin(a)*np.sqrt(1-h*h)])
        x=unit(np.cross([0,1,0],d));y=np.cross(d,x);q=V@np.stack([x,y,d],1);q[:,:2]=(q[:,:2]-q[:,:2].min(0))/np.ptp(q[:,:2],0).max()*(n-2)+.5;Q.append(q)
    seen=np.zeros(len(F),bool);i=np.unique(depths(np.array(Q),F.astype(np.int64),n));seen[i[i>=0]]=True
    return seen
def light(m,tree,src,faces,size,name,out,agg=4):
    w,i=np.unique(np.round(m.P,5),axis=0,return_inverse=True);F=i.ravel()[m.F];F=F[(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2])]
    V,F=fast_simplification.simplify(w.astype(np.float32),F.astype(np.int32),target_count=faces,agg=agg);V=V.astype(float);print(name,'reduced to',len(F),end=', ');F=F[outside(V,F)]
    F=F[np.linalg.norm(np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]),axis=1)>1e-9]
    at=xatlas.Atlas();at.add_mesh(V.astype(np.float32),F.astype(np.uint32));po=xatlas.PackOptions();po.resolution=size;po.padding=3;po.bilinear=True;at.generate(xatlas.ChartOptions(),po)
    vm,f,uv=at[0];print('atlas',at.width,at.height,'charts',at.chart_count,'used',round(at.utilization,2));uv=uv*[at.width,at.height]/max(at.width,at.height);P=V[vm];N=crease(P,f.astype(int))
    key=np.c_[f.reshape(-1),np.round(N.reshape(-1,3),3)];_,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True)
    r=Model.__new__(Model);c=f.reshape(-1)[first];r.P,r.N,r.T=P[c],N.reshape(-1,3)[first],uv[c].astype(float);r.F=inv.reshape(-1,3);r.M=np.zeros(len(f),int);r.parts=[(0,len(c))]
    tri,bc,_=raster(r.T,r.F,size);ok=tri>=0;yy,xx=np.nonzero(ok);t=tri[yy,xx];b=bc[yy,xx][:,:,None];p=(r.P[r.F[t]]*b).sum(1);n=unit((r.N[r.F[t]]*b).sum(1))
    d,j=tree.query(np.hstack([p,n*NW]),k=4,workers=-1);w=1/(d+.002)**2;w=(w/w.sum(1,keepdims=True))[:,:,None]
    col,mr,nor=[(a[j]*w).sum(1) for a in src];nor=unit(nor);nor=unit(nor+n*np.maximum(0,.35-(nor*n).sum(1))[:,None])
    def image(v):o=np.zeros((size,size,3),np.uint8);o[yy,xx]=np.clip(np.round(v),0,255);return dilate(o,ok)
    T,B=frame(r.P,r.T,r.F,t,n);tt,bb,tb,st,sb=[(q*h).sum(1) for q,h in((T,T),(B,B),(T,B),(nor,T),(nor,B))];q=np.maximum(tt*bb-tb*tb,1e-4)
    e=unit(np.stack([(st*bb-sb*tb)/q,-(sb*tt-st*tb)/q,np.maximum((nor*n).sum(1),.12)],1))
    small=lambda im,k:np.array(Image.fromarray(im).resize((size//k,size//k),Image.BOX))
    r.color=image(col);r.mr=small(image(mr),2);r.nmap=small(image((e+1)*127.5),2)
    r.json={'materials':m.json['materials'],'scenes':[{'nodes':[0]}],'nodes':[{'name':name,'mesh':0}],'meshes':[{'name':name}]}
    r.save(out,(88,85,90));print(name,len(r.F),'triangles',len(r.P),'vertices, size m',np.ptp(r.P,0).round(2),'low',r.P.min(0).round(2))
NW=.06
def build(kind,src,out):
    m=Model(src);s,(cx,cz)=globals()[kind](m);m.P=(m.P-[cx,m.P[:,1].min(),cz])*s
    # Mirrored pieces share texels with their originals, so sample triangles instead of texels.
    A=np.linalg.norm(np.cross(m.P[m.F[:,1]]-m.P[m.F[:,0]],m.P[m.F[:,2]]-m.P[m.F[:,0]]),axis=1);rng=np.random.default_rng(1);k=6000000
    t=np.r_[np.arange(len(m.F)),rng.choice(len(m.F),k,p=A/A.sum())];r1,r2=np.sqrt(rng.random(len(t))),rng.random(len(t));b=np.stack([1-r1,r1*(1-r2),r1*r2],1)[:,:,None]
    f=m.F[t];P=(m.P[f]*b).sum(1);N=unit((m.N[f]*b).sum(1));uv=(m.T[f]*b).sum(1)
    pick=lambda im:im[np.clip((uv[:,1]*len(im)).astype(int),0,len(im)-1),np.clip((uv[:,0]*len(im)).astype(int),0,len(im)-1)].astype(float)
    nm=pick(m.nmap)/127.5-1;T=np.zeros_like(P);B=np.zeros_like(P)
    for a in range(0,len(t),1000000):q=slice(a,a+1000000);T[q],B[q]=frame(m.P,m.T,m.F,t[q],N[q])
    src=(pick(m.color),pick(m.mr),unit(T*nm[:,:1]-B*nm[:,1:2]+N*nm[:,2:]));tree=cKDTree(np.hstack([P,N*NW]))
    near,far=(50000,11000) if kind=='truck' else (30000,9000)
    light(m,tree,src,near,2048,kind,out);light(m,tree,src,far,1024,kind+'-far',out.replace('.glb','_far.glb'),5.5)
if __name__=='__main__':build(*sys.argv[1:4])

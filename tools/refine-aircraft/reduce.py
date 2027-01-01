from refine import *
import os,subprocess,tempfile
HERE=os.path.dirname(os.path.abspath(__file__))
def transform_voodoo(h):
    """Original faces the other way and is 3.9 % larger than the game's 1.10 m model."""
    s=.962364499797227;h.P=h.P*[-s,s,-s]+[-.00126644,0,-.05473838];h.N=unit(h.N*[-1,1,-1]);h.P[:,1]-=h.P[:,1].min()
def split_rotor(h,z=-.4305,hub=(0,.214),r=.0365):
    """Body, spinner and blades as separate parts (same rule as the earlier sealed model)."""
    V=h.P[h.F];rot=(V[:,:,2]<=z).all(1);far=(np.hypot(V[:,:,0]-hub[0],V[:,:,1]-hub[1])>r).any(1);M=np.where(~rot,0,np.where(far,2,1))
    P,N,T,F,K=[],[],[],[],[];h.parts=[];off=0
    for k in range(3):
        f=h.F[M==k];u,i=np.unique(f,return_inverse=True);P.append(h.P[u]);N.append(h.N[u]);T.append(h.T[u]);F.append(i.reshape(-1,3)+off);K.append(np.full(len(f),k));h.parts.append((off,off+len(u)));off+=len(u)
    h.P,h.N,h.T,h.F,h.M=[np.concatenate(x) for x in (P,N,T,F,K)]
    h.json['nodes']=[{'name':'P51_Voodoo_1100mm','mesh':0,'children':[1,2]},{'name':'Spinner','mesh':1},{'name':'Propeller','mesh':2}];h.json['scenes']=[{'nodes':[0]}];h.json['meshes']=[{'name':n,'primitives':h.json['meshes'][0]['primitives']} for n in ('P51_Voodoo_1100mm','Spinner','Propeller')]
def detail_normals(h,size=2048):
    """Object-space normal of the full-resolution surface for every texel."""
    tri,bc,_=raster(h.T,h.F,size);yy,xx=np.nonzero(tri>=0);t=tri[yy,xx];w=bc[yy,xx][:,:,None];N=unit((h.N[h.F[t]]*w).sum(1))
    src=np.array(Image.fromarray(h.nmap).resize((size,size),Image.BOX))[yy,xx]/127.5-1;T,B=frame(h.P,h.T,h.F,t,N)
    out=np.zeros((size,size,3));out[yy,xx]=unit(T*src[:,:1]-B*src[:,1:2]+N*src[:,2:]);return out,tri>=0
def reduce(h,targets,error=.004):
    """Simplify each part with meshoptimizer; h keeps its textures."""
    P,N,T,F,M=[],[],[],[],[];parts=[];off=0;tmp=tempfile.mkdtemp()
    for k,(a,b) in enumerate(h.parts):
        f=(h.F[h.M==k]-a).astype(np.uint32);n=b-a
        open(tmp+'/in','wb').write(np.array([n,f.size],np.uint32).tobytes()+h.P[a:b].astype(np.float32).tobytes()+np.hstack([h.N[a:b],h.T[a:b]]).astype(np.float32).tobytes()+f.tobytes())
        print(subprocess.check_output(['node',HERE+'/simplify.mjs',tmp+'/in',tmp+'/out',str(targets[k]),str(error)],text=True).strip())
        g=np.fromfile(tmp+'/out',np.uint32).reshape(-1,3);u,i=np.unique(g,return_inverse=True);P.append(h.P[a:b][u]);N.append(h.N[a:b][u]);T.append(h.T[a:b][u]);F.append(i.reshape(-1,3)+off);M.append(np.full(len(g),k));parts.append((off,off+len(u)));off+=len(u)
    h.P,h.N,h.T,h.F,h.M=[np.concatenate(x) for x in (P,N,T,F,M)];h.parts=parts
def encode(h,O,ok):
    from shape import dilate
    size=len(O);tri,bc,_=raster(h.T,h.F,size);yy,xx=np.nonzero((tri>=0)&ok);t=tri[yy,xx];w=bc[yy,xx][:,:,None];N=unit((h.N[h.F[t]]*w).sum(1));S=O[yy,xx];T,B=frame(h.P,h.T,h.F,t,N)
    # Solve in the non-orthogonal tangent frame that three.js reconstructs.
    tt=(T*T).sum(1);bb=(B*B).sum(1);tb=(T*B).sum(1);st=(S*T).sum(1);sb=(S*B).sum(1);d=np.maximum(tt*bb-tb*tb,1e-4)
    x=(st*bb-sb*tb)/d;y=-(sb*tt-st*tb)/d;z=np.maximum((S*N).sum(1),.12);e=unit(np.stack([x,y,z],1));out=np.full((size,size,3),128,np.uint8);out[:,:,2]=255
    out[yy,xx]=np.clip(np.round((e+1)*127.5),0,255);m=np.zeros((size,size),bool);m[yy,xx]=True;h.nmap=dilate(out,m)

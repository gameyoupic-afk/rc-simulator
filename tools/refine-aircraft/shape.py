from refine import *
def clampvec(d,m):
    l=np.linalg.norm(d,axis=1,keepdims=True);return d*np.minimum(1,m/np.maximum(l,1e-12))
def smooth_shape(m,keep,radius=.012,ss=.0035,sr=.4,limit=.002,rounds=3,nsize=1024,ref=None,soft=None,fields=(),wide=(.016,.007,1.1)):
    """keep(P)->0..1 : 1 protects fine parts (gear, propeller, antenna).
    soft(P,N)->0..1 : 1 marks plain skin, where dents are ironed out instead of being taken for edges."""
    soft=soft or (lambda P,N:np.zeros(len(P)))
    def iron(Q,N,Ps,Ns,W,rounds=2):
        q=soft(Q,N)>.995
        if not q.any():return N
        N=N.copy();G=Grid(Ps,wide[0]).args()
        for _ in range(rounds):N[q]=unit(smooth_normals(Q[q],N[q],Ps,Ns,W,G,wide[1],wide[2]))
        return N
    size=2048;tri,bc,_=raster(m.T,m.F,size);ok=tri>=0
    yy,xx=np.nonzero(ok[::2,::2]);t=tri[::2,::2][yy,xx];w=bc[::2,::2][yy,xx]
    FN=unit(np.cross(m.P[m.F[:,1]]-m.P[m.F[:,0]],m.P[m.F[:,2]]-m.P[m.F[:,0]]))
    # A few source triangles are wound backwards; trust the vertex normals for the side.
    VN=unit(m.N[m.F].sum(1));d=(FN*VN).sum(1);FN[d<0]*=-1;FN[np.abs(d)<.5]=VN[np.abs(d)<.5]
    Ps=(m.P[m.F[t]]*w[:,:,None]).sum(1);Ns=FN[t].copy()
    if ref is not None:Ps,Ns=ref
    P0=Ps.copy();W=np.ones(len(Ps));hold=keep(Ps)
    g=Grid(Ps,radius).args();Ns=unit(smooth_normals(Ps,Ns,Ps,Ns,W,g,.0015,.9)*(1-hold[:,None])+Ns*hold[:,None])
    edge=lambda Q,N:ramp(edginess(Q,N,Ps,Ns,g,.003),.12,.35)*(1-soft(Q,N))
    hold=np.maximum(hold,edge(Ps,Ns));free=(1-hold)[:,None]
    for r in range(rounds):
        g=Grid(Ps,radius).args();N2=smooth_normals(Ps,Ns,Ps,Ns,W,g,ss,sr);Ns=unit(N2*free+Ns*hold[:,None])
    Ns=iron(Ps,Ns,Ps,Ns,W,6)
    for r in range(3):
        g=Grid(Ps,radius).args();off=project(Ps,Ns,Ps,Ns,W,g,ss,sr);Ps=P0+clampvec(Ps+off[:,None]*Ns*free-P0,limit)
    g=Grid(Ps,radius).args();V0=m.P.copy();V=V0.copy();hv=keep(V)[:,None]
    NV=smooth_normals(V,m.N.copy(),Ps,Ns,W,g,.0015,.9);hv=np.maximum(hv,edge(V,NV)[:,None])
    for r in range(2):NV=smooth_normals(V,NV,Ps,Ns,W,g,ss,sr)
    NV=iron(V,NV,Ps,Ns,W,1)
    _,inv=np.unique(np.round(V0*1e6).astype(np.int64),axis=0,return_inverse=True);inv=inv.ravel();cnt=np.bincount(inv)
    for r in range(3):
        d=V+project(V,NV,Ps,Ns,W,g,ss,sr)[:,None]*NV*(1-hv)-V0
        d=np.stack([np.bincount(inv,d[:,k])/cnt for k in range(3)],1)[inv];V=V0+clampvec(d,limit)
    NV=unit(NV*(1-hv)+m.N*hv)
    print('moved mm mean/p95/max',*(1000*np.array([np.linalg.norm(V-V0,axis=1).mean(),np.percentile(np.linalg.norm(V-V0,axis=1),95),np.linalg.norm(V-V0,axis=1).max()])))
    # Re-encode the smoothed surface normal against the new vertex normals.
    oldP,oldN=m.P.copy(),m.N.copy()
    tri,bc,_=raster(m.T,m.F,nsize);yy,xx=np.nonzero(tri>=0);t=tri[yy,xx];w=bc[yy,xx][:,:,None]
    at=lambda A:(A[m.F[t]]*w).sum(1)
    Q=at(V);No=unit(at(oldN));src=np.array(Image.fromarray(m.nmap).resize((nsize,nsize),Image.LANCZOS))[yy,xx]/127.5-1
    To,Bo=frame(oldP,m.T,m.F,t,No);detail=unit(To*src[:,:1]-Bo*src[:,1:2]+No*src[:,2:])
    h=keep(at(oldP))[:,None];S=smooth_normals(Q,FN[t],Ps,Ns,W,g,.0015,.9);h=np.maximum(h,edge(Q,S)[:,None]);S=iron(Q,smooth_normals(Q,S,Ps,Ns,W,g,ss*.7,sr),Ps,Ns,W,1)
    S=unit(S*(1-h)+detail*h)
    for field in fields:n,b=field(Q,unit(at(NV)));S=unit(S*(1-b[:,None])+n*b[:,None])
    fn=np.cross(V[m.F[:,1]]-V[m.F[:,0]],V[m.F[:,2]]-V[m.F[:,0]]);mid=V[m.F].mean(1);turn=(unit(fn)*unit(NV[m.F].sum(1))).sum(1)<-.1;turn&=keep(mid)<.5;m.F[turn]=m.F[turn][:,[0,2,1]];print('rewound',turn.sum())
    m.P=V;m.N=NV;Nn=unit(at(NV));Tn,Bn=frame(V,m.T,m.F,t,Nn)
    x=(S*Tn).sum(1)/np.maximum((Tn*Tn).sum(1),1e-9);y=-(S*Bn).sum(1)/np.maximum((Bn*Bn).sum(1),1e-9);z=np.maximum((S*Nn).sum(1),.15)
    enc=unit(np.stack([x,y,z],1));out=np.full((nsize,nsize,3),128,np.uint8);out[:,:,2]=255
    out[yy,xx]=np.clip(np.round((enc+1)*127.5),0,255);m.nmap=dilate(out,tri>=0);return m
def dilate(img,ok):
    from scipy.ndimage import distance_transform_edt
    i=distance_transform_edt(~ok,return_distances=False,return_indices=True);return img[i[0],i[1]]
def loft(m,span,axis,sigma,inside,limit=.005,clip=.0015,end=.012,sym=True):
    """Rebuild a body-of-revolution-like skin: every line along the body (constant angle about axis(z)) is
    refitted with a robust local straight line, so dents vanish while the cross-section keeps its shape.
    inside(x,y,z)->0..1 blends the result in.  Vertices only; nothing beyond `limit` of the fit is touched."""
    from scipy.ndimage import gaussian_filter1d
    tri,bc,_=raster(m.T,m.F,2048);yy,xx=np.nonzero(tri>=0);t=tri[yy,xx];w=bc[yy,xx][:,:,None];P=(m.P[m.F[t]]*w).sum(1);N=unit((m.N[m.F[t]]*w).sum(1))
    def polar(Q):
        h=Q[:,1]-axis(Q[:,2]);return np.arctan2(Q[:,0],h),np.hypot(Q[:,0],h)
    nt,dz=720,.0015;nz=int((span[1]-span[0])/dz)+1;a,r=polar(P);k=(P[:,2]>span[0])&(P[:,2]<span[1])&(N[:,0]*np.sin(a)+N[:,1]*np.cos(a)>.15)&(inside(*P.T)>0)
    a,r,z=a[k],r[k],P[k,2];ia=((a+np.pi)/(2*np.pi)*nt).astype(int)%nt;iz=((z-span[0])/dz).astype(int);key=ia*nz+iz;o=np.lexsort((r,key));key=key[o];r=r[o]
    first=np.r_[0,np.nonzero(np.diff(key))[0]+1];cnt=np.diff(np.r_[first,len(key)]);R=np.zeros(nt*nz);W=np.zeros(nt*nz);R[key[first]]=r[first+(cnt*.8).astype(int)];W[key[first]]=1;R=R.reshape(nt,nz);W=W.reshape(nt,nz)
    if sym:
        b=(nt-1-np.arange(nt));R2,W2=R[b],W[b]
    else:R2,W2=R,W
    Z=np.arange(nz)*dz;g=lambda A:gaussian_filter1d(gaussian_filter1d(A,sigma/dz,axis=1,mode='constant'),.8,axis=0,mode='wrap')
    V1,V2=W.copy(),W2.copy()
    for it in range(6):
        V=V1+V2;Y=V1*R+V2*R2;s0,s1,s2,y0,y1=g(V),g(V*Z),g(V*Z*Z),g(Y),g(Y*Z)
        d=s0*s2-s1*s1;ok=(s0>1e-4)&(d>1e-12);ic=np.where(ok,(s2*y0-s1*y1)/np.where(ok,d,1),0);sl=np.where(ok,(s0*y1-s1*y0)/np.where(ok,d,1),0);F=ic+sl*Z
        c=max(clip,.006/(it+1));V1,V2=[q*np.clip(1-((x-F)/c)**2,0,1)**2+q*1e-4 for q,x in ((W,R),(W2,R2))]
    from scipy.ndimage import map_coordinates as mc
    def field(Q,nq,limit=limit):
        """Radius error, radial direction, fitted normal and weight at any point of the skin."""
        a,r=polar(Q);z=Q[:,2];u=(a+np.pi)/(2*np.pi)*nt-.5;v=(z-span[0])/dz-.5;at=lambda A:mc(np.vstack([A,A[:2]]),[u%nt,v],order=1,mode='nearest')
        f=at(F);ra=at(Ra)/np.maximum(r,1e-6);rz=at(Rz);er=np.stack([np.sin(a),np.cos(a),0*a],1);et=np.stack([np.cos(a),-np.sin(a),0*a],1)
        n=er-et*ra[:,None];n[:,2]=-rz-(axis(z+1e-4)-axis(z-1e-4))/2e-4*n[:,1]
        b=np.clip(np.minimum(z-span[0],span[1]-z)/end,0,1)*inside(*Q.T)*at(ok.astype(float))*(np.abs(f-r)<limit)*((nq*er).sum(1)>-.1);return f-r,er,unit(n),b
    G=gaussian_filter1d(gaussian_filter1d(np.where(ok,F,np.nan_to_num(R)),2.5,axis=0,mode='wrap'),4,axis=1)   # normals want a calmer surface than positions
    Ra=(np.roll(G,-1,0)-np.roll(G,1,0))/(4*np.pi/nt);Rz=np.gradient(G,dz,axis=1)
    d,er,n,b=field(m.P,m.N);print('lofted',(b>.5).sum(),'vertices, mm moved mean/max',1000*np.abs(d*b)[b>.5].mean(),1000*np.abs(d*b).max())
    m.P=m.P+er*(d*b)[:,None];m.N=unit(m.N*(1-b[:,None])+n*b[:,None]);return lambda Q,nq:field(Q,nq,2*limit)[2:]

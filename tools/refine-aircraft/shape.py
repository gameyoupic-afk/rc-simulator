from refine import *
def clampvec(d,m):
    l=np.linalg.norm(d,axis=1,keepdims=True);return d*np.minimum(1,m/np.maximum(l,1e-12))
def smooth_shape(m,keep,radius=.012,ss=.0035,sr=.4,limit=.002,rounds=3,nsize=1024,ref=None):
    """keep(P)->0..1 : 1 protects fine parts (gear, propeller, antenna)."""
    size=2048;tri,bc,_=raster(m.T,m.F,size);ok=tri>=0
    yy,xx=np.nonzero(ok[::2,::2]);t=tri[::2,::2][yy,xx];w=bc[::2,::2][yy,xx]
    FN=unit(np.cross(m.P[m.F[:,1]]-m.P[m.F[:,0]],m.P[m.F[:,2]]-m.P[m.F[:,0]]))
    Ps=(m.P[m.F[t]]*w[:,:,None]).sum(1);Ns=FN[t].copy()
    if ref is not None:Ps,Ns=ref
    P0=Ps.copy();W=np.ones(len(Ps));hold=keep(Ps)
    g=Grid(Ps,radius).args();Ns=unit(smooth_normals(Ps,Ns,Ps,Ns,W,g,.0015,.9)*(1-hold[:,None])+Ns*hold[:,None])
    edge=lambda Q,N:ramp(edginess(Q,N,Ps,Ns,g,.003),.12,.35)
    hold=np.maximum(hold,edge(Ps,Ns));free=(1-hold)[:,None]
    for r in range(rounds):
        g=Grid(Ps,radius).args();N2=smooth_normals(Ps,Ns,Ps,Ns,W,g,ss,sr);Ns=unit(N2*free+Ns*hold[:,None])
    for r in range(3):
        g=Grid(Ps,radius).args();off=project(Ps,Ns,Ps,Ns,W,g,ss,sr);Ps=P0+clampvec(Ps+off[:,None]*Ns*free-P0,limit)
    g=Grid(Ps,radius).args();V0=m.P.copy();V=V0.copy();hv=keep(V)[:,None]
    NV=smooth_normals(V,m.N.copy(),Ps,Ns,W,g,.0015,.9);hv=np.maximum(hv,edge(V,NV)[:,None])
    for r in range(2):NV=smooth_normals(V,NV,Ps,Ns,W,g,ss,sr)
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
    h=keep(at(oldP))[:,None];S=smooth_normals(Q,FN[t],Ps,Ns,W,g,.0015,.9);h=np.maximum(h,edge(Q,S)[:,None]);S=smooth_normals(Q,S,Ps,Ns,W,g,ss*.7,sr)
    
    S=unit(S*(1-h)+detail*h)
    fn=np.cross(V[m.F[:,1]]-V[m.F[:,0]],V[m.F[:,2]]-V[m.F[:,0]]);mid=V[m.F].mean(1);turn=(unit(fn)*unit(NV[m.F].sum(1))).sum(1)<-.1;turn&=keep(mid)<.5;m.F[turn]=m.F[turn][:,[0,2,1]];print('rewound',turn.sum())
    m.P=V;m.N=NV;Nn=unit(at(NV));Tn,Bn=frame(V,m.T,m.F,t,Nn)
    x=(S*Tn).sum(1)/np.maximum((Tn*Tn).sum(1),1e-9);y=-(S*Bn).sum(1)/np.maximum((Bn*Bn).sum(1),1e-9);z=np.maximum((S*Nn).sum(1),.15)
    enc=unit(np.stack([x,y,z],1));out=np.full((nsize,nsize,3),128,np.uint8);out[:,:,2]=255
    out[yy,xx]=np.clip(np.round((enc+1)*127.5),0,255);m.nmap=dilate(out,tri>=0);return m
def dilate(img,ok):
    from scipy.ndimage import distance_transform_edt
    i=distance_transform_edt(~ok,return_distances=False,return_indices=True);return img[i[0],i[1]]

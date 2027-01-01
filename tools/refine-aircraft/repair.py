from refine import *
def patch_surface(m,region,ring,axis=0,depth=0.,flat_map=True):
    """Press a torn or unwanted pocket onto a quadratic fit of the skin around it."""
    o=[k for k in range(3) if k!=axis];r=ring(m.P);q=region(m.P);c=m.P[r].mean(0)
    def basis(P):a,b=((P[:,o]-c[o])*20).T;return np.stack([np.ones_like(a),a,b,a*a,a*b,b*b],1)
    w=np.ones(r.sum());A=basis(m.P[r]);t=m.P[r][:,axis]
    for _ in range(12):
        k=np.linalg.lstsq(A*w[:,None],t*w,rcond=None)[0];e=np.abs(A@k-t);w=1/np.sqrt(1+(e/.0008)**2)
    sign=np.sign(c[axis]);val=basis(m.P[q])@k
    m.P[q,axis]=val-sign*depth
    a,b=((m.P[q][:,o]-c[o])*20).T;n=np.zeros((q.sum(),3));n[:,axis]=1;n[:,o[0]]=-(k[1]+2*k[3]*a+k[4]*b)*20;n[:,o[1]]=-(k[2]+k[4]*a+2*k[5]*b)*20;n=unit(n)*sign
    m.N[q]=n
    # Triangles pressed inside out are flipped back towards the viewer.
    inside=q[m.F].all(1);fn=np.cross(m.P[m.F[:,1]]-m.P[m.F[:,0]],m.P[m.F[:,2]]-m.P[m.F[:,0]]);f=inside&((fn*m.N[m.F[:,0]]).sum(1)<0);m.F[f]=m.F[f][:,[0,2,1]]
    return lambda P:np.array(basis(P)@k)
def append(m,P,N,F,uv):
    """Add triangles to the body mesh (part 0) with one constant texel."""
    a,b=m.parts[0];k=len(P);m.F=np.where(m.F>=b,m.F+k,m.F);m.F=np.vstack([m.F,np.asarray(F)+b]);m.M=np.concatenate([m.M,np.zeros(len(F),int)])
    m.P=np.insert(m.P,b,P,0) if 0 else np.vstack([m.P[:b],P,m.P[b:]]);m.N=np.vstack([m.N[:b],N,m.N[b:]]);m.T=np.vstack([m.T[:b],np.broadcast_to(uv,(k,2)),m.T[b:]])
    m.parts=[(a,b+k)]+[(x+k,y+k) for x,y in m.parts[1:]]

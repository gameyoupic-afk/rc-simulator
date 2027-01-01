from refine import *
from PIL import ImageDraw
def texels(m,size=2048):
    tri,bc,_=raster(m.T,m.F,size);yy,xx=np.nonzero(tri>=0);t=tri[yy,xx];w=bc[yy,xx][:,:,None]
    P=(m.P[m.F[t]]*w).sum(1);FN=unit(np.cross(m.P[m.F[:,1]]-m.P[m.F[:,0]],m.P[m.F[:,2]]-m.P[m.F[:,0]]))[t]
    return tri>=0,yy,xx,P,FN
VIEWS={'top':(0,2,1,1,1),'bot':(0,2,1,-1,1),'right':(2,1,0,1,-1),'left':(2,1,0,-1,-1)}  # u,v axes, depth axis, sign, v flip
def ortho(P,N,C,view,lo,hi,px=.0005,grid=.05):
    """Orthographic splat; image u/v are model coordinates, labelled in mm. Not mirrored."""
    u,v,d,s,fv=VIEWS[view];ok=(N[:,d]*s>.2)&(P[:,u]>lo[0])&(P[:,u]<hi[0])&(P[:,v]>lo[1])&(P[:,v]<hi[1]);Q=P[ok];c=C[ok];o=np.argsort(Q[:,d]*s);Q=Q[o];c=c[o]
    W=int((hi[0]-lo[0])/px)+1;H=int((hi[1]-lo[1])/px)+1;im=np.full((H+1,W+1,3),150,np.uint8)
    x=((Q[:,u]-lo[0])/px).astype(int);y=((Q[:,v]-lo[1])/px if fv>0 else (hi[1]-Q[:,v])/px).astype(int)
    for dx,dy in ((0,0),(1,0),(0,1),(1,1)):im[y+dy,x+dx]=c
    im=Image.fromarray(im);D=ImageDraw.Draw(im)
    for g in np.arange(np.ceil(lo[0]/grid)*grid,hi[0],grid):X=int((g-lo[0])/px);D.line((X,0,X,8),(255,0,255));D.text((X+2,0),str(round(g*1000)),(255,0,255))
    for g in np.arange(np.ceil(lo[1]/grid)*grid,hi[1],grid):Y=int((g-lo[1])/px if fv>0 else (hi[1]-g)/px);D.line((0,Y,8,Y),(255,0,255));D.text((10,Y-5),str(round(g*1000)),(255,0,255))
    return im

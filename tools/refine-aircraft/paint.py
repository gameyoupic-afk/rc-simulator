import os
from refine import *
from ortho import texels,VIEWS
from PIL import ImageDraw,ImageFont
@njit(parallel=True,fastmath=True,cache=True)
def vote(P,N,L,C,K,g,s):
    """Gaussian majority vote of paint labels over the surface; returns best two labels, their margin and colours."""
    order,start,lo,dim,r=g;n=len(P);a=np.zeros(n,np.int16);b=np.zeros(n,np.int16);q=np.zeros(n);ca=np.zeros((n,3));cb=np.zeros((n,3))
    for i in prange(n):
        w=np.zeros(K);c=np.zeros((K,3));cx=int((P[i,0]-lo[0])/r);cy=int((P[i,1]-lo[1])/r);cz=int((P[i,2]-lo[2])/r)
        for x in range(cx-1,cx+2):
            for y in range(cy-1,cy+2):
                for z in range(cz-1,cz+2):
                    if x<0 or y<0 or z<0 or x>=dim[0] or y>=dim[1] or z>=dim[2]:continue
                    k=(x*dim[1]+y)*dim[2]+z
                    for m in range(start[k],start[k+1]):
                        j=order[m];d2=(P[j,0]-P[i,0])**2+(P[j,1]-P[i,1])**2+(P[j,2]-P[i,2])**2
                        if d2>r*r or N[j,0]*N[i,0]+N[j,1]*N[i,1]+N[j,2]*N[i,2]<.5:continue
                        e=np.exp(-d2/(2*s*s));l=L[j];w[l]+=e;c[l]+=e*C[j]
        u=np.argmax(w);t=w[u]
        if t==0:a[i]=b[i]=L[i];ca[i]=cb[i]=C[i];q[i]=1;continue
        w[u]=-1;v=np.argmax(w);h=max(w[v],0.)
        a[i]=u;b[i]=v;q[i]=(t-h)/(t+h);ca[i]=c[u]/t;cb[i]=c[v]/h if h>1e-6 else ca[i]
    return a,b,q,ca,cb
class Paint:
    def __init__(s,m,palette):
        s.m=m;s.ok,s.yy,s.xx,s.P,s.N=texels(m);s.C=m.color[s.yy,s.xx].astype(np.float64);s.pal=np.array(palette,float)
        s.x,s.y,s.z=s.P.T;s.fixed=np.zeros(len(s.P),bool)
    def label(s):return ((s.C[:,None]-s.pal[None])**2*np.array([1,1,1.])).sum(2).argmin(1)
    def box(s,x=(-9,9),y=(-9,9),z=(-9,9)):return (s.x>x[0])&(s.x<x[1])&(s.y>y[0])&(s.y<y[1])&(s.z>z[0])&(s.z<z[1])
    def fill(s,mask,c):s.C[mask]=s.pal[c] if np.isscalar(c) else c
    def clean(s,keep,sigma,rounds=2,tone=.35):
        g=Grid(s.P,3*sigma).args();L=s.label();base=s.C.copy();med=np.array([s.C[(L==k)&~keep].mean(0) if ((L==k)&~keep).any() else s.pal[k] for k in range(len(s.pal))])
        for r in range(rounds):a,b,q,ca,cb=vote(s.P,s.N,L,base,len(s.pal),g,sigma);L=np.where(keep,L,a)
        # Keep a little of the local tone so large panels do not look like flat plastic.
        A=med[a]*(1-tone)+np.clip(ca,med[a]-14,med[a]+14)*tone;B=med[b]
        t=np.clip(.5+q*1.3*(sigma/.0012),.5,1)[:,None];out=A*t+B*(1-t);s.C=np.where(keep[:,None],base,out);s.med=med
    def view(s,name):
        u,v,d,sg,fv=VIEWS[name];right=s.P[:,u]*(1 if name in('top','left') else -1);up=s.P[:,v]*(-1 if fv>0 else 1);return right,up,s.N[:,d]*sg
    def decal(s,name,at,width,img,angle=0,facing=.35,where=None):
        """Project an RGBA picture; `at` is the centre in model axes of the view."""
        r,u,f=s.view(name);r0=at[0]*(1 if name in('top','left') else -1);u0=at[1]*(-1 if name in('top','bot') else 1)
        t=np.radians(angle);dx=r-r0;dy=u-u0;X=dx*np.cos(t)+dy*np.sin(t);Y=-dx*np.sin(t)+dy*np.cos(t)
        W=int(round(width/.0003));H=int(round(W*img.height/img.width));a=np.array(img.resize((W,H),Image.LANCZOS)).astype(float)
        i=X/width*W+W/2-.5;j=-Y/width*W+H/2-.5;ok=(f>facing)&(i>0)&(i<W-1)&(j>0)&(j<H-1)
        if where is not None:ok&=where
        i=i[ok];j=j[ok];i0=i.astype(int);j0=j.astype(int);fx=(i-i0)[:,None];fy=(j-j0)[:,None]
        c=(a[j0,i0]*(1-fx)+a[j0,i0+1]*fx)*(1-fy)+(a[j0+1,i0]*(1-fx)+a[j0+1,i0+1]*fx)*fy
        al=c[:,3:]/255;s.C[ok]=s.C[ok]*(1-al)+c[:,:3]*al
    def poly(s,mask,a,b,pts,color):
        """Anti-aliased polygon in two model coordinates."""
        px=.00015;Q=np.array(pts);lo=Q.min(0)-.003;W,H=np.ceil((Q.max(0)+.003-lo)/px).astype(int);im=Image.new('L',(W,H));ImageDraw.Draw(im).polygon([tuple(q) for q in (Q-lo)/px],fill=255)
        k=np.array(im.resize((W//3,H//3),Image.BOX),float)/255;px*=3;i=((a-lo[0])/px).astype(int);j=((b-lo[1])/px).astype(int);ok=mask&(a>lo[0])&(b>lo[1])&(i<k.shape[1])&(j<k.shape[0])
        t=k[j[ok],i[ok]][:,None];c=s.med[color] if np.isscalar(color) else np.array(color);s.C[ok]=s.C[ok]*(1-t)+c*t
    def line(s,mask,a,b,pts,w,color):
        for p,q in zip(pts,pts[1:]):
            p,q=np.array(p),np.array(q);d=(q-p)/np.linalg.norm(q-p);n=np.array([-d[1],d[0]])*w/2;e=d*w*.35;s.poly(mask,a,b,[p-e+n,q+e+n,q+e-n,p-e-n],color)
    def mirror(s,mask,x0=0.,sign=None):
        """Copy paint from the mirrored point on the other half."""
        from scipy.spatial import cKDTree
        src=(s.x<x0) if s.x[mask].mean()>x0 else (s.x>x0)
        Q=s.P[mask].copy();Q[:,0]=2*x0-Q[:,0];n=s.N[mask]*[-1,1,1]
        scale=.004;d,i=cKDTree(np.hstack([s.P[src],s.N[src]*scale])).query(np.hstack([Q,n*scale]),workers=-1);s.C[mask]=s.C[src][i]
    def finish(s):
        from shape import dilate
        im=np.zeros_like(s.m.color);im[s.yy,s.xx]=np.clip(s.C+.5,0,255);s.m.color=dilate(im,s.ok)
def text(t,font,color,size=300,axis=None,shear=0,stroke=0,edge=None,sx=1,track=0):
    f=ImageFont.truetype(os.path.join(os.environ.get('FONT_DIR','fonts'),font),size)
    if axis:f.set_variation_by_axes(axis)
    w=int(sum(f.getlength(c)+track for c in t))+size;im=Image.new('RGBA',(w+2*size,size*3),(*(edge or color),0));D=ImageDraw.Draw(im);x=size
    for c in t:D.text((x,size),c,font=f,fill=(*color,255),stroke_width=stroke,stroke_fill=(*(edge or color),255));x+=f.getlength(c)+track
    if stroke and edge:
        x=size
        for c in t:D.text((x,size),c,font=f,fill=(*color,255));x+=f.getlength(c)+track
    if shear:im=im.transform(im.size,Image.AFFINE,(1,shear,-shear*size*1.5,0,1,0),Image.BICUBIC)
    im=im.crop(im.getchannel('A').getbbox());p=6
    o=Image.new('RGBA',(im.width+2*p,im.height+2*p),(*(edge or color),0));o.paste(im,(p,p));return o.resize((int(o.width*sx),o.height),Image.LANCZOS) if sx!=1 else o

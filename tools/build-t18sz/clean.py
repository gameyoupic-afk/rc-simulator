"""Step 2: take out what the real radio does not have. 16 levers become 8 seats, sticks are freed."""
import numpy as np
from common import glb
Z=np.load('weld.npz');P=Z['P'];N=Z['N'];I=Z['I'];R=np.load('raw.npz');x,y,z=P.T;ax=abs(x)
D=np.zeros(len(P),bool)
# front levers above their boots
D|=(ax>.185)&(ax<.315)&(y>.6)&(y<.73)&(z>.1295)
# all levers on the shoulders (two in every boot, one is right)
t=(y-.708)*.94+(ax-.326)*.34
D|=(ax>.28)&(y>.69)&(t>.004)
# four switches on the back that the real radio does not have: pressed flat into the skin around them
P=P.copy();N=N.copy();flat=np.zeros(len(P),bool);F=lambda a,b:np.c_[np.ones_like(a),a,b,a*a,a*b,b*b]
fit=None
for sx in(-1,1):
    r=np.min([np.hypot(x-sx*.276,y-.652),np.hypot(x-sx*.216,y-.660)],0);o=(sx*.246,.656)
    near=(r>.039)&(r<.075)&(z<-.1)&(N[:,2]<-.9)&(ax<.322)&(ax>.17)&(y<.70);a,b,c=x[near]-o[0],y[near]-o[1],z[near];w=np.ones(len(a),bool)
    if fit is not None:w=abs(F(a,b)@(fit*[1,-1,1,1,-1,1])-c)<.003   # the case is symmetric
    for _ in range(8):
        k=np.linalg.lstsq(F(a[w],b[w]),c[w],rcond=None)[0];e=abs(F(a,b)@k-c);w=e<max(.0006,np.median(e)*2)
    fit=k
    hit=(z<-.1)&((r<.0375)|((z<-.19)&(ax>.18)&(ax<.32)&(y>.6)&(y<.74)));a,b=x[hit]-o[0],y[hit]-o[1]
    # lever tips outside the ring of the boot are pulled inside it
    P[hit,2]=F(a,b)@k;n=np.c_[k[1]+2*k[3]*a+k[4]*b,k[2]+k[4]*a+2*k[5]*b,-np.ones(len(a))];N[hit]=n/np.linalg.norm(n,axis=1,keepdims=True);flat|=hit;print('skin fit',e[w].max())
np.save('skin.npy',fit)
Z=dict(Z,C=np.where(flat[:,None],[206,205,216],Z['C']).astype('u1'))
# sticks and the saddles behind them
for c in(-.2185,.2165):
    D|=(abs(x-c)<.046)&(y>.452)&(y<.489)&(z>.0)&(z<.0725)
    D|=(np.hypot(x-c,y-.47)<.034)&(z>.0765)
keep=~D[I].any(1)
J=I[keep]
# drop crumbs left by the cuts
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
g=coo_matrix((np.ones(len(J)*2),(np.r_[J[:,0],J[:,1]],np.r_[J[:,1],J[:,2]])),(len(P),)*2)
_,l=connected_components(g,False);fl=l[J[:,0]];cnt=np.bincount(fl,minlength=len(P));print(np.sort(cnt)[-12:]);J=J[cnt[fl]>3000]
def pack(P,N,J,**k):
    u,i=np.unique(J,return_inverse=True);return dict(P=P[u],N=N[u],I=i.reshape(-1,3),**{a:b[u] for a,b in k.items()}),u
m,u=pack(P,N,J);np.savez('clean.npz',**m,C=Z['C'][u])
# same faces with the source UVs, for the texture bake
Q=R['P'];k=np.round(Q,6);_,inv=np.unique(k,axis=0,return_inverse=True);inv=inv.reshape(-1);RI=R['I'];JJ=inv[RI]
ok=~D[JJ].any(1)&(cnt[l[JJ[:,0]]]>3000)
UV=R['U'].copy();fl2=flat[inv];UV[fl2]=UV[np.flatnonzero((abs(Q[:,0]-.1)<.01)&(abs(Q[:,1]-.5)<.01)&(Q[:,2]<-.1))[0]]
r,_=pack(P[inv],N[inv],RI[ok],U=UV);print(len(r['P']),len(r['I']))
glb('bake.glb',[dict(name='b',mesh=dict(**r,mat=0))],materials=[{'pbrMetallicRoughness':{'baseColorTexture':{'index':0}}}],images=[('c','image/jpeg',open('tex0.jpg','rb').read())],textures=[{'source':0,'sampler':0}],samplers=[{'minFilter':9987,'magFilter':9729}])

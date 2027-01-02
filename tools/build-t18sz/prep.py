"""T18SZ, step 1 of 4: unpack the supplied GLB and weld it.
Run all steps in an empty work folder; needs numpy, pillow, scipy, fast-simplification.
  T=<repo>/tools/build-t18sz
  python3 $T/prep.py "<source>.glb" && python3 $T/clean.py && CHROME_PATH=... node $T/bake.mjs
  python3 $T/paint.py && python3 $T/build.py 40000 <repo>/assets/radio/t18sz_web.glb
Places and names of the controls: manual 1M23N30215, pages 14 to 18."""
import json,struct,sys,numpy as np
f=open(sys.argv[1],'rb').read();n_=struct.unpack('<I',f[12:16])[0];j=json.loads(f[20:20+n_]);B=f[28+n_:]
def acc(i):
    a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];c={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']];t={5125:np.uint32,5126:np.float32,5123:np.uint16}[a['componentType']]
    return np.frombuffer(B,t,a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c)
p=j['meshes'][0]['primitives'][0];A=p['attributes']
np.savez('raw.npz',P=acc(A['POSITION']),N=acc(A['NORMAL']),U=acc(A['TEXCOORD_0']),I=acc(p['indices']).reshape(-1,3))
for k,im in enumerate(j['images']):
    v=j['bufferViews'][im['bufferView']];open(f'tex{k}.jpg','wb').write(B[v.get('byteOffset',0):][:v['byteLength']])
from PIL import Image
Z=np.load('raw.npz');P,N,U,I=Z['P'],Z['N'],Z['U'],Z['I']
T=np.asarray(Image.open('tex0.jpg').convert('RGB'));M=np.asarray(Image.open('tex1.jpg').convert('RGB'))
ix=lambda T:T[(np.clip(U[:,1]%1,0,.99999)*4096).astype(int),(np.clip(U[:,0]%1,0,.99999)*4096).astype(int)]
C=ix(T);K=ix(M)
k=np.round(P,6);u,first,inv=np.unique(k,axis=0,return_index=True,return_inverse=True);J=inv.reshape(-1)[I]
J=J[(J[:,0]!=J[:,1])&(J[:,1]!=J[:,2])&(J[:,0]!=J[:,2])]
n=np.zeros((len(u),3));f=np.cross(u[J[:,1]]-u[J[:,0]],u[J[:,2]]-u[J[:,0]])
for a in range(3):np.add.at(n,J[:,a],f)
n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12
np.savez('weld.npz',P=u.astype('f4'),N=n.astype('f4'),C=C[first],K=K[first],I=J)

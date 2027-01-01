import json,struct,io,sys,numpy as np
from numba import njit,prange
from PIL import Image
CT={5126:np.float32,5125:np.uint32,5123:np.uint16,5121:np.uint8};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def unit(a):return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
class Model:
    def __init__(s,path):
        b=open(path,'rb').read();n=struct.unpack('<I',b[12:16])[0];s.json=j=json.loads(b[20:20+n]);base=28+n
        view=lambda i:b[base+j['bufferViews'][i].get('byteOffset',0):][:j['bufferViews'][i]['byteLength']]
        def arr(i):
            a=j['accessors'][i];c=NC[a['type']];return np.frombuffer(view(a['bufferView']),CT[a['componentType']],a['count']*c,a.get('byteOffset',0)).reshape(-1,c)
        s.parts=[]
        P,N,T,F,M=[],[],[],[],[];off=0
        for k,m in enumerate(j['meshes']):
            p=m['primitives'][0];q=p['attributes'];pos=arr(q['POSITION'])
            P.append(pos);N.append(arr(q['NORMAL']));T.append(arr(q['TEXCOORD_0']));f=arr(p['indices']).reshape(-1,3).astype(np.int64);F.append(f+off);M.append(np.full(len(f),k))
            s.parts.append((off,off+len(pos)));off+=len(pos)
        s.P,s.N,s.T=[np.concatenate(x).astype(np.float64) for x in (P,N,T)];s.F=np.concatenate(F);s.M=np.concatenate(M)
        mat=j['materials'][0];pb=mat['pbrMetallicRoughness']
        img=lambda t:Image.open(io.BytesIO(view(j['images'][j['textures'][t['index']]['source']]['bufferView']))).convert('RGB')
        s.color=np.array(img(pb['baseColorTexture']));s.mr=np.array(img(pb['metallicRoughnessTexture']));s.nmap=np.array(img(mat['normalTexture']))
    def save(s,path,quality=(93,90,95)):
        j=s.json;o={'asset':{'version':'2.0','generator':'tools/refine-aircraft.py'},'scene':0,'scenes':j['scenes'],'nodes':j['nodes'],'meshes':[],'accessors':[],'bufferViews':[],'images':[],'textures':[],'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}]}
        buf=bytearray()
        def push(d,target=None):
            v={'buffer':0,'byteOffset':len(buf),'byteLength':len(d)}
            if target:v['target']=target
            buf.extend(d);buf.extend(b'\0'*(-len(d)%4));o['bufferViews'].append(v);return len(o['bufferViews'])-1
        def acc(a,t,ct,target,mm=False):
            x={'bufferView':push(a.tobytes(),target),'componentType':ct,'count':len(a),'type':t}
            if mm:x['min']=[float(v) for v in a.min(0)];x['max']=[float(v) for v in a.max(0)]
            o['accessors'].append(x);return len(o['accessors'])-1
        for k,(a,b) in enumerate(s.parts):
            f=(s.F[s.M==k]-a).astype(np.uint32);small=b-a<65536
            at={'POSITION':acc(s.P[a:b].astype(np.float32),'VEC3',5126,34962,True),'NORMAL':acc(s.N[a:b].astype(np.float32),'VEC3',5126,34962),'TEXCOORD_0':acc(s.T[a:b].astype(np.float32),'VEC2',5126,34962)}
            i=acc(f.reshape(-1,1).astype(np.uint16 if small else np.uint32),'SCALAR',5123 if small else 5125,34963)
            o['meshes'].append({'name':j['meshes'][k].get('name','mesh'),'primitives':[{'attributes':at,'indices':i,'material':0}]})
        for im,q in zip((s.color,s.mr,s.nmap),quality):
            z=io.BytesIO();Image.fromarray(im).save(z,'JPEG',quality=q,subsampling=0,optimize=True);o['images'].append({'mimeType':'image/jpeg','bufferView':push(z.getvalue())});o['textures'].append({'source':len(o['images'])-1,'sampler':0})
        mat=json.loads(json.dumps(j['materials'][0]));mat['pbrMetallicRoughness']['baseColorTexture']={'index':0};mat['pbrMetallicRoughness']['metallicRoughnessTexture']={'index':1};mat['normalTexture']={'index':2}
        o['materials']=[mat];o['buffers']=[{'byteLength':len(buf)}]
        t=json.dumps(o,separators=(',',':')).encode();t+=b' '*(-len(t)%4)
        open(path,'wb').write(b'glTF'+struct.pack('<III',2,28+len(t)+len(buf),len(t))+b'JSON'+t+struct.pack('<I',len(buf))+b'BIN\0'+bytes(buf))

@njit(cache=True)
def raster(UV,F,size):
    tri=np.full((size,size),-1,np.int32);bc=np.zeros((size,size,3),np.float32);over=0
    for t in range(len(F)):
        a=UV[F[t,0]]*size-.5;b=UV[F[t,1]]*size-.5;c=UV[F[t,2]]*size-.5
        d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
        if abs(d)<1e-9:continue
        for y in range(max(0,int(np.ceil(min(a[1],b[1],c[1])))),min(size-1,int(np.floor(max(a[1],b[1],c[1]))))+1):
            for x in range(max(0,int(np.ceil(min(a[0],b[0],c[0])))),min(size-1,int(np.floor(max(a[0],b[0],c[0]))))+1):
                w1=((x-a[0])*(c[1]-a[1])-(y-a[1])*(c[0]-a[0]))/d;w2=((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))/d;w0=1-w1-w2
                if w0<-1e-6 or w1<-1e-6 or w2<-1e-6:continue
                if tri[y,x]>=0:over+=1
                tri[y,x]=t;bc[y,x,0]=w0;bc[y,x,1]=w1;bc[y,x,2]=w2
    return tri,bc,over

class Grid:
    """Cell hash for fixed-radius neighbour loops."""
    def __init__(s,P,r):
        s.r=r;s.lo=P.min(0)-2*r;c=((P-s.lo)/r).astype(np.int64);s.dim=c.max(0)+3
        key=(c[:,0]*s.dim[1]+c[:,1])*s.dim[2]+c[:,2];s.order=np.argsort(key,kind='stable');k=key[s.order]
        s.start=np.searchsorted(k,np.arange(s.dim.prod()+1)).astype(np.int64)
    def args(s):return s.order,s.start,s.lo,s.dim,s.r

@njit(parallel=True,fastmath=True,cache=True)
def smooth_normals(Q,NQ,P,N,W,g,ss,sr):
    """Bilateral average of sample normals N(P) as seen from Q."""
    order,start,lo,dim,r=g;out=np.zeros_like(Q)
    for i in prange(len(Q)):
        cx=int((Q[i,0]-lo[0])/r);cy=int((Q[i,1]-lo[1])/r);cz=int((Q[i,2]-lo[2])/r);a=b=c=0.
        for x in range(cx-1,cx+2):
            for y in range(cy-1,cy+2):
                for z in range(cz-1,cz+2):
                    if x<0 or y<0 or z<0 or x>=dim[0] or y>=dim[1] or z>=dim[2]:continue
                    k=(x*dim[1]+y)*dim[2]+z
                    for m in range(start[k],start[k+1]):
                        j=order[m];d2=(P[j,0]-Q[i,0])**2+(P[j,1]-Q[i,1])**2+(P[j,2]-Q[i,2])**2
                        if d2>r*r:continue
                        e=(N[j,0]-NQ[i,0])**2+(N[j,1]-NQ[i,1])**2+(N[j,2]-NQ[i,2])**2
                        if e>1.5:continue
                        w=W[j]*np.exp(-d2/(2*ss*ss)-e/(2*sr*sr));a+=w*N[j,0];b+=w*N[j,1];c+=w*N[j,2]
        l=np.sqrt(a*a+b*b+c*c)
        if l>1e-9:out[i,0]=a/l;out[i,1]=b/l;out[i,2]=c/l
        else:out[i]=NQ[i]
    return out

@njit(parallel=True,fastmath=True,cache=True)
def project(Q,NQ,P,N,W,g,ss,sr):
    """Robust implicit MLS: signed offset of Q from the surface described by (P,N)."""
    order,start,lo,dim,r=g;out=np.zeros(len(Q))
    for i in prange(len(Q)):
        cx=int((Q[i,0]-lo[0])/r);cy=int((Q[i,1]-lo[1])/r);cz=int((Q[i,2]-lo[2])/r);s=t=0.
        for x in range(cx-1,cx+2):
            for y in range(cy-1,cy+2):
                for z in range(cz-1,cz+2):
                    if x<0 or y<0 or z<0 or x>=dim[0] or y>=dim[1] or z>=dim[2]:continue
                    k=(x*dim[1]+y)*dim[2]+z
                    for m in range(start[k],start[k+1]):
                        j=order[m];dx=P[j,0]-Q[i,0];dy=P[j,1]-Q[i,1];dz=P[j,2]-Q[i,2];d2=dx*dx+dy*dy+dz*dz
                        if d2>r*r:continue
                        e=(N[j,0]-NQ[i,0])**2+(N[j,1]-NQ[i,1])**2+(N[j,2]-NQ[i,2])**2
                        if e>1.5:continue
                        w=W[j]*np.exp(-d2/(2*ss*ss)-e/(2*sr*sr));s+=w*(dx*N[j,0]+dy*N[j,1]+dz*N[j,2]);t+=w
        if t>1e-9:out[i]=s/t
    return out

def frame(P,UV,F,tri,N):
    """three.js perturbNormal2Arb tangent frame, per texel (v runs down)."""
    f=F[tri];q0=P[f[:,1]]-P[f[:,0]];q1=P[f[:,2]]-P[f[:,0]];s0=UV[f[:,1]]-UV[f[:,0]];s1=UV[f[:,2]]-UV[f[:,0]]
    a=np.cross(q1,N);b=np.cross(N,q0);T=a*s0[:,:1]+b*s1[:,:1];B=a*s0[:,1:]+b*s1[:,1:]
    k=1/np.sqrt(np.maximum(np.maximum((T*T).sum(1),(B*B).sum(1)),1e-30))[:,None];return T*k,B*k
@njit(parallel=True,fastmath=True,cache=True)
def edginess(Q,NQ,P,N,g,ss):
    """Share of the neighbourhood that faces another way (leading/trailing edges, slots)."""
    order,start,lo,dim,r=g;out=np.zeros(len(Q))
    for i in prange(len(Q)):
        cx=int((Q[i,0]-lo[0])/r);cy=int((Q[i,1]-lo[1])/r);cz=int((Q[i,2]-lo[2])/r);s=t=0.
        for x in range(cx-1,cx+2):
            for y in range(cy-1,cy+2):
                for z in range(cz-1,cz+2):
                    if x<0 or y<0 or z<0 or x>=dim[0] or y>=dim[1] or z>=dim[2]:continue
                    k=(x*dim[1]+y)*dim[2]+z
                    for m in range(start[k],start[k+1]):
                        j=order[m];d2=(P[j,0]-Q[i,0])**2+(P[j,1]-Q[i,1])**2+(P[j,2]-Q[i,2])**2
                        if d2>r*r:continue
                        w=np.exp(-d2/(2*ss*ss));t+=w
                        if N[j,0]*NQ[i,0]+N[j,1]*NQ[i,1]+N[j,2]*NQ[i,2]<.35:s+=w
        if t>0:out[i]=s/t
    return out
def ramp(x,a,b):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)

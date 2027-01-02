"""Minimal GLB writer."""
import numpy as np,json,struct
def glb(path,nodes,materials=None,images=None,textures=None,samplers=None):
    """nodes: list of dict(name,mesh=dict(P,N,C?,U?,I,mat),translation,children)"""
    buf=bytearray();bv=[];ac=[];meshes=[];out=[]
    def view(b,target=None):
        while len(buf)%4:buf.append(0)
        bv.append({'buffer':0,'byteOffset':len(buf),'byteLength':len(b),**({'target':target} if target else {})});buf.extend(b);return len(bv)-1
    def acc(a,ct,ty,target,mm=False,norm=False):
        d={'bufferView':view(a.tobytes(),target),'componentType':ct,'count':len(a) if ty!='SCALAR' else a.size,'type':ty}
        if mm:d['min']=a.min(0).tolist();d['max']=a.max(0).tolist()
        if norm:d['normalized']=True
        ac.append(d);return len(ac)-1
    for n in nodes:
        o={k:v for k,v in n.items() if k in('name','translation','children','rotation')}
        m=n.get('mesh')
        if m:
            at={'POSITION':acc(m['P'].astype('<f4'),5126,'VEC3',34962,True),'NORMAL':acc(m['N'].astype('<f4'),5126,'VEC3',34962)}
            if 'U' in m:at['TEXCOORD_0']=acc(m['U'].astype('<f4'),5126,'VEC2',34962)
            if 'C' in m:at['COLOR_0']=acc(np.c_[m['C'],np.full(len(m['C']),255)].astype('u1'),5121,'VEC4',34962,norm=True)
            I=m['I'].astype('<u4' if len(m['P'])>65535 else '<u2').reshape(-1)
            pr={'attributes':at,'indices':acc(I,5125 if len(m['P'])>65535 else 5123,'SCALAR',34963)}
            if 'mat' in m:pr['material']=m['mat']
            meshes.append({'primitives':[pr]});o['mesh']=len(meshes)-1
        out.append(o)
    ims=[{'bufferView':view(b),'mimeType':t,'name':nm} for nm,t,b in images or []]
    kids={c for o in out for c in o.get('children',[])}
    j={'asset':{'version':'2.0','generator':'Bluesky RC tools/build-t18sz.py'},'scene':0,'scenes':[{'nodes':[i for i in range(len(out)) if i not in kids]}],'nodes':out,'meshes':meshes,'accessors':ac,'bufferViews':bv,'buffers':[{'byteLength':0}]}
    if materials:j['materials']=materials
    if ims:j['images']=ims;j['textures']=textures;j['samplers']=samplers
    while len(buf)%4:buf.append(0)
    j['buffers'][0]['byteLength']=len(buf);s=json.dumps(j,separators=(',',':')).encode();s+=b' '*(-len(s)%4)
    open(path,'wb').write(struct.pack('<III',0x46546C67,2,28+len(s)+len(buf))+struct.pack('<II',len(s),0x4E4F534A)+s+struct.pack('<II',len(buf),0x004E4942)+buf)

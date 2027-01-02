"""Poses the generic WebXR hand around a paper cup and a skewer and writes both
as one light file. Usage: build.py <generic-hand/right.glb> <out.glb>
Needs numpy, scipy and pygltflib. Lengths in metres.

Hand frame of the source: fingers along -y, palm towards -x, thumb side -z.
Written frame: y up along the cup or stick axis, +z towards the forearm."""
import sys
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as R
from pygltflib import GLTF2, Scene, Node, Mesh, Primitive, Attributes, Accessor, BufferView, Buffer

source, target = sys.argv[1:3]
g = GLTF2().load(source)
blob = g.binary_blob()
kinds = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
def read(i):
    a = g.accessors[i]; v = g.bufferViews[a.bufferView]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a.type]; t = np.dtype(kinds[a.componentType])
    at = (v.byteOffset or 0) + (a.byteOffset or 0); step = v.byteStride or n * t.itemsize
    return np.stack([np.frombuffer(blob, t, n, at + k * step) for k in range(a.count)])
p = g.meshes[0].primitives[0]
pos, uv, joints, weights = (read(i) for i in (p.attributes.POSITION, p.attributes.TEXCOORD_0, p.attributes.JOINTS_0, p.attributes.WEIGHTS_0))
faces = read(p.indices).reshape(-1, 3).astype(int)
skin = g.skins[0]
names = [g.nodes[i].name for i in skin.joints]
inverse = read(skin.inverseBindMatrices).reshape(-1, 4, 4).transpose(0, 2, 1)
rest = {n: np.linalg.inv(m)[:3, 3] for n, m in zip(names, inverse)}
if weights.dtype != np.float32: weights = weights / weights.sum(1, keepdims=True)

def chain(finger):
    parts = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']
    if finger == 'thumb': parts.remove('phalanx-intermediate')
    return [finger + '-' + q for q in parts]
def forward(finger, turns):
    """turns: one rotation per joint from the first that moves; returns matrices and points."""
    links = chain(finger); m = np.eye(4); out, points = {}, {}
    for name, turn in zip(links, turns + [np.zeros(3)] * (len(links) - len(turns))):
        c = rest[name]; t = np.eye(4); t[:3, :3] = R.from_rotvec(turn).as_matrix(); t[:3, 3] = c - t[:3, :3] @ c
        points[name] = (m @ np.r_[c, 1])[:3]; m = m @ t; out[name] = m.copy()
    return out, [points[n] for n in links]
def curl_axis(finger):
    links = chain(finger); d = rest[links[3]] - rest[links[1]]; palm = np.array([-1., 0, 0])
    a = np.cross(d, palm); return a / np.linalg.norm(a)   # positive turns towards the palm
def skinned(matrices):
    m = np.stack([matrices.get(n, np.eye(4)) @ np.eye(4) for n in names])
    each = np.einsum('vkij,vj->vki', m[joints], np.c_[pos, np.ones(len(pos))])[:, :, :3]
    return (each * weights[..., None]).sum(1)

FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger']
def solve(centre, radius, thumb_goal, thick=.0085, thumb_thick=.0105):
    matrices = {}
    off = lambda q: np.hypot(q[0] - centre[0], q[1] - centre[1]) - radius(q[2])
    for finger in FINGERS:
        a = curl_axis(finger)
        def turns(x): return [np.zeros(3), a * x[0] + np.array([x[3], 0, 0]), a * x[1], a * x[2]]
        def cost(x):
            _, q = forward(finger, turns(x))
            mids = [(q[i] + q[i + 1]) / 2 for i in (1, 2, 3)]
            return np.r_[[90 * (off(m) - thick) for m in mids], .1 * (x[1] - x[0]), .25 * (x[2] - .6 * x[1]), 1.5 * x[3], .02 * x[0]]
        best = least_squares(cost, [.6, .8, .5, 0], bounds=([-.2, 0, 0, -.2], [1.6, 1.9, 1.3, .2]))
        print(finger, np.degrees(best.x).round(), 'gap mm', [round(1000 * (off(q) - thick), 1) for q in forward(finger, turns(best.x))[1][1:]])
        matrices.update(forward(finger, turns(best.x))[0])
    def turns(x): return [x[:3], x[3:6], x[6:9]]
    def cost(x):
        _, q = forward('thumb', turns(x))
        return np.r_[[120 * (off(m) - thumb_thick) for m in ((q[1] + q[2]) / 2, (q[2] + q[3]) / 2, q[3])], 40 * (q[3] - thumb_goal), .35 * x[:3], .8 * x[3:]]
    best = least_squares(cost, np.zeros(9))
    print('thumb', np.degrees(best.x).round(), [np.round(1000 * q) for q in forward('thumb', turns(best.x))[1]])
    matrices.update(forward('thumb', turns(best.x))[0])
    return matrices

def loop(v, f, corner):
    """One step of Loop subdivision; corner values (uv) are split linearly."""
    edges = np.sort(f[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1)
    unique, back, count = np.unique(edges, axis=0, return_inverse=True, return_counts=True); back = back.reshape(-1)
    opposite = np.zeros((len(unique), 3)); np.add.at(opposite, back, v[f[:, [2, 0, 1]].reshape(-1)])
    mid = v[unique].sum(1) * .5; inner = count == 2
    mid[inner] = v[unique[inner]].sum(1) * .375 + opposite[inner] * .125
    total = np.zeros_like(v); valence = np.zeros(len(v))
    for a, b in ((0, 1), (1, 0)): np.add.at(total, unique[:, a], v[unique[:, b]]); np.add.at(valence, unique[:, a], 1)
    beta = np.where(valence == 3, 3 / 16, 3 / (8 * np.maximum(valence, 1)))[:, None]
    new = v * (1 - valence[:, None] * beta) + total * beta
    rim = np.unique(unique[~inner])
    if len(rim):
        s = np.zeros_like(v)
        for a, b in ((0, 1), (1, 0)): np.add.at(s, unique[~inner][:, a], v[unique[~inner][:, b]])
        new[rim] = v[rim] * .75 + s[rim] * .125
    m = back.reshape(-1, 3) + len(v); a, b, c = f.T
    split = np.concatenate([np.c_[a, m[:, 0], m[:, 2]], np.c_[m[:, 0], b, m[:, 1]], np.c_[m[:, 2], m[:, 1], c], m])
    ca, cb, cc = corner[:, 0], corner[:, 1], corner[:, 2]; ab, bc, ac = (ca + cb) / 2, (cb + cc) / 2, (ca + cc) / 2
    return np.r_[new, mid], split, np.concatenate([np.stack(t, 1) for t in ((ca, ab, ac), (ab, cb, bc), (ac, bc, cc), (ab, bc, ac))])

def finish(matrices, centre, grow=.0011, steps=1):
    v = skinned(matrices)
    _, first, back = np.unique(pos.round(5), axis=0, return_index=True, return_inverse=True); back = back.reshape(-1)
    # Rest pose travels along: the knit follows the fingers, not the picture.
    corner = np.c_[pos, uv][faces]; v = v[first]; f = back[faces]
    keep = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2]); f, corner = f[keep], corner[keep]
    for _ in range(steps): v, f, corner = loop(v, f, corner)
    n = np.zeros_like(v); cross = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], cross)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12); v = v + n * grow
    flat = np.c_[np.repeat(f.reshape(-1), 1), (corner.reshape(-1, 5) * 1e5).round()]
    _, first, back = np.unique(flat, axis=0, return_index=True, return_inverse=True); ids = f.reshape(-1)[first]
    turn = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]])
    return (v[ids] - centre) @ turn.T, n[ids] @ turn.T, corner.reshape(-1, 5)[first], back.reshape(-1, 3)

# The paper cup: 94 mm tall, 44 mm radius at the rim and 31 mm at the foot. z is down.
cup_centre = np.array([-.0235, -.030, .016])
cup_radius = lambda z: .0375 - (z - .016) * .138
cup = finish(solve(cup_centre, cup_radius, np.array([-.040, .0235, -.006])), cup_centre)
stick_centre = np.array([.004, -.030, .016])
stick = finish(solve(stick_centre, lambda z: .0035, np.array([-.017, -.020, -.006]), thick=.0095, thumb_thick=.021), stick_centre)

out = GLTF2(scene=0, scenes=[Scene(nodes=[0, 1])]); data = b''
def put(a, kind, where):
    global data
    a = np.ascontiguousarray(a); data += b'\0' * (-len(data) % 4)
    out.bufferViews.append(BufferView(buffer=0, byteOffset=len(data), byteLength=a.nbytes, target=where)); data += a.tobytes()
    out.accessors.append(Accessor(bufferView=len(out.bufferViews) - 1, componentType={'f': 5126, 'H': 5123}[a.dtype.char], count=a.size if kind == 'SCALAR' else len(a),
        type=kind, min=a.min(0).tolist() if kind == 'VEC3' else None, max=a.max(0).tolist() if kind == 'VEC3' else None))
    return len(out.accessors) - 1
for name, (v, n, extra, f) in (('hand_cup', cup), ('hand_stick', stick)):
    assert len(v) < 65536
    attributes = Attributes(POSITION=put(v.astype('f'), 'VEC3', 34962), NORMAL=put(n.astype('f'), 'VEC3', 34962), TEXCOORD_0=put(extra[:, 3:].astype('f'), 'VEC2', 34962))
    attributes._REST = put(extra[:, :3].astype('f'), 'VEC3', 34962)
    out.meshes.append(Mesh(name=name, primitives=[Primitive(attributes=attributes, indices=put(f.reshape(-1).astype('H'), 'SCALAR', 34963))]))
    out.nodes.append(Node(name=name, mesh=len(out.meshes) - 1)); print(name, len(v), 'points', len(f), 'triangles')
out.buffers.append(Buffer(byteLength=len(data))); out.set_binary_blob(data); out.save(target)

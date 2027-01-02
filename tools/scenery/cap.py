"""The top of the mountain as it is seen from afar (#1194). The ground is drawn from heights 38 m apart out there, and coarser still: its top is shaved off and the
statue in its niche stands on it like a box. This puts the top into the file of the cliffs, a little under the real ground, so that nothing of it shows from close by.
  python3 tools/scenery/cap.py        rewrites src/resources/reserved/town/cliffs_far.glb; run it again after hill.bin or the cliffs have changed"""
import json, os, struct
import numpy as np

Folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/resources/reserved/town/')
Name = 'round_cap'; Box = (-70, -1020, 130, -850); Least = 585          # x0, z0, x1, z1; nothing of it below this height
Step = 2; Under = 0.8; Sink = 14; Full = 620                              # squares of hill.bin; metres: its lower edge goes that far into the slope, and from `Full` up it lies as it should
Crown = 1.6                                                               # the wood on it: so much deeper between two crowns
Wood, Rock = np.array([.07, .088, .016]), np.array([.1, .1, .04])         # linear: the wood and the rock as the game draws them from afar

land = next(l for l in json.load(open(Folder + 'land.json'))['lands'] if l['file'] == 'hill.bin')
H = np.fromfile(Folder + 'hill.bin', '<i2').reshape(land['rows'], land['columns']) * land['unit']; s = land['step']
i = np.arange(max(Step, int((Box[0] - land['x0']) / s)), min(land['columns'] - Step, int((Box[2] - land['x0']) / s)), Step); j = np.arange(max(Step, int((Box[1] - land['z0']) / s)), min(land['rows'] - Step, int((Box[3] - land['z0']) / s)), Step)
# the lowest around each corner: nowhere over the ground that is drawn when one stands there
low = np.min([H[np.ix_(j + a, i + c)] for a in range(-Step + 1, Step) for c in range(-Step + 1, Step)], 0) - Under
roll = np.random.default_rng(1194); low -= Crown * roll.random(low.shape) + Sink * np.clip((Full - low) / (Full - Least), 0, 1) ** 2
X, Z = np.meshgrid(land['x0'] + i * s, land['z0'] + j * s); P = np.stack([X, low, Z], -1).reshape(-1, 3); n = len(i); g = np.arange(len(P)).reshape(len(j), n)
T = np.concatenate([np.stack([g[:-1, :-1], g[1:, :-1], g[:-1, 1:]], -1).reshape(-1, 3), np.stack([g[:-1, 1:], g[1:, :-1], g[1:, 1:]], -1).reshape(-1, 3)]); T = T[P[T][:, :, 1].min(1) > Least]
f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
# where the ground was cut for the niche it is a wall: pieces of it would stand there by themselves
keep = f[:, 1] > .2 * np.linalg.norm(f, axis=1); T, f = T[keep], f[keep]; N = np.zeros_like(P)
for c in range(3): np.add.at(N, T[:, c], f)
ids, T = np.unique(T, return_inverse=True); T = T.reshape(-1, 3); P, N = P[ids], N[ids]; N /= np.linalg.norm(N, axis=1)[:, None]
steep = np.clip((.5 - N[:, 1]) / .2, 0, 1)[:, None]; C = (Wood * (1 - steep) + Rock * steep) * (.5 + .9 * roll.random((len(P), 1)))

b = open(Folder + 'cliffs_far.glb', 'rb').read(); size = struct.unpack('<I', b[12:16])[0]; gltf = json.loads(b[20:20 + size]); binary = bytearray(b[28 + size:])
old = next((m for m in gltf['materials'] if m['name'] == Name), None); prims = gltf['meshes'][0]['primitives']
if old is not None:   # it was there already: what is stored after its first buffer goes
    at = gltf['materials'].index(old); view = gltf['accessors'][prims[at]['attributes']['POSITION']]['bufferView']; first = prims[at]['attributes']['POSITION']
    binary = binary[:gltf['bufferViews'][view]['byteOffset']]; del gltf['bufferViews'][view:], gltf['accessors'][first:], prims[at], gltf['materials'][at]
node = gltf['nodes'][0]
def add(array, kind, component, **more):
    while len(binary) % 4: binary.append(0)
    gltf['bufferViews'].append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': array.nbytes, **({'byteStride': array.itemsize * array.shape[1]} if kind == 'VEC3' else {})}); binary.extend(array.tobytes())
    gltf['accessors'].append({'bufferView': len(gltf['bufferViews']) - 1, 'componentType': component, 'count': len(array), 'type': kind, **more}); return len(gltf['accessors']) - 1
local = (P - node['translation']) / node['scale']; pad = np.zeros((len(P), 1))
at = {'POSITION': add(local.astype('<f4'), 'VEC3', 5126, min=local.min(0).tolist(), max=local.max(0).tolist()), 'NORMAL': add(np.concatenate([np.round(N * 127), pad], 1).astype('i1'), 'VEC3', 5120, normalized=True),
    'COLOR_0': add(np.concatenate([np.round(np.clip(C, 0, 1) * 255), pad + 255], 1).astype('u1'), 'VEC4', 5121, normalized=True)}
prims.append({'attributes': at, 'indices': add(T.reshape(-1, 1).astype('<u2'), 'SCALAR', 5123), 'material': len(gltf['materials'])}); gltf['materials'].append({'name': Name, 'pbrMetallicRoughness': {'roughnessFactor': 1, 'metallicFactor': 0}})
while len(binary) % 4: binary.append(0)
gltf['buffers'] = [{'byteLength': len(binary)}]; text = json.dumps(gltf, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
with open(Folder + 'cliffs_far.glb', 'wb') as out: out.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(binary)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(binary), 0x004E4942) + binary)
print(len(T), 'triangles', len(P), 'points', 'from', P[:, 1].min().round(), 'to', P[:, 1].max().round())

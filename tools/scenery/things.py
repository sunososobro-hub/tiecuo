"""Small things and animals of the island (#1194), each by itself: what is held in the hands, a fish, the wing of a bird.
  python3 tools/scenery/things.py <things.json> <out.glb>
The json: {name: {p: [x, y, z, …], n: [normals], c: [colours, 0 to 1 as on a screen]}}, three points for each triangle, metres, each thing around its
own origin. The GLB: one node for each name, colours in the points, no pictures."""
import json, struct, sys
import numpy as np

def to_linear(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

def main(source, out):
	things = json.load(open(source)); binary = bytearray(); views, accessors, meshes, nodes = [], [], [], []
	def put(array, kind, component, normalized=False, stride=None, limits=None):
		while len(binary) % 4: binary.append(0)
		views.append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': array.nbytes, **({'byteStride': stride} if stride else {})}); binary.extend(array.tobytes())
		accessors.append({'bufferView': len(views) - 1, 'componentType': component, 'count': len(array), 'type': kind, **({'normalized': True} if normalized else {}), **(limits or {})})
		return len(accessors) - 1
	for name, thing in things.items():
		p, n, c = (np.array(thing[k], float).reshape(-1, 3) for k in 'pnc'); c = to_linear(np.clip(c, 0, 1))
		low = p.min(0); span = float((p.max(0) - low).max()) or 1; pad = np.zeros((len(p), 1))
		rows = np.concatenate([np.round((p - low) / span * 65535), np.round(n * 127), np.round(c * 255)], 1).astype(int)
		rows, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True); pad = np.zeros((len(rows), 1), int); index = index.reshape(-1, 3)
		index = index[(index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])].reshape(-1)
		at = put(np.concatenate([rows[:, :3], pad], 1).astype('<u2'), 'VEC3', 5123, True, 8, {'min': (rows[:, :3].min(0) / 65535).tolist(), 'max': (rows[:, :3].max(0) / 65535).tolist()})
		attributes = {'POSITION': at, 'NORMAL': put(np.concatenate([rows[:, 3:6], pad], 1).astype('i1'), 'VEC3', 5120, True, 4),
			'COLOR_0': put(np.concatenate([rows[:, 6:9], pad + 255], 1).astype('u1'), 'VEC4', 5121, True)}
		meshes.append({'name': name, 'primitives': [{'attributes': attributes, 'indices': put(index.astype('<u2'), 'SCALAR', 5123), 'material': 0}]})
		nodes.append({'name': name, 'mesh': len(meshes) - 1, 'translation': low.tolist(), 'scale': [span] * 3}); print(name, len(index) // 3)
	while len(binary) % 4: binary.append(0)
	text = json.dumps({'asset': {'version': '2.0'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0,
		'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': [{'name': 'plain', 'doubleSided': True,
		'pbrMetallicRoughness': {'roughnessFactor': .8, 'metallicFactor': 0}}], 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(binary)}]}, separators=(',', ':')).encode()
	text += b' ' * (-len(text) % 4)
	with open(out, 'wb') as f:
		f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(binary)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(binary), 0x004E4942) + binary)

main(*sys.argv[1:])

#!/usr/bin/env python3
"""What capture.js took out of a scene, as two GLB files for the game (#1194):

  python3 tools/scenery/convert.py <capture.json> <out folder> <area name> [options.json]

<area>_far.glb: what is seen from afar (walls, roofs, paving). <area>_near.glb: what is small or inside, for who stands close.
Plain colors of all materials become colors of vertices, pictures that do not repeat go together on one sheet: a handful of draw
calls are left. Needs numpy, scipy, Pillow and meshoptimizer (pip). Options, all lengths in meters of the scene:
  drop    [[x0,y0,z0,x1,y1,z1]]  things lying wholly in one of these are left out (what the game places itself)
  inside  the same: things lying wholly in one of these are for the near file
  pixels  110   for a meter of a sign at most
  small   1.6   across; anything smaller is for the near file
  error   {"far": 0.03, "near": 0.012}  how far simplifying may move a surface
  thin    0.07  long triangles narrower than this are left as they are: simplifying eats cords and rods (0: none)
  origin  [x,y,z] taken off all places; lift: added to y
  neon    true: what lights itself in the scene, pictures too, does so at any hour (`neon…`) and not only at night (`glow…`)
"""
import base64, ctypes, io, json, struct, sys
import numpy as np
from meshoptimizer._loader import lib as library
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

SheetWidth = 1024
# Pictures up to this size are only grain: their middle color does
Grain = 32

def floats(text, n):
	return np.frombuffer(base64.b64decode(text), '<f4').reshape(-1, n).astype(np.float64)

def to_linear(c):
	c = np.clip(c, 0, 1)
	return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def parts_of(position):
	"""A number for each triangle: the same for all that hang together by a corner"""
	_, corner = np.unique(np.round(position / 0.002).astype(np.int64), axis=0, return_inverse=True)
	corner = corner.reshape(-1)
	tri = corner.reshape(-1, 3)
	a = np.concatenate([tri[:, 0], tri[:, 1]]); b = np.concatenate([tri[:, 1], tri[:, 2]])
	n = corner.max() + 1
	return connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(n, n)), directed=False)[1][tri[:, 0]]

def boxes_of(position, part):
	n = part.max() + 1
	tri = position.reshape(-1, 3, 3)
	low = np.full((n, 3), np.inf); high = np.full((n, 3), -np.inf)
	np.minimum.at(low, part, tri.min(1)); np.maximum.at(high, part, tri.max(1))
	return low, high

def lie_in(low, high, boxes):
	out = np.zeros(len(low), bool)
	for b in boxes:
		out |= (low >= b[:3]).all(1) & (high <= b[3:]).all(1)
	return out

def weld(columns, grids):
	"""Corners that are alike in everything become one"""
	key = np.concatenate([np.round(c / g).astype(np.int64) for c, g in zip(columns, grids)], axis=1)
	_, first, index = np.unique(key, axis=0, return_index=True, return_inverse=True)
	return first, index.reshape(-1).astype(np.uint32)

def simplify(position, color, uv, index, error):
	if len(index) < 300 or error <= 0:
		return index
	position = np.ascontiguousarray(position, np.float32)
	span = float((position.max(0) - position.min(0)).max())
	extra = np.ascontiguousarray(np.concatenate([color, uv], 1), np.float32)
	weights = np.array([1, 1, 1, 0.5, 0.5], np.float32)
	out = np.zeros(len(index), np.uint32)
	# the package's own call leaves the types open, which breaks it
	call = library.meshopt_simplifyWithAttributes
	size, number = ctypes.c_size_t, ctypes.c_float
	call.restype = size
	call.argtypes = [ctypes.c_void_p, ctypes.c_void_p, size, ctypes.c_void_p, size, size, ctypes.c_void_p, size, ctypes.c_void_p, size, ctypes.c_void_p, size, number, ctypes.c_uint, ctypes.c_void_p]
	count = call(out.ctypes.data, index.ctypes.data, len(index), position.ctypes.data, len(position), 12, extra.ctypes.data, 20, weights.ctypes.data, 5, None, 3, error / span, 0, None)
	return out[:count] if count else index

def thin_ones(position, index, width):
	"""Which triangles are long slivers, as the sides of a cord: over 0.4 long and narrower than `width`"""
	tri = position[index.reshape(-1, 3)]
	edges = np.linalg.norm(tri - np.roll(tri, 1, 1), axis=2).max(1)
	area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
	return (edges > 0.4) & (area < width * edges)

def put_on_sheet(pictures):
	"""Rows of pictures, the tallest first. Gives the sheet and where each one lies"""
	size = {k: p.size for k, p in pictures.items()}
	at, x, y, row = {}, 0, 0, 0
	for k in sorted(pictures, key=lambda k: -size[k][1]):
		w, h = size[k][0] + 4, size[k][1] + 4
		if x + w > SheetWidth:
			x, y, row = 0, y + row, 0
		at[k] = (x + 2, y + 2); x += w; row = max(row, h)
	sheet = Image.new('RGBA', (SheetWidth, max(4, (y + row + 3) // 4 * 4)))
	for k, p in pictures.items():
		# the edge once more around it, so that a smaller copy of the sheet does not mix in the neighbor
		for dx, dy in [(-2, -2), (2, -2), (-2, 2), (2, 2), (-2, 0), (2, 0), (0, -2), (0, 2), (0, 0)]:
			sheet.paste(p, (at[k][0] + dx, at[k][1] + dy))
	return sheet, at

def write_glb(path, groups, images):
	binary = bytearray(); views, accessors, textures, pictures, materials, primitives = [], [], [], [], [], []
	def view(data, target=None):
		while len(binary) % 4: binary.append(0)
		views.append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(data), **({'target': target} if target else {})})
		binary.extend(data); return len(views) - 1
	def accessor(array, kind, component, normalized=False, limits=False):
		width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[kind]
		flat = array.reshape(len(array), -1)
		step = flat.dtype.itemsize * width
		v = {'bufferView': view(flat.tobytes(), 34963 if kind == 'SCALAR' else 34962), 'componentType': component, 'count': len(array), 'type': kind}
		if kind != 'SCALAR' and step % 4:
			raise ValueError('not on a multiple of 4')
		if normalized: v['normalized'] = True
		if limits: v['min'], v['max'] = flat.min(0).tolist(), flat.max(0).tolist()
		accessors.append(v); return len(accessors) - 1
	low = np.min([g['position'].min(0) for g in groups], 0); span = float(np.max([g['position'].max(0) - low for g in groups]))
	slots = {}
	for g in groups:
		look = {'roughnessFactor': g['roughness'], 'metallicFactor': g['metalness']}
		if g['image'] is not None:
			if g['image'] not in slots:
				data = io.BytesIO(); images[g['image']].save(data, 'WEBP', quality=86, method=6)
				pictures.append({'bufferView': view(data.getvalue()), 'mimeType': 'image/webp'})
				textures.append({'extensions': {'EXT_texture_webp': {'source': len(pictures) - 1}}})
				slots[g['image']] = len(textures) - 1
			look['baseColorTexture'] = {'index': slots[g['image']]}
		materials.append({'name': g['name'], 'pbrMetallicRoughness': look, **({'doubleSided': True} if g['twoSided'] else {}),
			**({'alphaMode': 'MASK', 'alphaCutoff': 0.5} if g['cutout'] else {})})
		n = len(g['position']); pad = np.zeros((n, 1))
		attributes = {
			'POSITION': accessor(np.concatenate([np.round((g['position'] - low) / span * 65535), pad], 1).astype('<u2')[:, :4], 'VEC4', 5123, True, True),
			'NORMAL': accessor(np.concatenate([np.round(g['normal'] * 127), pad], 1).astype('i1'), 'VEC4', 5120, True),
			'COLOR_0': accessor(np.concatenate([np.round(g['color'] * 255), pad + 255], 1).astype('u1'), 'VEC4', 5121, True)}
		for name in ('POSITION', 'NORMAL'):   # three numbers, four apart
			a = accessors[attributes[name]]; a['type'] = 'VEC3'; views[a['bufferView']]['byteStride'] = 8 if name == 'POSITION' else 4
			if 'min' in a: a['min'], a['max'] = a['min'][:3], a['max'][:3]
		if g['image'] is not None:
			attributes['TEXCOORD_0'] = accessor(g['uv'].astype('<f4'), 'VEC2', 5126)
		primitives.append({'attributes': attributes, 'indices': accessor(g['index'].astype('<u2' if n < 65536 else '<u4'), 'SCALAR', 5123 if n < 65536 else 5125), 'material': len(materials) - 1})
	while len(binary) % 4: binary.append(0)
	used = ['KHR_mesh_quantization'] + (['EXT_texture_webp'] if textures else [])
	text = json.dumps({'asset': {'version': '2.0'}, 'extensionsUsed': used, 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': [0]}],
		'nodes': [{'mesh': 0, 'translation': low.tolist(), 'scale': [span] * 3}], 'meshes': [{'primitives': primitives}], 'materials': materials,
		**({'textures': textures, 'images': pictures} if textures else {}), 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(binary)}]},
		separators=(',', ':')).encode()
	text += b' ' * (-len(text) % 4)
	with open(path, 'wb') as f:
		f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(binary)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(binary), 0x004E4942) + binary)

def main(source, folder, area, options=None):
	taken = json.load(open(source)); opt = json.load(open(options)) if options else {}
	pictures = {i['id']: Image.open(io.BytesIO(base64.b64decode(i['png']))).convert('RGBA') for i in taken['images']}
	shift = np.array([0, opt.get('lift', 0), 0]) - np.array(opt.get('origin', [0, 0, 0]))
	recolor = opt.get('recolor', {})
	pieces, signs, tiles, spread = [], {}, {}, {}

	for m in taken['materials']:
		position, normal, uv, color = floats(m['position'], 3), floats(m['normal'], 3), floats(m['uv'], 2), floats(m['color'], 3)
		tint, image = np.array(m['tint']), m['image']
		if image is not None and (max(pictures[image].size) <= Grain or (max(pictures[image].size) <= 64 and not m['flat'] and m['type'] != 'MeshBasicMaterial')) and not m['cutout']:
			pixels = np.asarray(pictures[image], np.float64)[..., :3] / 255
			tint, image = tint * pixels.mean((0, 1)), None
		glow = np.array(m['glow'])
		lit = m['type'] == 'MeshBasicMaterial' or glow.sum() > 0.25
		name = '/'.join(str(int(round(v * 255))) for v in tint)
		color = np.clip(np.array(recolor[name]) / 255 if name in recolor else color * tint + glow * 0.4, 0, 1) * np.ones_like(position)
		part = parts_of(position); low, high = boxes_of(position, part)
		if image is not None:
			x = np.array(m['matrix']).reshape(3, 3).T   # where the picture lies, out of its repeats
			uv = (x[:2, :2] @ uv.T).T + x[:2, 2]
			# whole turns of the picture taken off each thing
			least = np.full((part.max() + 1, 2), np.inf); np.minimum.at(least, part, uv.reshape(-1, 3, 2).min(1))
			uv = uv - np.repeat(np.floor(least + 1e-4)[part], 3, 0)
			if m['flipY']: uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1)
			once = (uv.reshape(-1, 3, 2).max((0, 1)) <= 1.002).all() and (uv.min(0) >= -0.002).all()
			(signs if once else tiles)[image] = True
			if once:   # how many meters of the scene its whole width and height are
				a, b = position[1::3] - position[::3], position[2::3] - position[::3]
				meters = np.linalg.norm(np.cross(a, b), axis=1).sum()
				u, v = uv[1::3] - uv[::3], uv[2::3] - uv[::3]
				share = np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]).sum()
				spread[image] = max(spread.get(image, 0), (meters / share) ** 0.5 if share > 1e-6 else 0)
		else:
			uv = np.zeros((len(position), 2)); once = False
		gone = lie_in(low, high, opt.get('drop', []))
		near = lie_in(low, high, opt.get('inside', [])) | (np.linalg.norm(high - low, axis=1) < opt.get('small', 1.6))
		kind = 'plain' if image is None else 'sheet' if once else f'tile{image}'
		metal = image is None and m['metalness'] > 0.2
		# a picture on something carved, whose corners are smoothed, and not on a wall
		face = np.cross(position[1::3] - position[::3], position[2::3] - position[::3]); face /= np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-9)
		carved = image is not None and not m['flat'] and not lit and np.abs((face * normal[::3]).sum(1)).mean() < 0.97
		look = (kind, 'neon' if lit and opt.get('neon') else 'glow' if lit and image is None else 'round' if carved else 'flat' if m['flat'] or image is not None or lit else 'round', metal, bool(m['twoSided'] and image is None) or kind.startswith('tile') and m['twoSided'], bool(m['cutout'] and image is not None and np.asarray(pictures[image])[..., 3].min() < 250))
		for where, mask in (('far', ~near & ~gone), ('near', near & ~gone)):
			keep = np.repeat(mask[part], 3)
			if keep.any():
				pieces.append({'where': where, 'look': look, 'image': image, 'once': once, 'position': position[keep] + shift, 'normal': normal[keep], 'uv': uv[keep], 'color': to_linear(color[keep])})

	# no finer than can be seen
	for k in signs:
		if k not in tiles:
			w, h = pictures[k].size
			share = min(1, spread[k] * opt.get('pixels', 110) / (w * h) ** 0.5, 768 / max(w, h))
			pictures[k] = pictures[k].resize((max(4, round(w * share)), max(4, round(h * share))), Image.LANCZOS)
	# a picture both repeated and not has to stay by itself
	sheets = {}
	for where in ('far', 'near'):
		here = [p for p in pieces if p['where'] == where and p['once'] and p['image'] not in tiles]
		sheets[where], at = put_on_sheet({p['image']: pictures[p['image']] for p in here} or {-1: Image.new('RGBA', (4, 4))})
		for p in here:
			w, h = pictures[p['image']].size; x, y = at[p['image']]
			p['uv'] = (np.clip(p['uv'], 0, 1) * [w, h] + [x, y]) / sheets[where].size
	for p in pieces:
		if p['image'] is not None and p['image'] in tiles:
			p['look'] = (f"tile{p['image']}", *p['look'][1:])
	for where in ('far', 'near'):
		groups, before = [], 0
		images = {'sheet': sheets[where], **{f'tile{k}': pictures[k].convert('RGB') for k in tiles}}
		for look in sorted({p['look'] for p in pieces if p['where'] == where}):
			own = [p for p in pieces if p['where'] == where and p['look'] == look]
			position, normal, uv, color = (np.concatenate([p[k] for p in own]) for k in ('position', 'normal', 'uv', 'color'))
			before += len(position) // 3
			columns, grids = [position, color, uv], [0.001, 1 / 255, 1 / 2048]
			if look[1] == 'round': columns.append(normal); grids.append(0.05)
			first, index = weld(columns, grids)
			thin = thin_ones(position[first], index, opt.get('thin', 0))
			rest = simplify(position[first], color[first], uv[first] if look[0] != 'plain' else uv[first] * 0, index.reshape(-1, 3)[~thin].reshape(-1), opt.get('error', {}).get(where, 0.02))
			index = np.concatenate([rest, index.reshape(-1, 3)[thin].reshape(-1)])
			used, index = np.unique(index, return_inverse=True); first = first[used]
			groups.append({'name': '_'.join([look[1], look[0]] + (['metal'] if look[2] else [])), 'image': None if look[0] == 'plain' else look[0], 'roughness': 0.5 if look[2] else 0.85,
				'metalness': 0.35 if look[2] else 0, 'twoSided': look[3], 'cutout': look[4], 'position': position[first], 'normal': normal[first], 'uv': uv[first], 'color': color[first], 'index': index.reshape(-1)})
		if not groups: continue
		path = f'{folder}/{area}_{where}.glb'
		write_glb(path, groups, images)
		size = len(open(path, 'rb').read())
		print(f"{path}: {sum(len(g['index']) for g in groups) // 3} triangles of {before}, {len(groups)} materials, {size // 1024} KB")
		for g in groups: print('  ', g['name'], len(g['index']) // 3, 'of', len(g['position']), 'corners', images[g['image']].size if g['image'] else '')

if __name__ == '__main__':
	main(*sys.argv[1:])

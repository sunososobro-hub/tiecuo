#!/usr/bin/env python3
"""The pictures of a converted area (#1194), by themselves: which are too coarse, and a better one in the place of one.

  python3 tools/scenery/pictures.py check <file.glb>... [--least 40]
  python3 tools/scenery/pictures.py swap <file.glb> <x,y,z>=<picture>@<pixels tall>... [<x,y,z>=...]

check lists the pictures on the sheets with fewer pixels for a meter than that, and ends with 1 if there are any: a page that
loads its pictures late may have been captured with its first, tiny ones. swap lays pictures at the end of the sheet and turns all that shows
the one at a place (meters of the file, the middle of a panel) to the new one; with nothing after the = that panel goes, and all that
show the same part of the sheet. Needs numpy and Pillow."""
import io, json, struct, sys
import numpy as np
from PIL import Image
from convert import parts_of

Kinds = {5120: 'i1', 5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
Widths = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

class File:
	def __init__(self, path):
		data = open(path, 'rb').read(); size = struct.unpack('<I', data[12:16])[0]
		self.path, self.json, self.binary = path, json.loads(data[20:20 + size]), data[28 + size:]
		self.pieces = [bytearray(self.binary[v.get('byteOffset', 0):][:v['byteLength']]) for v in self.json['bufferViews']]

	def read(self, number):
		a = self.json['accessors'][number]; view = self.json['bufferViews'][a['bufferView']]
		kind, width = np.dtype(Kinds[a['componentType']]), Widths[a['type']]
		step = view.get('byteStride', kind.itemsize * width)
		rows = np.frombuffer(self.pieces[a['bufferView']], 'u1').reshape(-1, step)[:a['count'], :kind.itemsize * width]
		return np.frombuffer(rows.tobytes(), kind).reshape(a['count'], width)

	def sheets(self):
		"""(primitive, number of the image, positions in meters, uvs, index) of all that shows a part of a sheet"""
		node = self.json['nodes'][0]
		for p in self.json['meshes'][0]['primitives']:
			material = self.json['materials'][p['material']]
			if 'sheet' not in material['name']: continue
			texture = self.json['textures'][material['pbrMetallicRoughness']['baseColorTexture']['index']]
			image = texture['extensions']['EXT_texture_webp']['source']
			position = self.read(p['attributes']['POSITION']) / 65535 * node['scale'] + node['translation']
			yield p, image, position, self.read(p['attributes']['TEXCOORD_0']).astype(np.float64), self.read(p['indices']).reshape(-1)

	def picture(self, image):
		return Image.open(io.BytesIO(bytes(self.pieces[self.json['images'][image]['bufferView']])))

	def write(self):
		binary = bytearray()
		for view, piece in zip(self.json['bufferViews'], self.pieces):
			while len(binary) % 4: binary.append(0)
			view['byteOffset'], view['byteLength'] = len(binary), len(piece); binary.extend(piece)
		while len(binary) % 4: binary.append(0)
		self.json['buffers'] = [{'byteLength': len(binary)}]
		text = json.dumps(self.json, separators=(',', ':'), ensure_ascii=False).encode(); text += b' ' * (-len(text) % 4)
		with open(self.path, 'wb') as f:
			f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(binary)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(binary), 0x004E4942) + binary)

def panels(position, uv, index, size):
	"""For each thing that hangs together: its middle, its size in meters, where it lies on the sheet, pixels for a meter"""
	corner = position[index]; part = parts_of(corner)
	for k in range(part.max() + 1):
		own = index.reshape(-1, 3)[part == k]; at, on = position[own], uv[own] * size
		area = np.linalg.norm(np.cross(at[:, 1] - at[:, 0], at[:, 2] - at[:, 0]), axis=1).sum()
		u, v = on[:, 1] - on[:, 0], on[:, 2] - on[:, 0]
		pixels = np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]).sum()
		flat = at.reshape(-1, 3); there = on.reshape(-1, 2)
		yield {'middle': (flat.min(0) + flat.max(0)) / 2, 'size': flat.max(0) - flat.min(0), 'area': area, 'on': (*there.min(0), *there.max(0)), 'density': (pixels / area) ** 0.5 if area > 0 else 1e9}

def check(paths, least):
	bad = 0
	for path in paths:
		file = File(path)
		for _, image, position, uv, index in file.sheets():
			for p in panels(position, uv, index, file.picture(image).size):
				if p['density'] >= least or p['area'] < 0.05: continue
				bad += 1
				print(f"{path.split('/')[-1]}: {p['density']:.0f} pixels for a meter at {np.round(p['middle'], 1).tolist()}, {np.round(p['size'], 2).tolist()} m, on the sheet {np.round(p['on']).tolist()}")
	print(f'{bad} pictures under {least} pixels for a meter')
	return bad

def swap(path, wanted):
	file = File(path); sheets = list(file.sheets()); image = sheets[0][1]
	old = file.picture(image).convert('RGBA'); width, height = old.size
	new, rects, x, y, row = [], [], 0, height, 0
	for where, name in wanted:
		found = min((p for s in sheets for p in panels(*s[2:], (width, height))), key=lambda p: np.linalg.norm(p['middle'] - where))
		if np.linalg.norm(found['middle'] - where) > 0.5: raise SystemExit(f'nothing at {where}')
		if not name:
			rects.append((found['on'], None)); continue
		name, tall = name.rsplit('@', 1)
		picture = Image.open(name).convert('RGBA')
		if picture.height > int(tall): picture = picture.resize((round(picture.width * int(tall) / picture.height), int(tall)), Image.LANCZOS)
		if x + picture.width + 4 > width: x, y, row = 0, y + row, 0
		rects.append((found['on'], (x + 2, y + 2, picture.width, picture.height))); new.append((picture, x + 2, y + 2))
		x += picture.width + 4; row = max(row, picture.height + 4)
	sheet = Image.new('RGBA', (width, (y + row + 3) // 4 * 4)); sheet.paste(old, (0, 0))
	for (u0, v0, u1, v1), _ in rects: sheet.paste((0, 0, 0, 0), (int(u0) - 2, int(v0) - 2, int(u1) + 3, int(v1) + 3))
	for picture, px, py in new: sheet.paste(picture, (px, py))
	for p, _, _, uv, index in sheets:
		on = uv * [width, height]; out = on.copy(); keep = np.ones(len(index) // 3, bool)
		for (u0, v0, u1, v1), to in rects:
			own = ((on > [u0 - 1, v0 - 1]) & (on < [u1 + 1, v1 + 1])).all(1)
			if to: out[own] = (on[own] - [u0, v0]) / [u1 - u0, v1 - v0] * to[2:] + to[:2]
			else: keep &= ~own[index.reshape(-1, 3)].all(1)
		file.pieces[file.json['accessors'][p['attributes']['TEXCOORD_0']]['bufferView']] = bytearray((out / sheet.size).astype('<f4').tobytes())
		if not keep.all():
			a = file.json['accessors'][p['indices']]; a['count'] = int(keep.sum()) * 3
			file.pieces[a['bufferView']] = bytearray(index.reshape(-1, 3)[keep].astype(Kinds[a['componentType']]).tobytes())
	data = io.BytesIO(); sheet.save(data, 'WEBP', quality=90, method=6)
	file.pieces[file.json['images'][image]['bufferView']] = bytearray(data.getvalue())
	file.write(); print(f'{path}: sheet {width} x {height} -> {sheet.size}, {len(data.getvalue()) // 1024} KB')

if __name__ == '__main__':
	what, *rest = sys.argv[1:]
	if what == 'check':
		least = float(rest[rest.index('--least') + 1]) if '--least' in rest else 40
		sys.exit(1 if check([r for r in rest if r.endswith('.glb')], least) else 0)
	swap(rest[0], [(np.array([float(v) for v in place.split(',')]), name) for place, name in (r.split('=', 1) for r in rest[1:])])

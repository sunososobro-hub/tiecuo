#!/usr/bin/env python3
"""Lanterns of a converted area that came as plain colors, over to the material that lights itself at night (#1194): run it after convert.py.

  python3 tools/scenery/lanterns.py <file.glb>...

Strings of lanterns are one big mesh in the scene, taller than one by itself, and so they are not among the props. What is meant:
a thing that hangs together, upright, as wide as deep, red or cream. Run again it finds nothing more. Needs numpy and scipy."""
import sys
import numpy as np
from convert import parts_of
from pictures import File

Corners = ('POSITION', 'NORMAL', 'COLOR_0')

def find(position, color, index):
	"""Which triangles belong to one"""
	corner = position[index]; part = parts_of(corner); found = np.zeros(len(part), bool)
	for k in range(part.max() + 1):
		mine = part == k
		if not 40 <= mine.sum() <= 110: continue
		here = corner[np.repeat(mine, 3)]; wide, tall, deep = here.max(0) - here.min(0)
		r, g, b = np.median(color[index][np.repeat(mine, 3)], axis=0)
		isRed, isCream = 0.28 < r < 0.55 and g < 0.1 and b < 0.1, 0.6 < r < 0.8 and 0.35 < g < 0.5 and 0.15 < b < 0.3
		if abs(wide - deep) < 0.06 and 0.2 < wide < 0.6 and 1.1 < tall / max(wide, deep) < 3 and (isRed or isCream): found[mine] = True
	return found

for path in sys.argv[1:]:
	file = File(path); node = file.json['nodes'][0]; materials = file.json['materials']; moved = 0
	primitives = file.json['meshes'][0]['primitives']
	lit = next((p for p in primitives if materials[p['material']]['name'] == 'glow_plain'), None)
	if lit is None: print(path, 'has nothing that lights itself'); continue

	def put(number, rows, kind):
		"""More rows at the end of what an accessor has, in its own steps"""
		a = file.json['accessors'][number]; view = file.json['bufferViews'][a['bufferView']]; rows = rows.astype(kind)
		step = view.get('byteStride', rows.itemsize * rows.shape[1])
		raw = np.zeros((len(rows), step), 'u1'); raw[:, :rows.itemsize * rows.shape[1]] = np.frombuffer(rows.tobytes(), 'u1').reshape(len(rows), -1)
		file.pieces[a['bufferView']].extend(raw.tobytes()); a['count'] += len(rows)
		if 'min' in a:
			a['min'] = np.minimum(a['min'], rows.min(0)).tolist(); a['max'] = np.maximum(a['max'], rows.max(0)).tolist()

	for p in primitives:
		if materials[p['material']]['name'] != 'flat_plain': continue
		raw = {name: file.read(p['attributes'][name]) for name in Corners}; index = file.read(p['indices']).reshape(-1)
		chosen = find(raw['POSITION'] / 65535 * node['scale'] + node['translation'], raw['COLOR_0'][:, :3] / 255, index)
		if not chosen.any(): continue
		mask = np.repeat(chosen, 3); used, new = np.unique(index[mask], return_inverse=True)
		first = file.json['accessors'][lit['attributes']['POSITION']]['count']
		if first + len(used) > 65535: raise ValueError('too many corners')
		for name in Corners: put(lit['attributes'][name], raw[name][used], raw[name].dtype)
		put(lit['indices'], (new.reshape(-1, 1) + first), '<u2')
		# what is left keeps only its own corners
		used, rest = np.unique(index[~mask], return_inverse=True); left = file.json['accessors'][p['indices']]
		file.pieces[left['bufferView']] = bytearray(rest.reshape(-1).astype(index.dtype).tobytes()); left['count'] = len(rest); moved += int(chosen.sum())
		for name in Corners:
			a = file.json['accessors'][p['attributes'][name]]; view = file.json['bufferViews'][a['bufferView']]
			step = view.get('byteStride', raw[name].itemsize * raw[name].shape[1])
			rows = np.frombuffer(bytes(file.pieces[a['bufferView']]), 'u1').reshape(-1, step)[used]
			file.pieces[a['bufferView']] = bytearray(rows.tobytes()); a['count'] = len(used)
			if 'min' in a: a['min'], a['max'] = raw[name][used].min(0).tolist(), raw[name][used].max(0).tolist()
	if moved: file.write()
	print(path, moved, 'triangles of lanterns')

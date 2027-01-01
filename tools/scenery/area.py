#!/usr/bin/env python3
"""The settings of an area of the town out of what was captured (#1194): what of the library stands where, floors, solids.

  python3 tools/scenery/area.py <capture.json> tools/scenery/areas/<area>.json src/resources/reserved/town <area>

The capture has, beside what capture.js gives: props [{id, at: [[x, y, z, turn, scaleX, scaleY, scaleZ]]}], solids [{x, z, r, lo, hi}
or {x0, z0, x1, z1, lo, hi}], lo and hi the lowest and highest ground around it. The options (see areas/summit.json): box, lift,
slots {id: name in modelSlots.json, or [name, meters tall]}, props (more of them, in the meters of the scene), floors (the same)."""
import json, sys

# Shoes stand on the paving, which is drawn this much above the height one walks on
Paving = 0.06
Below, Above = 0.5, 3.5

def short(v, n=2):
	v = round(float(v), n) + 0.0
	return int(v) if v == int(v) else v

def main(source, options, folder, area):
	taken, opt = json.load(open(source)), json.load(open(options))
	lift, props = opt.get('lift', 0), {}
	models = json.load(open(f'{folder}/../../models.json'))['models']

	def put(slot, x, y, z, turn=0, scale=1, wide=None):
		props.setdefault(slot, []).append([short(x), short(y + lift), short(z), short(turn, 3), short(scale, 3)] +
			([short(wide, 3)] if wide is not None and abs(wide - scale) > 1e-3 else []))

	for prop in taken['props']:
		slot = opt['slots'].get(prop['id'])
		if slot is None:
			print('left out:', prop['id'], len(prop['at']))
			continue
		for x, y, z, turn, wide, scale, *_ in prop['at']:
			if isinstance(slot, list):
				model = models[slot[0]]
				put(slot[0], x, y, z, turn, slot[1] / (model['max'][1] - model['min'][1]) * scale)
			else:
				put(slot, x, y, z, turn, scale, wide)
	for slot, places in opt.get('props', {}).items():
		for place in places: put(slot, *place)

	floors = [{**f, **{k: short(f[k] + lift + Paving) for k in ('y', 'y1') if k in f}} for f in opt['floors']]
	solids = []
	for s in taken['solids']:
		where = ('x', 'z', 'r') if 'r' in s else ('x0', 'z0', 'x1', 'z1')
		solids.append([short(s[k]) for k in where] + [short(s['lo'] + lift - Below, 1), short(s['hi'] + lift + Above, 1)])

	rows = lambda items, n=1: ',\n'.join('\t\t' + ', '.join(json.dumps(i) for i in items[k:k + n]) for k in range(0, len(items), n))
	text = ',\n'.join([
		'{\n\t"note": ' + json.dumps(opt['note'], ensure_ascii=False), '\t"box": ' + json.dumps(opt['box']),
		'\t"files": ' + json.dumps({k: f'{area}_{k}.glb' for k in ('far', 'near')}),
		'\t"props": {\n' + ',\n'.join(f'\t\t"{k}": {json.dumps(v)}' for k, v in props.items()) + '\n\t}',
		'\t"floors": [\n' + rows(floors) + '\n\t]', '\t"solids": [\n' + rows(solids, 6) + '\n\t]\n}\n'])
	json.loads(text)
	open(f'{folder}/{area}.json', 'w').write(text)
	print(f"{area}: {sum(map(len, props.values()))} props of {len(props)} kinds, {len(floors)} floors, {len(solids)} solids")

if __name__ == '__main__':
	main(*sys.argv[1:])

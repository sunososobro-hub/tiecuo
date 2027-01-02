#!/usr/bin/env python3
"""The settings of an area of the town out of what was captured (#1194): what of the library stands where, floors, solids.

  python3 tools/scenery/area.py <capture.json> tools/scenery/areas/<area>.json src/resources/reserved/town <area>

The capture has, beside what capture.js gives: props [{id, at: [[x, y, z, turn, scaleX, scaleY, scaleZ]]}], solids [{x, z, r, lo, hi},
{x0, z0, x1, z1, lo, hi} or, turned, {quad: four [x, z], lo, hi}], lo and hi the lowest and highest ground around it; and if the ground
is paved unevenly, grid {x0, z0, step, columns, rows} with paved: a height in centimeters for each, or null. The options (see
areas/summit.json): box, lift, slots {id: name in modelSlots.json, or [name, meters tall]; an id which is such a name needs none}, big [names, or patterns for them: what
is as big as a house and seen from afar],
props (more of them, in the meters of the scene), floors (the same), leaveOut {pattern for names: which parts of
such a model are not drawn, a pattern for the names of its nodes}. Handed on as it is: water (src/lib/scenery/town.ts says what
it is). wood [names]: trees, drawn a kind at a time and seen from afar; their places are many and go into a file of their own,
<area>_wood.bin, six int16 for each: x, y, z in centimeters from `middle`, turn in 1/10000, width and height in 1/1000. rooted [those
which grow out of the ground: land.mjs sets them down on it], low [those of them which are seen from close by only]. middle [x, y, z]: an area
far from 0 (an int16 ends at 327 m); its heights of paving are from that y on. A long path is not paved square by square: ways
[{half: half its width, line: [[x, z, y]]}] in the capture. top: how high the area reaches; seen: from how far its big things are seen;
open [[x0, z0, x1, z1]]: ground without trees. bare [the same]: without grass either. under: its ways run through the
mountain, whose ground is not lowered for them (land.mjs).
pads [{at: [x, z], turn, half: [wide, deep], y, ease}]: the land is made flat there, at y over the sea, and runs into what is around over `ease`
meters (land.mjs). timed [{file, hours, solids}]: what is there at some hours only, each one a file of convert.py, its solids as the game has them.
clouds [[x, y, z, half its width, how thick]]: a band of them around a mountain. mist {box, low, high, ease}: where one walks through them."""
import json, math, re, sys
from array import array

# No height, in a file of heights
Nowhere = -32768
# Shoes stand on the paving, which is drawn this much above the height one walks on
Paving = 0.06
Below, Above = 0.5, 3.5

def short(v, n=2):
	v = round(float(v), n) + 0.0
	return int(v) if v == int(v) else v

def main(source, options, folder, area):
	taken, opt = json.load(open(source)), json.load(open(options))
	lift, props = opt.get('lift', 0), {}
	middle = opt.get('middle', [0, 0, 0])
	models = json.load(open(f'{folder}/../../models.json'))['models']
	names = set(json.load(open(f'{folder}/../../modelSlots.json'))['models'])
	# the plants have no model of that name: the game grows others in their places (`scenery.plants` of config.json)
	names |= set(json.load(open(f'{folder}/../../config.json'))['scenery']['plants']['kinds'])

	def put(slot, x, y, z, turn=0, scale=1, wide=None, deep=None):
		wide = scale if wide is None else wide
		deep = wide if deep is None else deep
		more = [wide, deep] if abs(deep - wide) > 1e-3 else [wide] if abs(wide - scale) > 1e-3 else []
		props.setdefault(slot, []).append([short(x), short(y + lift), short(z), short(turn, 3), short(scale, 3)] + [short(v, 3) for v in more])

	for prop in taken['props']:
		slot = opt.get('slots', {}).get(prop['id'], prop['id'] if prop['id'] in names else None)
		if slot is None:
			print('left out:', prop['id'], len(prop['at']))
			continue
		for x, y, z, turn, wide, scale, *rest in prop['at']:
			deep = rest[0] if rest else wide
			if isinstance(slot, list):
				model = models[slot[0]]
				put(slot[0], x, y, z, turn, slot[1] / (model['max'][1] - model['min'][1]) * scale)
			else:
				put(slot, x, y, z, turn, scale, wide, deep)
	for slot, places in opt.get('props', {}).items():
		for place in places: put(slot, *place)

	floors = [{**f, **{k: short(f[k] + lift + Paving) for k in ('y', 'y1') if k in f}} for f in opt.get('floors', []) + taken.get('floors', [])]
	more = []
	if 'paved' in taken:
		heights = array('h', [Nowhere if h is None else round(h + (lift + Paving - middle[1]) * 100) for h in taken['paved']])
		if sys.byteorder == 'big': heights.byteswap()
		open(f'{folder}/{area}_floor.bin', 'wb').write(heights.tobytes())
		more.append('\t"paved": ' + json.dumps({'file': f'{area}_floor.bin', **taken['grid'], **({'base': middle[1]} if middle[1] else {})}))
	if taken.get('ways'):
		more.append('\t"ways": [\n' + ',\n'.join('\t\t{"half": %s, "line": %s}' % (w['half'], json.dumps([[short(x), short(z), short(y + lift + Paving)] for x, z, y in w['line']], separators=(',', ':'))) for w in taken['ways']) + '\n\t]')
	more += [f'\t"{key}": {json.dumps(opt[key])}' for key in ('top', 'seen', 'open', 'bare', 'under', 'laid', 'pads') if key in opt]
	if 'timed' in opt:
		more.append('\t"timed": [\n' + ',\n'.join('\t\t' + json.dumps(one) for one in opt['timed']) + '\n\t]')
	if 'mist' in opt:
		more.append('\t"mist": ' + json.dumps({**opt['mist'], **{k: opt['mist'][k] + lift for k in ('low', 'high')}}))
	if 'clouds' in opt:
		more.append('\t"clouds": [\n' + ',\n'.join('\t\t' + ', '.join(json.dumps([x, short(y + lift), z, *rest]) for x, y, z, *rest in opt['clouds'][k:k + 6]) for k in range(0, len(opt['clouds']), 6)) + '\n\t]')
	big = [slot for slot in props if any(re.fullmatch(pattern, slot) for pattern in opt.get('big', []))]
	if big:
		more.append('\t"big": ' + json.dumps(big))
	leftOut = {slot: pattern for slot in props for key, pattern in opt.get('leaveOut', {}).items() if re.fullmatch(key, slot)}
	if leftOut:
		more.append('\t"leaveOut": ' + json.dumps(leftOut))
	more += [f'\t"{key}": {json.dumps(opt[key])}' for key in ('water',) if key in opt]
	opt['wood'] = [slot for slot in opt.get('wood', []) if slot in props]
	if opt['wood']:
		numbers = array('h')
		for slot in opt['wood']:
			for x, y, z, turn, scale, *wide in props[slot]:
				wide = wide[0] if wide else scale
				numbers.extend(round(v) for v in ((x - middle[0]) * 100, (y - middle[1]) * 100, (z - middle[2]) * 100, (turn + math.pi) % (2 * math.pi) * 10000 - 10000 * math.pi, wide * 1000, scale * 1000))
		if sys.byteorder == 'big': numbers.byteswap()
		open(f'{folder}/{area}_wood.bin', 'wb').write(numbers.tobytes())
		more.append('\t"wood": ' + json.dumps({'file': f'{area}_wood.bin', 'kinds': {slot: len(props.pop(slot)) for slot in opt['wood']}, 'rooted': opt.get('rooted', []),
			**({'low': opt['low']} if 'low' in opt else {}), **({'middle': middle} if any(middle) else {})}))
	solids = []
	for s in taken['solids']:
		if 'quad' in s:
			where = [v for corner in s['quad'] for v in corner]
		else:
			where = [s[k] for k in (('x', 'z', 'r') if 'r' in s else ('x0', 'z0', 'x1', 'z1'))]
		solids.append([short(v) for v in where] + [short(s['lo'] + lift - Below, 1), short(s['hi'] + lift + Above, 1)])

	rows = lambda items, n=1: ',\n'.join('\t\t' + ', '.join(json.dumps(i) for i in items[k:k + n]) for k in range(0, len(items), n))
	text = ',\n'.join([
		'{\n\t"note": ' + json.dumps(opt['note'], ensure_ascii=False), '\t"box": ' + json.dumps(opt['box']),
		'\t"files": ' + json.dumps({k: f'{area}_{k}.glb' for k in ('far', 'near') if k not in opt.get('without', [])}),
		'\t"props": {\n' + ',\n'.join(f'\t\t"{k}": {json.dumps(v)}' for k, v in props.items()) + '\n\t}',
		'\t"floors": [' + ('\n' + rows(floors) + '\n\t' if floors else '') + ']', *more, '\t"solids": [\n' + rows(solids, 6) + '\n\t]\n}\n'])
	json.loads(text)
	open(f'{folder}/{area}.json', 'w').write(text)
	print(f"{area}: {sum(map(len, props.values()))} props of {len(props)} kinds, {len(floors)} floors, {len(solids)} solids")

if __name__ == '__main__':
	main(*sys.argv[1:])

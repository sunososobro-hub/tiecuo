"""The concrete of the scenery train (#1392): what stands under the line is concrete too, whatever the reference painted it with.

  python3 tools/train/concrete.py [folder stations.py left, src/resources/train]     needs numpy and scipy

convert.py calls it at its end, after stations.py. Like those it works on their files only; on its own files again it changes
nothing. It also brings `materials` of line.json in step with train.json, so after a change to a material alone this is all to run.
`concrete.piers` of train.json says which round things are piers: their material in the reference, their size, and heights in
meters over the rail. `concrete.same` are materials that were drawn apart and are now this one.
"""
import gzip
import json
import os
import sys

import numpy as np

from stations import Body, bodies, fits
from tracks import unpack

HERE = os.path.dirname(os.path.abspath(__file__))
# sides of the roundest thing of the reference that is not round
CORNERS = 8


def pour(folder):
    with open(os.path.join(HERE, 'train.json'), encoding='utf-8') as f:
        rules = json.load(f)
    with open(os.path.join(folder, 'line.json'), encoding='utf-8') as f:
        line = json.load(f)
    rule, path = rules['concrete'], np.array(line['path'])
    old, new = [m['key'] for m in line['materials']], [m['key'] for m in rules['materials']]
    piers = 0

    for segment in line['segments']:
        file = os.path.join(folder, segment['file'])
        with open(file, 'rb') as f:
            rows = np.frombuffer(gzip.decompress(f.read()), '<i2').reshape(-1, 4)
        blob, count = [], 0
        for chunk in segment['chunks']:
            parts = {}
            for number, first, length in chunk['groups']:
                key, own = old[number], rows[first:first + length].reshape(-1, 3, 4)
                if key in rule['same']:
                    key = rule['to']
                if key in rule['piers']['from']:
                    v, d = unpack(rows, first, length, chunk, segment)
                    t, along, taken = v.reshape(-1, 3, 3), d.reshape(-1, 3), np.zeros(len(own), bool)
                    for of in bodies(t):
                        body = Body(key, t[of], along[of], 0)
                        corners = len(np.unique(np.round(body.t.reshape(-1, 3)[:, [0, 2]], 2), axis=0))
                        if corners > CORNERS and fits(body, rule['piers'], float(np.interp(body.along, path[:, 0], path[:, 3]))):
                            taken[of] = True
                            piers += 1
                    parts.setdefault(rule['to'], []).append(own[taken])
                    own = own[~taken]
                parts.setdefault(key, []).append(own)
            chunk['groups'] = []
            for key in sorted(parts, key=new.index):
                own = np.concatenate(parts[key]).reshape(-1, 4)
                if len(own):
                    blob.append(own.tobytes())
                    chunk['groups'].append([new.index(key), count, len(own)])
                    count += len(own)
            for run in chunk['tracks']:
                own = rows[run[1]:run[1] + run[2]]
                blob.append(own.tobytes())
                run[1] = count
                count += len(own)
        assert count == segment['vertices'], 'nothing may be lost'
        with open(file, 'wb') as f:
            f.write(gzip.compress(b''.join(blob), 9, mtime=0))

    line['materials'] = [{k: v for k, v in m.items() if k != 'from'} for m in rules['materials']]
    with open(os.path.join(folder, 'line.json'), 'w', encoding='utf-8') as f:
        json.dump(line, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    print('piers', piers, 'files', sum(os.path.getsize(os.path.join(folder, s['file'])) for s in line['segments']))


if __name__ == '__main__':
    pour(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '../../src/resources/train'))

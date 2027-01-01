"""Put one cut of the map into R2 and make it the live one (run by .github/workflows/map.yml).
  python3 tools/map/upload.py map.pmtiles <area> <timestamp of the OpenStreetMap data>
The file is read back and compared before the live pointer moves, so a broken upload never reaches the map."""
import hashlib, json, os, sys, time, urllib.error, urllib.request

URL = os.environ.get('MAP_URL', 'https://tiecuo-map.sunososobro.workers.dev')
AGENT = 'tiecuo-map-upload'          # Cloudflare turns away the default one of urllib
PART_BYTES, TRIES, TOKEN_S, TIMEOUT_S = 50 * 1024 * 1024, 4, 240, 300      # Workers take at most 100 MB at once; GitHub tokens live 5 minutes
_token = ['', 0.0]


def token():
    if time.time() - _token[1] > TOKEN_S:
        request = urllib.request.Request(os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=tiecuo-map', headers={'Authorization': 'Bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
        _token[:] = [json.load(urllib.request.urlopen(request, timeout=30))['value'], time.time()]
    return _token[0]


def call(method, path, body=b''):
    for n in range(TRIES):
        headers = {'Authorization': 'Bearer ' + token(), 'User-Agent': AGENT, 'Content-Type': 'application/octet-stream'}
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(f'{URL}/{path}', data=body, method=method, headers=headers), timeout=TIMEOUT_S))
        except (urllib.error.URLError, TimeoutError) as e:
            code = getattr(e, 'code', 0)
            if n == TRIES - 1 or 400 <= code < 500 and code != 429:
                sys.exit(f'FAIL {method} {path}: {e} {e.read()[:300] if code else ""}')
            time.sleep(2 ** n)


def sha256(stream):
    digest = hashlib.sha256()
    while chunk := stream.read(1 << 20):
        digest.update(chunk)
    return digest.hexdigest()


def main(path, area=None, timestamp=None):
    with open(path, 'rb') as f:
        digest = sha256(f)
    key = f't/{digest[:40]}.pmtiles'
    start = call('POST', key)
    if not start.get('there'):
        upload, parts = start['uploadId'], []
        with open(path, 'rb') as f:
            while chunk := f.read(PART_BYTES):
                parts.append(call('PUT', f'{key}?uploadId={upload}&part={len(parts) + 1}', chunk))
        call('POST', f'{key}?uploadId={upload}', json.dumps(parts).encode())
    with urllib.request.urlopen(urllib.request.Request(f'{URL}/{key}', headers={'User-Agent': AGENT}), timeout=TIMEOUT_S) as r:
        if sha256(r) != digest:
            sys.exit(f'FAIL {key} is not the same in R2')
    if area:                                    # without an area the file is only stored (tools/dem)
        call('PUT', 'v/map.json', json.dumps({'file': key, 'area': area, 'timestamp': timestamp}).encode())
    print('live:' if area else 'stored:', key, os.path.getsize(path), 'bytes')


if __name__ == '__main__':          # the way back in map.yml only takes `call` from here
    main(*sys.argv[1:])

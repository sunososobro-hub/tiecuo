/* tiecuo-map: our own map tiles in the R2 bucket tiecuo-tiles. Same idea as meshmoor-upload.
 * Anybody can read (the tiles are OpenStreetMap data, ODbL). Writing needs the short-lived token (OIDC) GitHub signs for a
 * workflow run of this repository on yangmei-street, so there is no password to keep.
 *   t/<sha256, first 40>.pmtiles   one cut of the map, never replaced or deleted here
 *   v/map.json                     which cut is live: {file, area, timestamp}. Browsers keep it for a minute at most */
const REPO = 'sunososobro-hub/tiecuo', OWNER_ID = '243713070', REF = 'refs/heads/yangmei-street';
const AUD = 'tiecuo-map', ISS = 'https://token.actions.githubusercontent.com';
const TILES = /^t\/[0-9a-f]{40}\.pmtiles$/, LIVE = 'v/map.json', SKEW_S = 60, MAX_LIVE_BYTES = 4096;
const CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range, If-Match, If-None-Match', 'Access-Control-Expose-Headers': 'ETag, Content-Range, Content-Length', 'Access-Control-Max-Age': '86400'};
const say = (o, status = 200) => Response.json(o, {status, headers: CORS});
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const part = s => JSON.parse(new TextDecoder().decode(bytes(s)));

async function allowed(req) {
	const t = (req.headers.get('authorization') || '').replace(/^Bearer /, '').split('.');
	if (t.length !== 3) return false;
	const h = part(t[0]), c = part(t[1]), now = Date.now() / 1000;
	if (h.alg !== 'RS256') return false;
	const {keys} = await (await fetch(ISS + '/.well-known/jwks', {cf: {cacheTtl: 3600}})).json();
	const jwk = keys.find(k => k.kid === h.kid);
	if (!jwk) return false;
	const key = await crypto.subtle.importKey('jwk', {kty: jwk.kty, n: jwk.n, e: jwk.e}, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
	if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(t[2]), new TextEncoder().encode(t[0] + '.' + t[1]))) return false;
	return c.iss === ISS && c.aud === AUD && c.exp > now - SKEW_S && c.nbf < now + SKEW_S && c.repository === REPO
		&& c.repository_owner_id === OWNER_ID && c.ref === REF && ['push', 'workflow_dispatch', 'schedule'].includes(c.event_name);
}

async function read(req, env, key) {
	const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
	const start = match && Number(match[1]), end = match && match[2] ? Number(match[2]) : undefined;
	if (match && end < start) return say({error: 'bad range'}, 416);
	const headers = new Headers({...CORS, 'Accept-Ranges': 'bytes'});
	const fill = o => {
		o.writeHttpMetadata(headers);
		headers.set('ETag', o.httpEtag);
	};
	if (req.method === 'HEAD') {
		const o = await env.BUCKET.head(key);
		if (!o) return say({error: 'not found'}, 404);
		fill(o);
		headers.set('Content-Length', String(o.size));
		return new Response(null, {headers});
	}
	let o;
	try {
		o = await env.BUCKET.get(key, match ? {range: end === undefined ? {offset: start} : {offset: start, length: end - start + 1}} : {});
	} catch (e) {
		return say({error: 'bad range'}, 416);
	}
	if (!o) return say({error: 'not found'}, 404);
	fill(o);
	if (!match) return new Response(o.body, {headers});
	const last = Math.min(end ?? Infinity, o.size - 1);
	if (start > last) return say({error: 'bad range'}, 416);
	headers.set('Content-Range', 'bytes ' + start + '-' + last + '/' + o.size);
	headers.set('Content-Length', String(last - start + 1));
	return new Response(o.body, {status: 206, headers});
}

async function write(req, env, key, query) {
	if (key === LIVE && req.method === 'PUT') {
		const text = await req.text();
		if (text.length > MAX_LIVE_BYTES) return say({error: 'too big'}, 400);
		const {file} = JSON.parse(text);
		if (!TILES.test(file) || !await env.BUCKET.head(file)) return say({error: 'names a file that is not there'}, 400);
		await env.BUCKET.put(key, text, {httpMetadata: {contentType: 'application/json', cacheControl: 'public, max-age=60'}});
		return say({key});
	}
	if (!TILES.test(key)) return say({error: 'bad request'}, 400);
	if (await env.BUCKET.head(key)) return say({key, there: true});
	const id = query.get('uploadId');
	if (req.method === 'POST' && !id) {
		const up = await env.BUCKET.createMultipartUpload(key, {httpMetadata: {contentType: 'application/vnd.pmtiles', cacheControl: 'public, max-age=31536000, immutable'}});
		return say({uploadId: up.uploadId});
	}
	const up = env.BUCKET.resumeMultipartUpload(key, id);
	if (req.method === 'PUT') return say(await up.uploadPart(Number(query.get('part')), req.body));
	if (req.method === 'POST') return say({key, size: (await up.complete(await req.json())).size});
	return say({error: 'bad request'}, 400);
}

export default {
	async fetch(req, env) {
		const url = new URL(req.url), key = url.pathname.slice(1);
		if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: CORS});
		if (req.method === 'GET' || req.method === 'HEAD') return key === LIVE || TILES.test(key) ? read(req, env, key) : say({error: 'not found'}, 404);
		if (!await allowed(req).catch(() => false)) return say({error: 'not allowed'}, 403);
		return write(req, env, key, url.searchParams).catch(e => say({error: String(e)}, 400));
	}
};

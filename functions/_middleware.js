// The site is private for now: only links with ?key=<ACCESS_KEY> get in, then a cookie remembers it.
// ACCESS_KEY is a secret of the Cloudflare Pages project. Without it nobody gets in. Delete this file to open the site.
const COOKIE = 'tiecuo_key';
const COOKIE_AGE = 60 * 60 * 24 * 90;

async function isSame(a, b) {
	const hash = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
	const [x, y] = await Promise.all([hash(a), hash(b)]);

	return x.reduce((difference, byte, i) => difference | (byte ^ y[i]), 0) === 0;
}

export async function onRequest({request, env, next}) {
	const url = new URL(request.url);

	// The owner opens the made-up street of this preview without a key. The map stays locked everywhere.
	if (url.hostname === 'feat-interiors.tiecuo.pages.dev' && url.pathname.startsWith('/street/')) {
		return next();
	}

	const key = env.ACCESS_KEY;
	const fromLink = url.searchParams.get('key');
	const fromCookie = (request.headers.get('Cookie') ?? '').split(/;\s*/)
		.find(part => part.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);

	if (key && fromLink && await isSame(fromLink, key)) {
		url.searchParams.delete('key');

		return new Response(null, {
			status: 302,
			headers: {
				'Location': url.pathname + url.search,
				'Set-Cookie': `${COOKIE}=${key}; Path=/; Max-Age=${COOKIE_AGE}; HttpOnly; Secure; SameSite=Lax`,
				'Cache-Control': 'no-store'
			}
		});
	}

	if (key && fromCookie && await isSame(fromCookie, key)) {
		const asset = await next();
		const response = new Response(asset.body, asset);
		response.headers.set('Cache-Control', 'private, no-cache');

		return response;
	}

	return new Response('還沒開放。', {
		status: 403,
		headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'}
	});
}

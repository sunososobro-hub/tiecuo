// Cloudflare Pages branch/commit previews and local development follow the newest library.
// Everything else (including custom production domains and unknown hosts) uses the release pointer.
export function libraryIsPinned(hostname: string): boolean {
	const host = hostname.toLowerCase().replace(/\.$/, '');
	return !host.endsWith('.tiecuo.pages.dev')
		&& !['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(host);
}

import {libraryIsPinned} from './libraryVersion';

describe('library version routing', () => {
	it.each(['tiecuo.pages.dev', 'tin.jovenven.com', 'example.org', '', 'tiecuo.pages.dev.example.org', 'not-tiecuo.pages.dev'])('pins release/unknown host %s', host => {
		expect(libraryIsPinned(host)).toBe(true);
	});

	it.each(['dev.tiecuo.pages.dev', 'pv.tiecuo.pages.dev', 'abc123.tiecuo.pages.dev', 'DEV.TIECUO.PAGES.DEV.', 'localhost', '127.0.0.1', '[::1]', '0.0.0.0'])('follows latest on preview/local host %s', host => {
		expect(libraryIsPinned(host)).toBe(false);
	});
});

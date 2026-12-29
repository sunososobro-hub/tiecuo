import {applyContact, applyCredit, getContact, getCredit, listenCredit} from "./credit";

const usual = {name: '@alonsohsu', url: 'https://www.threads.com/@alonsohsu'};

afterEach(() => applyCredit());

test('config.json changes the name and the address, also after the page is there', () => {
	const seen: string[] = [];
	const stop = listenCredit(({name}) => seen.push(name));

	applyCredit({name: '@other', url: 'https://example.com/@other'});
	expect(getCredit()).toEqual({name: '@other', url: 'https://example.com/@other'});
	stop();
	applyCredit();
	expect(seen).toEqual(['@alonsohsu', '@other']);
});

test('what is missing or unusable stays the usual one', () => {
	for (const raw of [undefined, null, {}, {name: ' ', url: 'javascript:alert(1)'}, {name: 5, url: 'http://example.com'}]) {
		applyCredit(raw);
		expect(getCredit()).toEqual(usual);
	}
});

test('no address until a usable one is set', () => {
	expect(getContact()).toBe('');
	applyContact(' a@example.com ');
	expect(getContact()).toBe('a@example.com');
	applyContact('nothing');
	expect(getContact()).toBe('');
});

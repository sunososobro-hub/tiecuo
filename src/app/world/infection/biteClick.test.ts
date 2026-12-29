import createBiteClick from "./biteClick";

const press = (more: object = {}): {button: number; pointerType: string; clientX: number; clientY: number} =>
	({button: 0, pointerType: 'mouse', clientX: 100, clientY: 100, ...more});

test('a click bites with the mouse not caught; a drag, a finger, the other button and the panels do not (#895)', () => {
	let bites = 0;
	const click = createBiteClick(() => bites++);

	click.down(press(), true);
	click.up(press({clientX: 103}));
	expect(bites).toBe(1);

	click.up(press());
	click.down(press(), true);
	click.up(press({clientX: 160}));
	click.down(press({pointerType: 'touch'}), true);
	click.up(press({pointerType: 'touch'}));
	click.down(press({button: 2}), true);
	click.up(press({button: 2}));
	click.down(press(), false);
	click.up(press());
	expect(bites).toBe(1);
});

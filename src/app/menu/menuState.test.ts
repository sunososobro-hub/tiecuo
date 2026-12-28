import Menu from './menuState';

test('back to the home page stands the game still, going on takes it up again (#560)', () => {
	Menu.close({});
	expect(Menu.paused).toBe(false);

	Menu.reopen();
	expect(Menu.open).toBe(true);
	expect(Menu.paused).toBe(true);
	expect(Menu.takeStart()).toEqual({});

	Menu.back();
	expect(Menu.paused).toBe(false);
	expect(Menu.takeStart()).toBeNull();
});

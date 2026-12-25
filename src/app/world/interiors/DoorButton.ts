/** What can be done with the door in front of one: a button for phones, E for keyboards */
export default class DoorButton {
	private readonly button = document.createElement('button');

	public constructor(onPress: () => void) {
		this.button.className = 'door-button';
		this.button.style.cssText = 'position:fixed;z-index:21;top:calc(55% + 4px);left:50%;transform:translateX(-50%);display:none;min-height:44px;padding:8px 18px;border:0;border-radius:12px;' +
			'font:600 16px/1.5 sans-serif;white-space:nowrap;cursor:pointer;touch-action:manipulation;background:#000c;color:#fff';
		this.button.addEventListener('click', () => {
			onPress();
			this.button.blur();
		});
		document.body.appendChild(this.button);

		window.addEventListener('keydown', e => {
			const isTyping = e.target instanceof HTMLInputElement;

			if (e.code === 'KeyE' && !e.repeat && !isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && this.button.style.display !== 'none') {
				onPress();
			}
		});
	}

	/** Null hides it. Asked every frame, so only a change touches the page */
	public show(label: string | null): void {
		const {style} = this.button;
		const display = label === null ? 'none' : 'block';

		if (style.display !== display) {
			style.display = display;
		}

		if (label !== null && this.button.textContent !== label) {
			this.button.textContent = label;
		}
	}
}

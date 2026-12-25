/** What can be done with the door in front of one: a button for phones, E for keyboards */
export default class DoorButton {
	private readonly button = document.createElement('button');
	private readonly isLow = window.matchMedia('(max-height: 480px)');

	public constructor(onPress: () => void) {
		this.button.className = 'door-button';
		this.button.style.cssText = 'position:fixed;z-index:20;display:none;min-height:44px;padding:8px 18px;border:0;border-radius:12px;' +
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
			// A phone held sideways has no room in the middle: it goes to the right thumb
			style.top = '55%';
			style.left = this.isLow.matches ? 'auto' : '50%';
			style.right = this.isLow.matches ? '16px' : 'auto';
			style.transform = this.isLow.matches ? 'none' : 'translateX(-50%)';
		}

		if (label !== null && this.button.textContent !== label) {
			this.button.textContent = label;
		}
	}
}

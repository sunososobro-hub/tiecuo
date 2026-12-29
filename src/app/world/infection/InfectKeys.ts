// 自己寫 infect keys：只有這個模式的招式和按鍵
/** What the dead can do, and how it is asked for with keys and with fingers (#895) */
export const Moves: [name: string, key: string, touch: string][] = [
	['咬／撞門／破窗', '左鍵', '按「咬」'],
	['吐舌頭', 'T', '人在範圍內時按「舌頭」'],
	['飛撲壓倒', 'H', '人在範圍內時按「飛撲」'],
	['爬牆', '按住 G', '靠牆按住「爬」'],
	['下牆', 'Z', '按「下來」'],
	['跳過去', 'B', '按「跳過去」'],
	['獵人眼', 'R', '按「獵人眼」'],
	['獵人耳', 'Y', '按「獵人耳」'],
	['上下車', 'E', '按「騎車」「下車」'],
	['換視角', 'V', ''],
	['大地圖', 'M', '點小地圖']
];

const Style = `
.infect-keys{position:fixed;z-index:21;left:12px;bottom:28px;display:flex;flex-direction:column;gap:1px;
box-sizing:border-box;padding:7px 10px;border-radius:10px;background:rgba(16,14,11,.62);color:#f3ead8;font:600 12px/1.55 system-ui,sans-serif;white-space:nowrap;pointer-events:none}
.infect-keys b{display:inline-block;min-width:44px;margin-right:6px;padding:0 4px;text-align:center;box-sizing:border-box;border:1px solid rgba(255,255,255,.4);border-radius:5px;font-weight:700}
.infect-keys.is-touch{left:calc(env(safe-area-inset-left, 0px) + 8px);bottom:auto;top:calc(env(safe-area-inset-top, 0px) + 196px);display:block;max-width:min(280px, 70vw);white-space:normal;
padding:0;background:none;pointer-events:auto}
.infect-keys summary{width:max-content;min-height:36px;padding:0 12px;border-radius:10px;background:rgba(16,14,11,.72);line-height:36px;list-style:none;cursor:pointer;touch-action:manipulation}
.infect-keys summary::-webkit-details-marker{display:none}
.infect-keys ul{margin:4px 0 0;padding:6px 12px;border-radius:10px;background:rgba(16,14,11,.88);list-style:none;max-height:calc(100vh - 250px);min-height:110px;overflow:auto}
.infect-keys[hidden]{display:none}
`;

/** Always there while playing: a strip for a computer, a button that opens the list for a phone */
export default class InfectKeys {
	private element: HTMLElement = null;

	public constructor(private readonly isTouch: boolean) {
	}

	private create(): HTMLElement {
		const style = document.createElement('style');
		style.textContent = Style;
		document.head.append(style);

		const element = document.createElement(this.isTouch ? 'details' : 'div');
		element.className = this.isTouch ? 'infect-keys is-touch' : 'infect-keys';
		let list: HTMLElement = element;

		if (this.isTouch) {
			const summary = document.createElement('summary');
			summary.textContent = '招式';
			list = document.createElement('ul');
			element.append(summary, list);
		}

		for (const [name, key, touch] of Moves) {
			if (this.isTouch && !touch) {
				continue;
			}

			const line = document.createElement(this.isTouch ? 'li' : 'span');

			if (this.isTouch) {
				line.textContent = `${name}：${touch}`;
			} else {
				const cap = document.createElement('b');
				cap.textContent = key;
				line.append(cap, name);
			}

			list.append(line);
		}

		document.body.append(element);

		return element;
	}

	public show(): void {
		this.element = this.element ?? this.create();
		this.element.hidden = false;
	}

	public hide(): void {
		if (this.element) {
			this.element.hidden = true;
		}
	}
}

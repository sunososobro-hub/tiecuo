import {PhotoConfig} from "~/lib/photo/settings";
import type PhotoScreen from "./PhotoScreen";
import styles from './PhotoScreen.scss';

const Privacy = '鏡頭畫面只在這台裝置上處理，不上傳、不存檔';

export interface SelfieActions {
	toggle(): void;
	mirror(): void;
	size(scale: number): void;
	bright(value: number): void;
	smooth(value: number): void;
	figure(isIn: boolean): void;
}

/** The buttons of the selfie (#1405), among those of photo mode */
export default class SelfiePanel {
	private readonly button: HTMLButtonElement;
	private readonly tools = document.createElement('div');
	private readonly sliders = document.createElement('div');
	private readonly figure: HTMLButtonElement;
	private readonly size: HTMLInputElement;
	private notice: HTMLElement = null;

	public constructor(private readonly screen: PhotoScreen, private readonly actions: SelfieActions) {
		const write = (words: string, run: () => void): HTMLButtonElement => {
			const button = screen.create(words, styles.plain, run);

			button.textContent = words;

			return button;
		};
		const {bright, size} = PhotoConfig.selfie;

		this.button = write('自拍', () => actions.toggle());
		this.tools.className = styles.tools;
		this.sliders.className = styles.sliders;
		this.sliders.hidden = true;
		this.size = this.slide('大小', size, 0.02, 1, actions.size);
		this.slide('亮度', bright, 0.05, 1, actions.bright);
		this.slide('柔膚', [0, 1], 0.05, 0, actions.smooth);

		this.figure = write('角色入鏡', () => {
			const isIn = this.figure.getAttribute('aria-pressed') !== 'true';

			this.figure.setAttribute('aria-pressed', String(isIn));
			actions.figure(isIn);
		});
		this.figure.setAttribute('aria-pressed', 'false');

		const adjust = write('調整', () => {
			this.sliders.hidden = !this.sliders.hidden;
			adjust.setAttribute('aria-expanded', String(!this.sliders.hidden));
		});
		adjust.setAttribute('aria-expanded', 'false');

		const note = document.createElement('div');
		note.className = styles.note;
		note.textContent = Privacy;

		this.tools.append(write('翻轉', () => actions.mirror()), adjust, this.figure);
		this.sliders.append(note);
		screen.addTools(this.sliders, this.tools, this.button);
		this.setState('off');
	}

	private slide(words: string, [min, max]: [number, number], step: number, value: number, run: (value: number) => void): HTMLInputElement {
		const label = document.createElement('label');
		const input = document.createElement('input');

		input.type = 'range';
		Object.assign(input, {min: String(min), max: String(max), step: String(step), value: String(value)});
		input.setAttribute('aria-label', words);
		input.addEventListener('input', () => run(Number(input.value)));
		label.append(words, input);
		this.sliders.append(label);

		return input;
	}

	public setState(state: 'off' | 'asking' | 'on'): void {
		this.button.textContent = state === 'off' ? '自拍' : '關鏡頭';
		this.button.setAttribute('aria-label', this.button.textContent);
		this.button.classList.toggle(styles.lit, state === 'on');
		this.tools.hidden = state !== 'on';

		if (state !== 'on') {
			this.sliders.hidden = true;
			this.figure.setAttribute('aria-pressed', 'false');
		}
	}

	public setSize(scale: number): void {
		this.size.value = String(scale);
	}

	/** In the seat of the train nobody is drawn */
	public setSeated(isSeated: boolean): void {
		if (this.figure.hidden !== isSeated) {
			this.figure.hidden = isSeated;
		}
	}

	/** Before the camera is on for the first time in this browser */
	public ask(onYes: () => void): void {
		this.closeNotice();

		const box = document.createElement('div');
		const card = document.createElement('div');
		const words = document.createElement('p');
		const row = document.createElement('div');
		const answer = (label: string, className: string, run: () => void): HTMLButtonElement => {
			const button = this.screen.create(label, className, () => {
				this.closeNotice();
				run();
			});

			button.textContent = label;

			return button;
		};

		box.className = styles.notice;
		box.dataset.photo = '';
		box.setAttribute('role', 'dialog');
		box.setAttribute('aria-label', '自拍');
		words.textContent = `${Privacy}。拍好的照片要不要留，由你決定。第一次會在背景多下載約 14 MB，讓照片的邊緣更乾淨；開著省流量就不下載。`;
		row.className = styles.answers;
		row.append(answer('先不要', styles.plain, () => undefined), answer('知道了，開鏡頭', styles.main, onYes));
		card.append(words, row);
		box.append(card);
		document.body.append(box);
		this.notice = box;
	}

	/** False when there was none */
	public closeNotice(): boolean {
		const was = this.notice;

		was?.remove();
		this.notice = null;

		return Boolean(was);
	}

	public destroy(): void {
		this.closeNotice();
	}
}

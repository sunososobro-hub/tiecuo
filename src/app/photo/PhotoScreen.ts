import {savePhoto} from '../../../partmoor/selfie/photo.js';
import {pressed} from "~/app/playStats";
import styles from './PhotoScreen.scss';

const icon = (path: string): string => (
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
);
const Icons = {
	close: icon('<path d="M6 6l12 12M18 6L6 18"/>')
};

export interface PhotoActions {
	close(): void;
	shoot(): void;
	/** 0, the widest, to 1 */
	zoom(share: number): void;
}

/** The buttons of photo mode (#1405) and the picture that was just taken. Everything else on the page is put away by its style sheet */
export default class PhotoScreen {
	private readonly root = document.createElement('div');
	private readonly row = document.createElement('div');
	private readonly zoom = document.createElement('input');
	private readonly said = document.createElement('div');
	private readonly shutter: HTMLButtonElement;
	private picture: {box: HTMLElement; url: string} = null;
	private quiet: ReturnType<typeof setTimeout>;

	public constructor(private readonly actions: PhotoActions) {
		this.root.className = styles.photo;
		// its style sheet leaves what is marked so on the page
		this.root.dataset.photo = '';
		this.row.className = styles.row;
		this.said.className = styles.said;
		this.said.setAttribute('role', 'status');
		this.said.hidden = true;

		const close = this.create('離開拍照', styles.close, () => actions.close());
		close.innerHTML = Icons.close;

		const label = document.createElement('label');
		label.className = styles.zoom;
		this.zoom.type = 'range';
		this.zoom.min = '0';
		this.zoom.max = '1';
		this.zoom.step = '0.01';
		this.zoom.setAttribute('aria-label', '拉近拉遠');
		this.zoom.addEventListener('input', () => actions.zoom(Number(this.zoom.value)));
		label.append('遠', this.zoom, '近');

		this.shutter = this.create('按快門', styles.shutter, () => actions.shoot());
		this.row.append(this.shutter);
		this.root.append(close, this.said, label, this.row);
		document.body.append(this.root);
	}

	/** A button without words on it is called `label` all the same */
	public create(label: string, className: string, run: () => void): HTMLButtonElement {
		const button = document.createElement('button');

		button.type = 'button';
		button.className = className;
		button.setAttribute('aria-label', label);
		button.addEventListener('click', run);

		return button;
	}

	/** More buttons: rows over the zoom, and one beside the shutter */
	public addTools(sliders: HTMLElement, tools: HTMLElement, button: HTMLElement): void {
		this.zoom.parentElement.before(sliders, tools);
		this.row.prepend(button);
	}

	public setZoom(share: number): void {
		this.zoom.value = String(share);
	}

	/** '' takes it away; what has `stay` is not taken away by itself */
	public say(words: string, stay: boolean = false, ms: number = 4000): void {
		clearTimeout(this.quiet);
		this.said.textContent = words;
		this.said.hidden = !words;

		if (words && !stay) {
			this.quiet = setTimeout(() => this.say(''), ms);
		}
	}

	/** Between the shutter and the photo */
	public setBusy(isBusy: boolean): void {
		this.shutter.classList.toggle(styles.busy, isBusy);
		this.shutter.setAttribute('aria-busy', String(isBusy));
		this.say(isBusy ? '照片處理中…' : '', isBusy);
	}

	public get hasPicture(): boolean {
		return this.picture !== null;
	}

	public show(file: File, isSelfie: boolean = false): void {
		this.closePicture();

		const box = document.createElement('div');
		const image = document.createElement('img');
		const row = document.createElement('div');
		const url = URL.createObjectURL(file);
		const write = (label: string, run: () => void, isMain: boolean = false): HTMLButtonElement => {
			const button = this.create(label, isMain ? styles.main : styles.plain, run);

			button.textContent = label;

			return button;
		};

		box.className = styles.picture;
		box.dataset.photo = '';
		row.className = styles.answers;
		image.src = url;
		image.alt = '剛拍的照片';
		row.append(
			write('分享', () => {
				pressed(isSelfie ? 'selfie-share' : 'photo-share');
				// the share sheet of the phone; without one the file is put among the downloads
				Partmoor.shareIt({files: [file]}).then(how => {
					if (how === 'failed' || how === 'copied') {
						savePhoto(file);
					}
				});
			}, true),
			write('下載', () => {
				pressed('photo-save');
				savePhoto(file);
			}),
			write('再拍一張', () => this.closePicture())
		);
		box.append(image, row);
		document.body.append(box);
		this.picture = {box, url};
		this.root.hidden = true;
	}

	/** False when there was none */
	public closePicture(): boolean {
		if (!this.picture) {
			return false;
		}

		this.picture.box.remove();
		URL.revokeObjectURL(this.picture.url);
		this.picture = null;
		this.root.hidden = false;

		return true;
	}

	public destroy(): void {
		clearTimeout(this.quiet);
		this.closePicture();
		this.root.remove();
	}
}

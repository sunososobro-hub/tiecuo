import styles from './Phone.scss';
import {getFeed, getNotices, Notice, Shown, Words} from "../../../../lib/game/story/words";

const Icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>';
/** A computer's key for it; the letters are all taken */
const Key = 'Digit1';
/** 估：how long a notice stays, seconds */
const NoticeSeconds = 9;

interface Options {
	words: Words;
	/** What has been read: keys of notices. Added to here, kept by the game */
	read: string[];
	/** 「第 0 天 09:20」 for a day of the story */
	stamp(day: number): string;
	/** Where the video can be played from; null when it cannot be had */
	getVideo(name: string): Promise<string | null>;
}

function make<T extends keyof HTMLElementTagNameMap>(tag: T, className: string = '', text: string = ''): HTMLElementTagNameMap[T] {
	const element = document.createElement(tag);
	element.className = className;
	element.textContent = text;

	return element;
}

/**
 * The player's phone (#1148). 自己寫 通知和貼文：caption 是按不到的字幕，這裡的通知要點得開、舊的要翻得到
 */
export default class Phone {
	private readonly button = make('button', styles.button);
	private readonly count = make('span', styles.count);
	private readonly notice = make('button', styles.notice);
	private readonly panel = make('section', styles.panel);
	private readonly list = make('div', styles.list);
	/** Everything it has buzzed for; null until the first look: what came before that is not told again */
	private told: Notice[] = null;
	private begun: Record<string, number> = {};
	private leadsTo: string = null;
	private timer: number = 0;

	public constructor(private readonly options: Options) {
		const close = make('button', '', '✕');
		const head = make('header', styles.head, '手機');

		this.button.innerHTML = Icon;
		this.button.setAttribute('aria-label', '手機');
		this.button.dataset.survival = 'phone';
		this.button.append(this.count);
		this.notice.dataset.survival = 'notice';
		this.panel.dataset.survival = 'panel';
		this.panel.setAttribute('aria-label', '手機');
		close.setAttribute('aria-label', '收起手機');
		head.append(close);
		this.panel.append(head, this.list);
		this.button.hidden = this.notice.hidden = this.panel.hidden = true;

		// not `click`: phones send none for a second finger while the first one holds the stick
		Partmoor.guardTouch([this.button, this.notice], {during: 'walking'});
		Phone.onPress(this.button, () => this.toggle());
		Phone.onPress(this.notice, () => this.open(this.leadsTo));
		close.addEventListener('click', () => this.close());

		// a finger on the list scrolls it and does not turn the head
		for (const type of ['pointerdown', 'mousedown', 'touchstart', 'touchmove', 'wheel']) {
			this.panel.addEventListener(type, e => e.stopPropagation(), {passive: true});
		}

		window.addEventListener('keydown', e => {
			if (this.button.hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) {
				return;
			}

			if (e.code === Key) {
				this.toggle();
			} else if (e.code === 'Escape') {
				this.close();
			}
		});
		document.body.append(this.button, this.notice, this.panel);
	}

	private static onPress(button: HTMLButtonElement, run: () => void): void {
		Partmoor.press(button, {up: ({cancelled}) => {
			if (!cancelled) {
				run();
			}
		}});
		// Enter, or a screen reader
		button.addEventListener('click', e => {
			if (e.detail === 0) {
				run();
			}
		});
	}

	/** What has begun where the player lives, whenever there may be something new */
	public update(begun: Record<string, number>): void {
		const notices = getNotices(this.options.words, begun);
		this.begun = {...begun};

		if (!this.told) {
			this.told = notices;
			this.showCount();
			return;
		}

		const known = new Set(this.told.map(({key}) => key));
		const fresh = notices.filter(({key}) => !known.has(key));
		this.told = notices;

		if (fresh.length === 0) {
			return;
		}

		if (this.panel.hidden) {
			this.tell(fresh);
		} else {
			// in front of one's eyes already
			this.draw();
			this.readAll();
		}

		this.showCount();
	}

	/** Forgets what was there: another day was asked for (?debug) */
	public restart(): void {
		this.told = null;
		this.options.read.length = 0;
		this.close();
		this.notice.hidden = true;
	}

	/** Only while somebody is there to hold it */
	public show(isShown: boolean): void {
		if (this.button.hidden === !isShown) {
			return;
		}

		this.button.hidden = !isShown;

		if (!isShown) {
			this.close();
			this.notice.hidden = true;
		}
	}

	private tell(fresh: Notice[]): void {
		const last = fresh[fresh.length - 1];
		const more = fresh.length > 1 ? `　還有 ${fresh.length - 1} 則` : '';

		this.leadsTo = last.post;
		this.notice.replaceChildren(make('b', '', last.title + more), make('span', '', last.text));
		this.notice.hidden = false;
		clearTimeout(this.timer);
		this.timer = window.setTimeout(() => this.notice.hidden = true, NoticeSeconds * 1000);
	}

	private get unread(): Notice[] {
		return this.told.filter(({key}) => !this.options.read.includes(key));
	}

	private showCount(): void {
		const {length} = this.unread;
		this.count.textContent = length ? String(length) : '';
	}

	private readAll(): void {
		this.options.read.push(...this.unread.map(({key}) => key));
		this.showCount();
	}

	private toggle(): void {
		if (this.panel.hidden) {
			this.open();
		} else {
			this.close();
		}
	}

	private open(post: string = null): void {
		this.panel.hidden = false;
		this.notice.hidden = true;
		// the mouse is needed for the list
		document.exitPointerLock?.();
		this.draw();
		this.list.scrollTop = 0;

		if (post) {
			this.list.querySelector(`[data-post='${post}']`)?.scrollIntoView({block: 'start'});
		}

		this.readAll();
	}

	private close(): void {
		this.panel.hidden = true;
		// no video goes on where nobody sees it
		this.list.replaceChildren();
	}

	private draw(): void {
		const fresh = new Set(this.unread.map(({key}) => key));
		const at = this.list.scrollTop;

		this.list.replaceChildren(...getFeed(this.options.words, this.begun).map(post => this.drawPost(post, fresh)));
		this.list.scrollTop = at;
	}

	private drawPost({id, app, who, text, day, video, comments}: Shown, fresh: Set<string>): HTMLElement {
		const post = make('article', styles.post);
		const by = make('div', styles.by);
		const mark = make('span', styles.app, this.options.words.apps[app]);
		mark.dataset.app = app;
		post.dataset.post = id;
		by.append(mark, make('b', '', who));

		if (fresh.has(id)) {
			by.append(make('span', styles.fresh, '新'));
		}

		by.append(make('time', '', this.options.stamp(day)));
		post.append(by, make('p', '', text));

		if (video) {
			post.append(this.drawVideo(video));
		}

		if (comments.length > 0) {
			const list = make('ul', styles.comments);

			list.append(...comments.map(comment => {
				const item = make('li');
				item.append(make('b', '', comment.who), comment.text);

				if (comment.event && fresh.has(`${id} ${comment.event}`)) {
					item.append(' ', make('span', styles.fresh, '新'));
				}

				return item;
			}));
			post.append(list);
		}

		return post;
	}

	private drawVideo(name: string): HTMLElement {
		const figure = make('figure', styles.video);
		const seen = this.options.words.videos[name];
		const caption = make('figcaption', '', `▶ ${seen}`);
		figure.append(caption);

		this.options.getVideo(name).then(url => {
			if (!url) {
				return;
			}

			const video = make('video');
			Object.assign(video, {src: url, muted: true, loop: true, autoplay: true, playsInline: true});
			video.setAttribute('aria-label', seen);
			caption.replaceWith(video);
		}, () => {});

		return figure;
	}
}

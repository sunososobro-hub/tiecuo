import styles from './KtvPanel.scss';
import createPlayer, {KtvPlayer} from "./youtube";
import {cleanQuery, Song, SongList, writeSeconds} from "~/lib/ktv/songs";
import * as settings from "~/resources/ktv.json";

// The song book of the KTV room over the page (#1480): look for a song, put it in the list, sing. Closed, it is quiet: YouTube's
// player may only play where it is seen whole. What the server answers is in functions/api/ktv.js

const Address = '/api/ktv';
const Idle = '點一首歌，就從這裡開始唱';
const Why: Record<string, string> = {
	off: '點歌機還沒接上，晚點再來',
	full: '今天的搜尋次數用完了，試試上面的歌手',
	busy: '正在找，幾秒後再按一次',
	down: '找不到 YouTube，等一下再試',
	slow: '按太快了，休息一下再找'
};
const Added = {now: '', next: '排進歌單了', there: '這首已經在歌單裡', full: '歌單滿了，先唱幾首'};

function create<K extends keyof HTMLElementTagNameMap>(tag: K, name: string = '', text: string = ''): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);

	element.className = name;
	element.textContent = text;
	return element;
}

function createButton(text: string, run: () => void): HTMLButtonElement {
	const button = create('button', '', text);

	button.type = 'button';
	button.addEventListener('click', run);
	return button;
}

export default class KtvPanel {
	private readonly element = create('section', styles.panel);
	private readonly screen = create('div', styles.screen, Idle);
	private readonly title = create('p');
	private readonly skipButton = createButton('切歌', () => this.skip());
	private readonly input = create('input');
	private readonly says = create('p', styles.says);
	private readonly list = create('ul', styles.list);
	private readonly finder = create('div', styles.book);
	private readonly tabs: Record<'find' | 'queue', HTMLButtonElement>;
	private readonly songs = new SongList(settings.mostInList);
	private tab: 'find' | 'queue' = 'find';
	private found: Song[] = [];
	private player: KtvPlayer | null = null;
	private isMaking: boolean = false;
	private isPaused: boolean = false;
	/** The answer to an older question says nothing any more */
	private asked: number = 0;

	public constructor(private readonly closed: () => void) {
		const page = create('div', styles.page);
		const now = create('div', styles.now);
		const book = create('div', styles.book);
		const tabs = create('div', styles.tabs);
		const ask = create('form', styles.ask);
		const ready = create('div', styles.ready);
		const terms = create('p', styles.terms);

		this.tabs = {find: createButton('找歌', () => this.show('find')), queue: createButton('', () => this.show('queue'))};
		tabs.setAttribute('role', 'tablist');
		Object.values(this.tabs).forEach(button => button.setAttribute('role', 'tab'));
		tabs.append(this.tabs.find, this.tabs.queue);
		now.append(this.title, this.skipButton, createButton('離開', () => this.close()));
		this.input.type = 'search';
		this.input.maxLength = 40;
		this.input.placeholder = '歌名或歌手';
		this.input.setAttribute('aria-label', '歌名或歌手');
		this.input.enterKeyHint = 'search';

		const button = create('button', '', '搜尋');

		button.type = 'submit';
		ask.append(this.input, button);
		ask.addEventListener('submit', e => {
			e.preventDefault();
			// the keyboard of a phone lies over what was found
			this.input.blur();
			this.find(this.input.value);
		});
		ready.append(...settings.ready.map(words => createButton(words, () => {
			this.input.value = words;
			this.find(words);
		})));
		this.says.setAttribute('role', 'status');
		this.finder.style.flex = 'none';
		this.finder.append(ask, ready);
		book.append(tabs, this.finder, this.says, this.list);
		terms.innerHTML = '影片由 YouTube 提供，要找的字會送到 YouTube。使用即適用 ' +
			'<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube 服務條款</a>、' +
			'<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google 隱私權政策</a>';
		this.element.setAttribute('aria-label', 'KTV 點歌');
		this.element.hidden = true;
		page.append(this.screen, now, book, terms);
		this.element.append(page);
		document.body.append(this.element);

		// what is typed is not walked, and nobody looks around under it
		['keydown', 'keyup', 'touchstart', 'touchmove', 'mousedown', 'mousemove', 'wheel', 'click'].forEach(name => (
			this.element.addEventListener(name, e => e.stopPropagation(), {passive: true})
		));
		window.addEventListener('keydown', e => {
			if (!this.isOpen) {
				return;
			}

			if (e.code === 'Escape') {
				this.close();
			}

			// the keys of walking, when nothing of the panel has the focus
			if (!this.element.contains(e.target as Node)) {
				e.stopPropagation();
			}
		}, true);
		this.draw();
	}

	public get isOpen(): boolean {
		return !this.element.hidden;
	}

	public open(): void {
		this.element.hidden = false;

		if (this.player && this.songs.now && this.isPaused) {
			this.player.resume();
		}

		this.isPaused = false;
	}

	public close(): void {
		if (!this.isOpen) {
			return;
		}

		this.element.hidden = true;
		this.isPaused = true;
		this.player?.pause();
		this.closed();
	}

	/** One has left the room: the player goes, the list stays */
	public leave(): void {
		this.close();
		this.player?.destroy();
		this.player = null;
		this.showIdle();
	}

	/** What was being sung begins anew when one is back */
	public comeBack(): void {
		if (this.songs.now && !this.player) {
			this.play();
		}
	}

	private showIdle(): void {
		this.screen.replaceChildren(Idle);
	}

	private show(tab: 'find' | 'queue'): void {
		this.tab = tab;
		this.say('');
		this.draw();
	}

	private say(words: string): void {
		this.says.textContent = words;
	}

	private async find(text: string): Promise<void> {
		const q = cleanQuery(text);

		if (!q) {
			this.say('打歌名或歌手再搜尋');
			return;
		}

		const turn = ++this.asked;
		let found: Song[] = [];
		let words = '';

		this.say('搜尋中…');

		try {
			const answer = await (await fetch(`${Address}?${new URLSearchParams({q})}`)).json();

			found = answer.songs ?? [];
			words = found.length ? '' : Why[answer.why ?? answer.error] ?? '官方頻道裡沒有找到，換個字試試';
		} catch {
			words = '連不上，檢查網路後再試';
		}

		if (turn === this.asked) {
			this.found = found;
			this.tab = 'find';
			this.say(words);
			this.draw();
			this.list.scrollTop = 0;
		}
	}

	private add(song: Song): void {
		const added = this.songs.add(song);

		this.say(Added[added]);

		if (added === 'now') {
			this.play();
		}

		this.draw();
	}

	private skip(): void {
		this.songs.skip();
		this.say('');
		this.play();
		this.draw();
	}

	/** What is to be sung now, or nothing */
	private async play(): Promise<void> {
		const {now} = this.songs;

		if (!now) {
			this.player?.destroy();
			this.player = null;
			this.showIdle();
			return;
		}

		if (this.player) {
			this.player.play(now.id);
			return;
		}

		// the one that is being made takes up whatever is to be sung by then
		if (this.isMaking) {
			return;
		}

		this.isMaking = true;

		try {
			const player = await createPlayer(this.screen, now.id, {
				ended: () => this.skip(),
				failed: () => {
					const {title} = this.songs.now ?? {title: ''};

					this.skip();
					this.say(`「${title}」不能在這裡播，跳過了`);
				}
			});

			this.player = player;

			if (this.isPaused) {
				player.pause();
			}

			if (this.songs.now?.id !== now.id) {
				this.play();
			}
		} catch (e) {
			console.error('No KTV', e);
			this.showIdle();
			this.songs.skip();
			this.say('YouTube 播放器打不開，等一下再點一次');
			this.draw();
		} finally {
			this.isMaking = false;
		}
	}

	private draw(): void {
		const {now, next} = this.songs;
		const isFinding = this.tab === 'find';

		this.title.textContent = now ? `正在唱：${now.title}` : '還沒點歌';
		this.skipButton.disabled = !now;
		this.tabs.queue.textContent = `歌單（${next.length}）`;
		this.tabs.find.setAttribute('aria-selected', String(isFinding));
		this.tabs.queue.setAttribute('aria-selected', String(!isFinding));
		this.finder.hidden = !isFinding;
		this.finder.style.display = isFinding ? '' : 'none';
		this.list.replaceChildren(...(isFinding ? this.found : next).map((song, i) => {
			const row = create('li');
			const words = create('div', '', song.title);

			words.append(create('small', '', `${song.channel}・${writeSeconds(song.seconds)}`));
			row.append(words, ...isFinding ? [createButton('點歌', () => this.add(song))] : [
				...i ? [createButton('插播', () => {
					this.songs.raise(song.id);
					this.draw();
				})] : [],
				createButton('刪除', () => {
					this.songs.remove(song.id);
					this.draw();
				})
			]);
			return row;
		}));

		if (!isFinding && !next.length) {
			this.list.replaceChildren(create('li', '', '後面沒有歌了'));
		}
	}
}

import {GameName} from '../../title';
import {createBoard} from '../../../../partmoor/net/board.js';
import {createOnline} from '../../../../partmoor/net/online.js';
import {BoardGame, fromScore, isNameAllowed} from "../../../lib/game/infectionScore";
import {formatSeconds} from "../../../lib/game/infection";
import {getGameStorage, isApart, isDebugMode} from "../../debug";

// 自己寫 name dialog：partmoor 的 board 只管送和收，不畫畫面

interface Line {name: string; score: number}
interface Answer {rank: number; me: Line; total: number}
export interface Board {
	start(): Promise<boolean>;
	send(score: number, options?: {keep?: boolean}): Promise<Answer | null>;
	rename(name: string): Promise<Answer | null>;
	top(): Promise<{top: Line[]; total: number} | null>;
	round(): Promise<string | null>;
	resume(id: string | null): void;
}

// one for every list of the page: a full or silent server is remembered, and the game goes on without a list
const online = createOnline();

export const createGameBoard = (game: string): Board =>
	createBoard({game, online}) as Board;
export const createZombieBoard = (): Board => createGameBoard(BoardGame);

/** Test games, games of two and driven browsers stay off the list */
export const isListed = (): boolean => !isDebugMode && !isApart() && !navigator.webdriver;

/** @param who whose count it is: the player's own (#868), nothing on the lines of the list */
export const describeScore = (score: number, who: string = '你'): string => {
	const {infected, seconds} = fromScore(score);

	return `${who}感染 ${infected.toLocaleString('en-US')} 人・${formatSeconds(seconds)}`;
};

const RunKey = 'tiecuo-infect-run';
const NameKey = 'tiecuo-board-name';
const Style = `
.infect-board{position:fixed;z-index:60;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(10,4,2,.6);
padding:max(8px,env(safe-area-inset-top,0px)) 8px max(8px,env(safe-area-inset-bottom,0px));box-sizing:border-box;font:600 16px/1.5 system-ui,sans-serif;color:#f3ead8;text-align:center}
.infect-board form{display:flex;flex-direction:column;gap:8px;width:min(360px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:14px 18px;border-radius:var(--ui-radius-window,14px);background:var(--ui-window,#1e2024);border:2px solid #f3ead8}
.infect-board p{margin:0}
.infect-board b{font-size:22px;color:#ff6a55}
.infect-board input{min-height:44px;box-sizing:border-box;width:100%;border-radius:10px;border:1px solid #f3ead8;background:#000;color:#fff;font:600 17px system-ui,sans-serif;padding:0 10px}
.infect-board div{display:flex;gap:8px;justify-content:center}
.infect-board button{flex:1;min-height:44px;border-radius:var(--ui-radius,10px);border:1px solid var(--ui-line,#fff5);background:transparent;color:#fff;font:700 15px system-ui,sans-serif;touch-action:manipulation}
.infect-board button[type=submit]{background:var(--ui-accent,#b3261e)}
.infect-board [hidden]{display:none}
`;

const read = (key: string): string => {
	try {
		return getGameStorage().getItem(key) || '';
	} catch (e) {
		return '';
	}
};

const write = (key: string, value: string): void => {
	try {
		if (value) {
			getGameStorage().setItem(key, value);
		} else {
			getGameStorage().removeItem(key);
		}
	} catch (e) {
		console.warn('Not kept', e);
	}
};

/** The round on the server goes with the kept game, so that it can be sent days later */
export default class InfectBoard {
	private board: Board = null;
	private open: Promise<void> = null;

	/** @param isKept a game taken up again: its round is the one kept with it, if any */
	public begin(isKept: boolean): void {
		if (!isListed()) {
			return;
		}

		this.board = createZombieBoard();

		if (isKept) {
			this.board.resume(read(RunKey) || null);
		} else {
			write(RunKey, '');
			this.board.start();
			this.board.round().then(id => id && write(RunKey, id));
		}
	}

	/**
	 * Sends the score, shows the rank and then asks for a name. Done when the dialog is closed
	 * @param keep the game goes on and will be sent again
	 */
	public submit(score: number, keep: boolean): Promise<void> {
		if (!this.board || this.open || fromScore(score).infected < 1) {
			return this.open ?? Promise.resolve();
		}

		const sent = this.board.send(score, {keep});

		if (!keep) {
			write(RunKey, '');
		}

		this.open = this.show(score, sent).then(() => {
			this.open = null;
		});

		return this.open;
	}

	private show(score: number, sent: Promise<Answer | null>): Promise<void> {
		return new Promise(done => {
			if (!document.getElementById('infect-board-style')) {
				const style = document.createElement('style');
				style.id = 'infect-board-style';
				style.textContent = Style;
				document.head.append(style);
			}

			const root = document.createElement('div');
			root.className = 'infect-board';
			root.setAttribute('role', 'dialog');
			root.innerHTML = '<form><p data-mine></p><p data-rank role="status">送出中…</p>' +
				'<p data-ask hidden>要留名字嗎？不留就是匿名</p><input maxlength="10" placeholder="最多 10 個字" hidden>' +
				'<div><button type="submit" data-stat="board-name" hidden>留名字</button><button type="button" data-stat="board-skip" data-skip>跳過</button></div>' +
				'<div><button type="button" data-stat="board-copy" data-copy>複製成績</button></div></form>';
			const find = <T extends HTMLElement>(what: string): T => root.querySelector<T>(what);
			const [rank, input, ok, skip, copy] = [find('[data-rank]'), find<HTMLInputElement>('input'),
				find('[type=submit]'), find('[data-skip]'), find('[data-copy]')];
			let text = `《${GameName}》當殭屍：${describeScore(score)}`;
			const close = (): void => {
				root.remove();
				done();
			};

			find('[data-mine]').textContent = describeScore(score);
			// the keys of the game hear nothing typed here
			root.addEventListener('keydown', e => e.stopPropagation());
			root.addEventListener('mousedown', e => e.stopPropagation());
			skip.addEventListener('click', close);
			copy.addEventListener('click', () => {
				navigator.clipboard?.writeText(`${text} ${location.origin}`).then(
					() => copy.textContent = '已複製', () => copy.textContent = '複製不了');
			});
			find('form').addEventListener('submit', e => {
				e.preventDefault();
				const name = input.value.trim();

				if (!name) {
					close();
				} else if (!isNameAllowed(name)) {
					rank.textContent = '這個名字不能用，換一個';
				} else {
					ok.setAttribute('disabled', '');
					this.board.rename(name).then(answer => {
						if (answer) {
							write(NameKey, name);
							close();
						} else {
							ok.removeAttribute('disabled');
							rank.textContent = '名字沒送到，再按一次或跳過';
						}
					});
				}
			});
			document.body.append(root);
			document.exitPointerLock?.();

			sent.then(answer => {
				if (!answer) {
					rank.textContent = '連不上排行榜，或這局是舊存檔：沒記上';
					skip.textContent = '關閉';

					return;
				}

				const place = `你排第 ${answer.rank} 名`;
				rank.innerHTML = '';
				const big = document.createElement('b');
				big.textContent = place;
				rank.append(big);

				if (answer.me.score !== score) {
					rank.append(`（最好成績：${describeScore(answer.me.score)}）`);
				} else {
					text += `，排第 ${answer.rank} 名`;
				}

				input.value = read(NameKey) || answer.me.name;
				input.hidden = ok.hidden = find('[data-ask]').hidden = false;
			});
		});
	}
}

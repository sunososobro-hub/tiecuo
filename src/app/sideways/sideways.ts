import '../../../partmoor/screen.js';
import Menu from "~/app/menu/menuState";
import {canFly} from "~/app/firstVersion";
import {createTurnGate, goSideways, isPhone} from "~/lib/game/sideways";
import styles from './sideways.scss';

/** Long enough for the browser to turn the picture after the tap on 開始, ms */
const TurnWait = 700;

/**
 * Phones play sideways (#574). While one is held upright in the game a page covers it and the game stands still
 * (App.ts); the home page works both ways
 */
class Sideways {
	/** The game waits for the phone to be turned */
	public isPaused: boolean = false;
	private readonly screen = Partmoor.createScreen({onChange: () => this.look()});
	private readonly gate = createTurnGate(TurnWait, isAsking => this.ask(isAsking));
	private notice: HTMLElement = null;

	public constructor() {
		Menu.listen(() => this.look());
	}

	public get isPhone(): boolean {
		return isPhone(this.screen.kind !== 'computer', window.screen);
	}

	/** During the tap that starts the game. Tablets and computers are left as they are */
	public start(): void {
		if (this.isPhone) {
			goSideways(document, window.screen as Parameters<typeof goSideways>[1]);
		}
	}

	private look(): void {
		// ?fly and ?debug are for making the game: they may be held any way
		this.gate?.update(!Menu.open && !canFly && this.isPhone && this.screen.kind === 'upright');
	}

	private ask(isAsking: boolean): void {
		this.isPaused = isAsking;

		if (isAsking) {
			this.notice ??= this.createNotice();
			// typing is over: its keyboard would lie over the words
			(document.activeElement as HTMLElement)?.blur?.();
		}

		if (this.notice) {
			this.notice.hidden = !isAsking;
		}
	}

	private createNotice(): HTMLElement {
		const notice = document.createElement('div');
		const phone = document.createElement('div');
		const title = document.createElement('strong');
		const hint = document.createElement('p');
		const button = document.createElement('button');

		notice.className = styles.notice;
		notice.dataset.turn = '';
		notice.setAttribute('role', 'alert');
		phone.className = styles.phone;
		title.textContent = '請把手機轉橫';
		hint.textContent = '遊戲先暫停，轉過來就接著玩。轉了沒反應，請關掉手機的「直向鎖定」。';
		button.textContent = '幫我轉橫';
		button.addEventListener('click', () => this.start());
		notice.append(phone, title, hint);

		// only where it can do something
		if ((window.screen.orientation as {lock?: unknown})?.lock) {
			notice.append(button);
		}

		document.body.append(notice);

		return notice;
	}
}

export default new Sideways();

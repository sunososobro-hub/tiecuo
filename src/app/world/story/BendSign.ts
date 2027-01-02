// 自己寫 彎前提示：算彎的是 partmoor `bends`，這裡只有這款遊戲的牌子長相
import type {BendView} from "~/lib/game/rideHelp";
import styles from './BendSign.scss';

const icon = (path: string): string => (
	'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
	`${path}</svg>`
);
/** Both to the right: the other way they are turned over */
const Bend = icon('<path d="M6 21v-7a6 6 0 0 1 6-6h8M15 3l5 5-5 5"/>');
const Hairpin = icon('<path d="M5 21V9a5.5 5.5 0 0 1 11 0v8M11.5 13l4.5 4.5 4.5-4.5"/>');

/** Before a bend (#1408): which way it goes and how fast to take it, red for who is faster */
export default class BendSign {
	private readonly box = document.createElement('div');
	private readonly arrow = document.createElement('span');
	private readonly number = document.createElement('b');
	private shape: string = '';

	public constructor() {
		const unit = document.createElement('small');

		unit.textContent = 'km/h';
		this.box.className = styles.sign;
		this.box.dataset.bend = '';
		this.box.hidden = true;
		this.arrow.style.display = 'flex';
		this.box.append(this.arrow, this.number, unit);
		document.body.append(this.box);
	}

	/** Asked every frame */
	public show(view: BendView | null): void {
		if (this.box.hidden !== (view === null)) {
			this.box.hidden = view === null;
		}

		if (!view) {
			return;
		}

		const shape = view.isHairpin ? Hairpin : Bend;
		const speed = String(view.speed);

		if (this.shape !== shape) {
			this.shape = shape;
			this.arrow.innerHTML = shape;
		}

		if (this.number.textContent !== speed) {
			this.number.textContent = speed;
		}

		this.box.dataset.way = view.way > 0 ? 'right' : 'left';
		this.box.toggleAttribute('data-fast', view.isFast);
	}
}

// 自己寫 方向提示：零件庫沒有指方向的畫面邊緣提示
import type {Cue} from "../../../lib/game/threat";

/** Red at the screen's edge towards the dead one cannot see (#712): ahead is the top, behind the bottom */
export default class ThreatEdge {
	private readonly box = document.createElement('div');
	private readonly spots: HTMLDivElement[] = [];

	public constructor() {
		this.box.className = 'story-threat';
		this.box.setAttribute('aria-hidden', 'true');
		this.box.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:20';
		document.body.append(this.box);
	}

	public show(cues: Cue[]): void {
		while (this.spots.length < cues.length) {
			const spot = document.createElement('div');

			spot.style.cssText = 'position:absolute;width:56vmin;height:56vmin;margin:-28vmin 0 0 -28vmin;' +
				'background:radial-gradient(closest-side, rgba(220,20,10,.95), rgba(190,0,0,.55) 45%, rgba(190,0,0,0))';
			this.box.append(spot);
			this.spots.push(spot);
		}

		this.spots.forEach((spot, i) => {
			const cue = cues[i];
			spot.style.display = cue ? '' : 'none';

			if (cue) {
				const side = Math.sin(cue.bearing);
				const down = -Math.cos(cue.bearing);
				const reach = 50 / Math.max(Math.abs(side), Math.abs(down));

				spot.style.left = `${(50 + side * reach).toFixed(1)}%`;
				spot.style.top = `${(50 + down * reach).toFixed(1)}%`;
				spot.style.opacity = cue.strength.toFixed(2);
			}
		});
	}
}

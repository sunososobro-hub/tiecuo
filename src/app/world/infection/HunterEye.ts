import getActionDock from "../story/ActionDock";
import type {Infection, InfectionWorld} from "../../../lib/game/infection";
import type {Home} from "../../../lib/game/hiding";
import {createHunterEye, eyeLabel, openEye, seenPrints, smelled, updateEye} from "../../../lib/game/hunterEye";

/** What the open eye sees and the ears hear (#864, `three/houseMarks.ts`), for the picture (`three/footprints.ts`): map units, empty while it is shut */
export interface HuntSight {
	scale: number;
	prints: {x: number; y: number; z: number; heading: number; side: number; fresh: number}[];
	scents: {x: number; y: number; z: number}[];
	/** The houses somebody was heard in, and how bright they still are, 0 to 1 */
	houses: Home[];
	shine: number;
	/** Somebody is playing the first of the dead: get ready to draw the houses */
	isListening: boolean;
}

// 自己寫 hunter eye HUD：只有這個模式用的方向圈
const Style = `
.eye-tint{position:fixed;z-index:20;inset:0;pointer-events:none;background:radial-gradient(ellipse at center, transparent 45%, rgba(120,10,0,.5) 100%)}
.eye-way{position:fixed;z-index:21;left:50%;top:50%;width:0;height:0;pointer-events:none}
.eye-way i{position:absolute;left:-9px;top:calc(-31vh - 9px);width:0;height:0;border:9px solid transparent;border-top-width:0;border-bottom:18px solid #ffb02a;filter:drop-shadow(0 0 5px #ff5a00)}
.eye-tint[hidden],.eye-way[hidden]{display:none}
`;

/** The button of the hunter's eye (#811), the arrows round the middle of the screen to whom one smells, and what is to be drawn */
export default class HunterEyeView {
	private readonly eye = createHunterEye();
	private readonly tint = document.createElement('div');
	private readonly ways: HTMLElement[] = [];
	private wants: boolean = false;

	public constructor(
		private readonly sight: HuntSight,
		private readonly getHeight: (x: number, z: number) => number | null,
		private readonly onOpen: () => void
	) {
		const style = document.createElement('style');
		style.textContent = Style;
		document.head.append(style);
		this.tint.className = 'eye-tint';
		document.body.append(this.tint);
		this.hide();
	}

	public update(
		game: Infection, me: {x: number; z: number; yaw: number}, world: InfectionWorld, seconds: number, isHunting: boolean
	): void {
		const {scale} = world;
		updateEye(this.eye, game.humans.filter(one => !one.held), scale, seconds);

		if (this.wants && isHunting && openEye(this.eye)) {
			this.onOpen();
		}

		this.wants = false;
		getActionDock().show('R', isHunting ? eyeLabel(this.eye) : null, () => {
			this.wants = true;
		});

		const near = isHunting ? smelled(this.eye, game.humans, me, scale) : [];
		const onGround = <T extends {x: number; z: number}>(all: T[]): (T & {y: number})[] => all.flatMap(one => {
			const y = this.getHeight(one.x, one.z);

			return y === null ? [] : [{...one, y}];
		});

		this.sight.scale = scale;
		this.sight.prints = isHunting ? onGround(seenPrints(this.eye, me, scale)) : [];
		this.sight.scents = onGround(near.map(({x, z}) => ({x, z})));
		this.tint.hidden = !isHunting || this.eye.left === 0;

		while (this.ways.length < near.length) {
			const way = document.createElement('div');
			way.className = 'eye-way';
			way.append(document.createElement('i'));
			document.body.append(way);
			this.ways.push(way);
		}

		this.ways.forEach((way, i) => {
			const one = near[i];
			way.hidden = !one;

			if (one) {
				way.style.transform = `rotate(${Math.atan2(one.z - me.z, one.x - me.x) - me.yaw}rad)`;
				way.style.opacity = String(1 - i * 0.08);
			}
		});
	}

	public hide(): void {
		this.sight.prints = [];
		this.sight.scents = [];
		this.tint.hidden = true;
		this.ways.forEach(way => way.hidden = true);
		getActionDock().hide('R');
	}
}

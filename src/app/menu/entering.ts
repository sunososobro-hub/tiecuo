// Between the home page and the game (#734): a cover with a progress bar until the street one stands in is built.
// The bar is partmoor's `loading`, which keeps creeping while the page is busy.

import '../../../partmoor/loading.js';
import type SystemManager from "../SystemManager";
import type System from "../System";
import ControlsSystem from "../systems/ControlsSystem";
import TileSystem from "../systems/TileSystem";
import PeopleSystem from "../systems/PeopleSystem";
import MathUtils from "../../lib/math/MathUtils";
import Menu from "./menuState";
import {GameName} from "../title";
import {getEnterShare, isStuck} from "./enterShare";

/** Ready for this long before the cover goes: what is wanted of the map is asked anew in every frame */
const SettleMs = 1200;

/** Of the new engine; the old one has neither */
interface Renderer extends System {
	isReady?: boolean;
	isBuilding?: boolean;
	shownShare?(tile: unknown): number;
}

let cover: {loading: ReturnType<typeof Partmoor.createLoading>; element: HTMLElement; steps: any; share: number; began: number; changed: number; ready: number} = null;

const hold = (e: Event): void => e.stopImmediatePropagation();

function show(now: number): void {
	const steps: any = {now: {at: 0, next: 0.08, sec: 20, msg: '準備中…'}};
	const loading = Partmoor.createLoading({
		title: GameName, steps, first: 'now',
		text: {slow: '載入比較久，請再等一下…', fail: '載入出了問題，可能是連線斷了', reload: '重新整理'}, slowMs: 45000
	});
	const element = document.body.lastElementChild as HTMLElement;

	// over the buttons of the game
	element.style.zIndex = '950';
	// nothing of the game is touched through the cover
	for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'wheel']) {
		element.addEventListener(type, e => e.stopPropagation());
	}
	window.addEventListener('keydown', hold, true);

	cover = {loading, element, steps, share: 0, began: now, changed: now, ready: 0};
}

function lift(): void {
	cover.loading.done();
	window.removeEventListener('keydown', hold, true);
	cover = null;
	Menu.isEntering = false;
}

/** How far the street around the person is, 0 to 1 each */
function look(systemManager: SystemManager, renderer: Renderer): Parameters<typeof getEnterShare>[0] {
	const controls = systemManager.getSystem(ControlsSystem);

	if (!controls || !renderer || renderer.isReady === false) {
		return {engine: false, standing: false, tiles: 0, people: false};
	}

	const people = Boolean(systemManager.getSystem(PeopleSystem)?.isLoaded);

	if (controls.walkState !== 'walking') {
		return {engine: true, standing: false, tiles: 0, people};
	}

	const {x, z} = controls.personPosition;
	const at = MathUtils.meters2tile(x, z);
	const tiles = systemManager.getSystem(TileSystem).countAround(
		Math.floor(at.x), Math.floor(at.y), tile => tile.extrudedMesh ? renderer.shownShare?.(tile) ?? 1 : 0
	);

	return {engine: true, standing: true, tiles, people};
}

/** Once in every frame */
export function updateEntering(systemManager: SystemManager, renderer: {new(): System}): void {
	if (!Menu.isEntering || Menu.open) {
		return;
	}

	const now = performance.now();

	if (!cover) {
		show(now);
	}

	const drawing = systemManager.getSystem(renderer) as Renderer;
	const state = look(systemManager, drawing);
	const share = getEnterShare(state);

	if (share > cover.share) {
		cover.share = share;
		cover.changed = now;
		cover.steps.now = {
			at: share, next: Math.min(share + 0.15, 0.99), sec: 40,
			msg: state.standing ? '蓋房子、鋪路…' : state.engine ? '走到街上…' : '準備中…'
		};
		cover.loading.step('now');
	}

	cover.ready = share >= 1 ? cover.ready || now : 0;

	if (cover.ready && now - cover.ready >= SettleMs || isStuck(now - cover.began, now - cover.changed, state.standing && !drawing?.isBuilding)) {
		lift();
	}
}

// Between the home page and the game (#734): the curtain stays until the street one stands in is built.

import {Curtain, dropCurtain} from "../ui/infection/Curtain";
import type SystemManager from "../SystemManager";
import type System from "../System";
import ControlsSystem from "../systems/ControlsSystem";
import TileSystem from "../systems/TileSystem";
import PeopleSystem from "../systems/PeopleSystem";
import MathUtils from "../../lib/math/MathUtils";
import Menu from "./menuState";
import {getCoverName} from "../title";
import {getEnterShare, isStuck} from "./enterShare";
import {getEnterLine} from "./enterTip";
import {part} from "../playStats";
import {isStoryMode} from "../storyMode";
import {LookRound, NearMeters, TilePace} from "./storyEntry";

/** Ready for this long before the cover goes: what is wanted of the map is asked anew in every frame */
const SettleMs = 1200;

/** What the engine tells; nothing until it is there */
interface Renderer extends System {
	isReady?: boolean;
	isBuilding?: boolean;
	shownShare?(tile: unknown): number;
}

let cover: {curtain: Curtain; share: number; began: number; changed: number; ready: number} = null;
/** Only on the way into the survival story (#1148) */
let round: LookRound = isStoryMode ? new LookRound() : null;
/** As of the last frame, for whoever asks how far the map is */
let seen: {systemManager: SystemManager; renderer: {new(): System}} = null;

function show(now: number): void {
	cover = {curtain: dropCurtain(getCoverName(), getEnterLine('準備中…', Menu.mode)), share: 0, began: now, changed: now, ready: 0};
}

/** How long the last way in took, from the press to the cover going (#1053) */
let waited: number = null;

export function getEnterSeconds(): number | null {
	return waited;
}

function lift(): void {
	waited = (performance.now() - cover.began) / 1000;
	cover.curtain.lift();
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
	seen = {systemManager, renderer};

	const tiles = isStoryMode ? systemManager.getSystem(TileSystem) : null;

	// not in the first frames yet
	if (tiles) {
		tiles.isBuilding = Boolean((systemManager.getSystem(renderer) as Renderer)?.isBuilding);
		tiles.mostMeters = Menu.isEntering && round && !round.isFar ? NearMeters : Infinity;
		tiles.atOnce = Menu.isEntering ? LookRound.AtOnce : 1;
		tiles.pace = Menu.isEntering ? null : tiles.pace ?? new TilePace();
	}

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

	if (state.standing) {
		part('stand');
	}

	if (state.standing && state.tiles >= 1) {
		part('street');
	}

	if (share > cover.share) {
		cover.share = share;
		cover.changed = now;
		cover.curtain.step(share, Math.min(share + 0.15, 0.99), 40, getEnterLine(state.standing ? '蓋房子、鋪路…' : state.engine ? '走到街上…' : '準備中…', Menu.mode));
	}

	cover.ready = share >= 1 ? cover.ready || now : 0;

	// the street is there: once round before anybody sees it. With each side its tiles and shaders come
	if (round && cover.ready) {
		if (round.step(now, !drawing?.isBuilding && systemManager.getSystem(TileSystem).isWhole)) {
			systemManager.getSystem(ControlsSystem).turnWalk(Math.PI / 2);
		}

		if (!round.isDone) {
			return;
		}

		round = null;
	}

	if (cover.ready && now - cover.ready >= SettleMs || isStuck(now - cover.began, now - cover.changed, state.standing && !drawing?.isBuilding)) {
		lift();
	}
}

/** Whether the street around the person is all in the picture (#908) */
export function isStreetBuilt(): boolean {
	if (!seen) {
		return true;
	}

	const {standing, tiles} = look(seen.systemManager, seen.systemManager.getSystem(seen.renderer) as Renderer);

	return standing && tiles >= 1;
}

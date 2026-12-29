// The server of the two-player game (#890): passes messages on between two browsers, and keeps within a share of the free plan.
// It knows nothing of the game. How it is put online, and what a round costs: docs/multiplayer.md
import {DurableObject} from 'cloudflare:workers';
import {enterRoom, roomClass} from '../../partmoor/server/room.js';
import {gateClass, readUsage} from '../../partmoor/server/gate.js';

const Origins = ['https://tiecuo.pages.dev', 'https://dev.tiecuo.pages.dev', 'https://tin.jovenven.com'];

export class Room extends roomClass(DurableObject, {
	max: 2, message: 512, perSecond: 12, strikes: 3, idleMs: 600000, gate: env => env.GATE
}) {}
export class Gate extends gateClass(DurableObject, {perDay: 15000, rooms: 20}) {}

export default {
	fetch(request, env) {
		const {pathname} = new URL(request.url);

		if (pathname === '/room') {
			return enterRoom(request, env.ROOM, {origins: env.ORIGIN ? [env.ORIGIN] : Origins, gate: env.GATE});
		}

		return pathname === '/usage' ? readUsage(env.GATE) : new Response('', {status: 404});
	}
};

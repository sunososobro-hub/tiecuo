import {loadMapmoor, ReleaseRef, WorkerLike} from "../../../../mapmoor/loader.js";
import {MapmoorNeeds, setMapmoor} from "~/lib/mapmoor";

/** Tried with this game; used online when the version list names none or cannot be read. The same release as the copy in mapmoor/ */
export const MapmoorPin: ReleaseRef = {commit: 'b8b6d352e2754bbd6b2509a12f8b25a85e939cd2', build: '873e1d2edd685e28'};

/** The text of the bundled copy, see webpack.config.js */
const local: string = require('../../../../mapmoor/mapmoor.js');

/**
 * The online release, or the bundled copy when that does not come; the same one here and in all workers.
 * `?mapmoor=local` stays with the copy
 */
export default async function loadMapCode(workers: WorkerLike[]): Promise<void> {
	const {api, source, commit, build, onlineError, times} = await loadMapmoor({
		channel: 'tiecuo',
		needs: MapmoorNeeds,
		local,
		pin: MapmoorPin,
		workers,
		localOnly: new URLSearchParams(location.search).get('mapmoor') === 'local',
		// No tile is made meanwhile. Without the list the pin is as good, and without that the copy
		versionsTimeoutMs: 3000,
		timeoutMs: 8000
	});

	setMapmoor(api);
	(globalThis as {mapmoorSource?: string}).mapmoorSource = commit ?? source;
	console.info('Mapmoor source:', commit ?? source, build, `${Math.round(times.totalMs)} ms`, onlineError ?? '');
}

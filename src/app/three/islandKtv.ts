import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem from "~/app/systems/HandsSystem";
import UISystem from "~/app/systems/UISystem";
import offerInteraction from "~/app/world/story/Interact";
import type KtvPanel from "~/app/world/ktv/KtvPanel";
import {engaged} from "~/app/three/rite";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import {getHour, isOut} from "~/lib/scenery/folk";
import {isIslandShown, toIsland, toMap} from "~/lib/scenery/island";
import {isInside} from "~/lib/scenery/train";
import * as settings from "~/resources/ktv.json";

// The big KTV room of the island has a song book (#1480, docs/ktv.md): a try-out, only with `?ktv=1` in the address

const Me = 'ktv';

export const wantsKtv = (search: string): boolean => new URLSearchParams(search).get('ktv') === '1';

export default function createIslandKtv({systemManager}: ThreeContext): ThreePart {
	if (!isIslandShown() || !wantsKtv(location.search)) {
		return {};
	}

	const {corners, hours, screen} = settings.room;
	const at = toMap(screen[0], screen[1]);
	const controls = (): ControlsSystem => systemManager.getSystem(ControlsSystem);
	let panel: KtvPanel | null = null;
	let isLoading = false;
	let wasInside = false;

	const closed = (): void => {
		engaged.by = null;
		controls().setHeld(false);
		systemManager.getSystem(HandsSystem).isAway = false;
	};

	const open = async (): Promise<void> => {
		if (isLoading) {
			return;
		}

		isLoading = true;

		try {
			panel ??= new (await import("~/app/world/ktv/KtvPanel")).default(closed);
		} catch (e) {
			console.error('No song book', e);
			return;
		} finally {
			isLoading = false;
		}

		if (document.pointerLockElement) {
			document.exitPointerLock();
		}

		engaged.by = Me;
		controls().setHeld(true);
		systemManager.getSystem(HandsSystem).isAway = true;
		panel.open();
		panel.comeBack();
	};

	const update = (): void => {
		const system = controls();
		const person = system.personPosition;
		const {x, z} = toIsland(person.x, person.z);
		const isOpen = isOut({hours}, getHour(systemManager.getSystem(UISystem).mapTime));
		const inside = isOpen && isInside(x, z, corners);

		if (wasInside && !inside) {
			panel?.leave();
		}

		wasInside = inside;
		offerInteraction(Me, inside && system.feetHeight !== null && !engaged.by ? {...at, label: '點歌', run: open} : null, {
			x: person.x, z: person.z, yaw: system.walkYaw
		});
	};

	return {update};
}

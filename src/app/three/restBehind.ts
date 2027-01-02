// Another tab is in front of the game (#1249): its pictures leave the graphics card after a while and are sent again in the first frame
// back. In every mode, a match against somebody else too: nothing is loaded again and no line is cut. The part is partmoor's `behind`;
// here is which pictures of this game are drawn anew.

import {createBehind} from '../../../partmoor/behind/behind.js';

interface Resting {
	/** Null while it is not ready, or once the card is gone */
	getRenderer: () => any;
	/** What the town is drawn into on its way to the screen, null when it goes straight there */
	getTarget: () => any;
	/** Of the cascades, [] without shadows */
	getShadows: () => any[];
	/** All the shadow maps have to be drawn in the next frame: not each in its turn */
	redrawShadows: () => void;
}

export default function restBehind({getRenderer, getTarget, getShadows, redrawShadows}: Resting): void {
	createBehind({
		renderer: getRenderer,
		targets: () => [getTarget(), ...getShadows().map(({map}) => map)],
		onBack: redrawShadows
	});
}

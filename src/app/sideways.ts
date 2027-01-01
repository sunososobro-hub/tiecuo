// Phones play sideways (#574, #607), by partmoor's `sideways` (sunososobro-hub/partmoor#76). The copy that ships with the
// game, at a fixed version, and not part of the online release: it has to be in before anything asks how big the screen is.
import {createSideways} from '../../partmoor/sideways/sideways.js';

const sideways = createSideways({sideKey: 'tiecuo-side', tapToEnter: true, hold: 'landscape'});

// The part says "turn your phone" as it goes in, which here is while the game still loads: kept back for sayTurn
const hint = document.querySelector('[data-pm-turn-hint]');
hint?.remove();

if (sideways.phone) {
	// for the styles (Menu.scss): data-turned=no is a phone's page that is not turned
	const mark = (): void => {
		document.documentElement.dataset.turned = sideways.turned ?? 'no';
	};

	mark();
	sideways.onTurn(mark);

	// an iPhone has scrolled the page to what was typed into: back, also where the picture is not turned
	document.addEventListener('focusout', () => setTimeout(() => {
		const typing = document.activeElement?.matches('input, textarea, [contenteditable]');

		if (!typing && !sideways.turned) {
			window.scrollTo(0, 0);
		}
	}));
}

/** Said when the game is there. A page that is seen upright takes it away again (`hold`) */
export function sayTurn(): void {
	if (hint && sideways.turned) {
		document.body.append(hint);
		setTimeout(() => hint.remove(), 1900);
	}
}

export default sideways;

import getActionDock from "./ActionDock";
import {Interaction, pickInteraction} from "../../../lib/game/interact";

// The one prompt for what E does (#587). Whoever has something to offer says so every frame under its own name,
// and null when it has nothing: a new kind of thing only needs a new name.

const offers = new Map<string, Interaction>();
let shown: Interaction = null;
let prompt: HTMLElement = null;

const InTheMiddle = {left: '50%', bottom: '24%', transform: 'translateX(-50%)'};
const InTheCorner = {left: '16px', bottom: '24px', transform: 'none'};

function write(text: string, isAside: boolean = false): void {
	if (!prompt) {
		if (!text) {
			return;
		}

		prompt = document.createElement('div');
		prompt.className = 'interact-prompt';
		// a phone has the button itself; it has no keys to name
		prompt.style.cssText = 'position:fixed;z-index:20;pointer-events:none;' +
			'white-space:nowrap;padding:5px 14px;border-radius:10px;background:rgba(20,17,13,.72);color:#fff;font:600 17px sans-serif;';
		document.body.appendChild(prompt);
	}

	if (prompt.textContent !== text) {
		Object.assign(prompt.style, isAside ? InTheCorner : InTheMiddle);
		prompt.textContent = text;
		prompt.style.display = text ? 'block' : 'none';
	}
}

export default function offerInteraction(source: string, offer: Interaction | null, me: {x: number; z: number; yaw: number}): void {
	if (offer) {
		offers.set(source, offer);
	} else {
		offers.delete(source);
	}

	shown = pickInteraction(offers.values(), me);
	getActionDock().show('E', shown?.label ?? null, () => shown?.run());
	write(shown && !window.matchMedia('(pointer: coarse)').matches ? `E ${shown.label}` : '', shown?.isAside);
}

import {getLine, GardenStatus, put} from "~/app/three/gardenStatus";

// The colour of water over the whole game, from going under until the garden is there (#1118): nobody who gets the garden sees
// the reef of reef/reef.ts first. While one has to wait it says how far it is, and has a way back

/** Milliseconds between two looks at how far it is */
const Look = 200;
/** Milliseconds it takes to go away over the game */
const Fade = 400;

export interface Cover {
	/** From now on it says how far it is. `back`: the way to the surface */
	wait(status: Readonly<GardenStatus>, back: () => void): void;
	/** Nothing but the colour, before the garden comes up over it */
	clear(): void;
	/** Away at once, behind the garden or before it, or slowly over the game */
	remove(isSlow?: boolean): void;
}

export const BackStyle = 'position:fixed;top:calc(10px + env(safe-area-inset-top));left:calc(12px + env(safe-area-inset-left));z-index:99991;' +
	'min-height:44px;padding:0 18px;border:0;border-radius:22px;background:#03131cb3;color:#e8fbff;font:600 16px/1 system-ui,sans-serif;cursor:pointer';
export const BackText = '← 回到島上';

export default function createCover(isPhone: boolean): Cover {
	// from the garden's own water at the place where one comes in, up and down
	const water = put('div', 'position:fixed;inset:0;z-index:99980;touch-action:none;user-select:none;-webkit-user-select:none;' +
		`background:linear-gradient(#3b9fb4,#1c6f8c 45%,#0a3a52);transition:opacity ${Fade}ms`);
	let shown: HTMLElement[] = [];
	let timer: ReturnType<typeof setInterval> = null;
	let onKey: (e: KeyboardEvent) => void = null;

	water.dataset.garden = 'cover';

	const clear = (): void => {
		clearInterval(timer);
		shown.forEach(element => element.remove());
		shown = [];

		if (onKey) {
			window.removeEventListener('keydown', onKey, true);
			onKey = null;
		}
	};

	return {
		wait(status, back): void {
			const line = put('div', 'position:fixed;left:50%;top:46%;transform:translate(-50%,-50%);width:max-content;max-width:80%;box-sizing:border-box;z-index:99981;' +
				'pointer-events:none;color:#fff;font:600 18px/1.7 system-ui,sans-serif;text-align:center;text-shadow:0 1px 6px #03202e');
			const rail = put('div', 'position:fixed;left:50%;top:58%;transform:translateX(-50%);width:min(260px,60%);height:6px;border-radius:3px;z-index:99981;' +
				'pointer-events:none;background:#03202e80 linear-gradient(#e8fbff,#e8fbff) no-repeat 0 0/0% 100%');
			const button = put('button', BackStyle, isPhone ? BackText : `${BackText}（E）`);

			shown = [line, rail, button];
			button.dataset.garden = 'back';
			button.onclick = back;

			const tell = (): void => {
				line.textContent = getLine(status) ?? line.textContent;
				rail.style.backgroundSize = `${Math.round(status.share * 100)}% 100%`;
			};

			tell();
			timer = setInterval(tell, Look);
			// E is the way up in the water, and Esc would open the menu of the game under the cover
			onKey = (e: KeyboardEvent): void => {
				if (e.code === 'KeyE' || e.code === 'Escape') {
					e.preventDefault();
					e.stopImmediatePropagation();
					back();
				}
			};
			window.addEventListener('keydown', onKey, true);
		},

		clear,

		remove(isSlow = false): void {
			clear();

			if (isSlow) {
				water.style.pointerEvents = 'none';
				water.style.opacity = '0';
				setTimeout(() => water.remove(), Fade + 50);
			} else {
				water.remove();
			}
		}
	};
}

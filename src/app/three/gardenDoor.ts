import {SnorkelConfig} from "~/lib/scenery/snorkel";

// The way into the garden and out again (#1118): a blue cover hides the loading, the garden is a page of its own in an
// iframe (abyssal-garden/), and the game stands still and is silent meanwhile

interface Game {
	pause(isPaused: boolean): void;
	/** The swimmer is back at the surface, looking ahead */
	comeUp(): void;
}

type Garden = Window & {closeGarden?: () => void};

/** Milliseconds */
const Fade = 450;
const HintTime = 12000;
const wait = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));

function put(tag: string, style: string, text: string = ''): HTMLElement {
	const element = document.createElement(tag);

	element.style.cssText = style;
	element.textContent = text;
	document.body.append(element);

	return element;
}

/** Resolves when one is back: false when the garden did not work */
export default async function openGarden(game: Game): Promise<boolean> {
	const {enter, seconds} = SnorkelConfig.garden;
	const cover = put('div', 'position:fixed;inset:0;z-index:99991;display:grid;place-items:center;opacity:0;' +
		`transition:opacity ${Fade}ms;background:radial-gradient(#0b5a78,#03202e 75%);color:#e8fbff;font:600 18px/1.6 system-ui,sans-serif`, '下潛中…');
	const fade = (isShown: boolean): Promise<void> => {
		cover.style.opacity = isShown ? '1' : '0';
		return wait(Fade + 50);
	};
	let frame: HTMLIFrameElement = null;
	let hint: HTMLElement = null;
	// kept until asked for: it may come in the middle of a fade
	const told: string[] = [];
	let wake: () => void = null;
	const tell = (what: string): void => {
		told.push(what);
		wake?.();
	};
	const news = async (): Promise<string> => {
		if (!told.length) {
			await new Promise<void>(done => wake = done);
		}

		return told.shift();
	};
	const onMessage = (e: MessageEvent): void => {
		if (frame && e.source === frame.contentWindow && e.origin === location.origin && typeof e.data?.garden === 'string') {
			clearTimeout(late);
			tell(e.data.garden);
		}
	};
	let late = 0;
	const expect = (): void => {
		clearTimeout(late);
		late = window.setTimeout(() => tell('late'), seconds * 1000);
	};
	let isIn = false;
	let isFine = false;

	window.addEventListener('message', onMessage);

	try {
		// asked for the style, or there is nothing to fade from
		cover.getBoundingClientRect();
		await fade(true);
		game.pause(true);
		document.exitPointerLock?.();

		frame = put('iframe', 'position:fixed;inset:0;z-index:99990;width:100%;height:100%;border:0;background:#03202e') as HTMLIFrameElement;
		frame.allow = 'autoplay; fullscreen';
		frame.onload = (): void => {
			// again for every other level of detail: he loads the page anew
			expect();

			// a page that is not there may still answer, with another one
			if (!frame.contentDocument?.getElementById('c')) {
				tell('failed');
			}
		};
		frame.src = `garden/index.html?from=${enter.join(',')}`;

		expect();
		isIn = await news() === 'ready';

		if (isIn) {
			frame.contentWindow.focus();
			hint = put('div', 'position:fixed;left:50%;bottom:7%;transform:translateX(-50%);z-index:99991;pointer-events:none;padding:8px 16px;border-radius:8px;' +
				'background:#03131cb3;color:#e8fbff;font:600 15px/1.6 system-ui,sans-serif;text-align:center',
			'點一下畫面用滑鼠看 · WASD 游 · Q 下潛 · E 上浮 · Shift 加速 · 浮到水面就回島上');
			setTimeout(() => hint.remove(), HintTime);
			cover.textContent = '';
			cover.style.pointerEvents = 'none';
			await fade(false);

			let last = 'ready';

			// ready again after another level of detail
			while (last === 'ready') {
				last = await news();
			}

			isFine = last === 'surface';
			await fade(true);
		}
	} finally {
		window.removeEventListener('message', onMessage);
		clearTimeout(late);
		hint?.remove();

		try {
			(frame?.contentWindow as Garden)?.closeGarden?.();
		} finally {
			frame?.remove();
			window.focus();

			if (isIn) {
				game.comeUp();
			}

			game.pause(false);
			// the first pictures after standing still are drawn behind the cover
			wait(250).then(() => fade(false)).then(() => cover.remove());
		}
	}

	return isFine;
}

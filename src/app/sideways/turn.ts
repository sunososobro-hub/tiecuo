import {
	createSideFinder, getMatrix, isAboutShape, isTurnedNow, isTurnNeeded, Point, Side, swapMedia, toPicture, toPictureMove, Turn
} from "~/lib/game/turn";
import {isPhone} from "~/lib/game/sideways";

// A phone always shows the game sideways (#607), even where the page stays upright: portrait lock, a browser inside
// another app. <body> is laid on its side, and everything of the game is in it. This is the only place that knows:
// - the size of the window and where a finger is are given out as the turned picture has them, to everybody who asks
//   (innerWidth, clientX, getBoundingClientRect ...), so nothing else in the game has to think of it, partmoor neither
// - conditions of styles are swapped here; vw, vh and the notch are variables (index.html), put there by tools/turn-loader.js
// Tablets and computers: nothing here runs.
// 自己寫 turn：partmoor 的 screen 只告訴方向，沒有把畫面轉過來的

const SideKey = 'tiecuo-side';
/** Some phones tell the old size right after a turn: looked at again after these, ms */
const Settle = [120, 400, 1000];
/** Left free between the keyboard and what is typed into, pixels */
const KeyboardGap = 12;

/** How wide the knob of a slider is: its middle never reaches the ends */
const SliderThumb = 16;

type Listener = () => void;

const root = document.documentElement;
const listeners = new Set<Listener>();
const swapped = new WeakMap<CSSRule, [upright: string, turned: string]>();
const findSide = createSideFinder();

let turn: Turn = null;
let page: {width: number; height: number; isTurned: boolean} = null;
let isSideChosen = false;
let side: Side = 'left';
let isKeptUpright = false;

/** The getter the browser has, to be asked behind the one put over it */
const getterOf = <T>(target: object, name: string): (self: T) => number => {
	const getter = Object.getOwnPropertyDescriptor(target, name)?.get;

	return getter ? (self: T): number => getter.call(self) : null;
};

const override = (target: object, name: string, get: (this: object) => unknown): void => {
	Object.defineProperty(target, name, {configurable: true, enumerable: true, get});
};

const pageWidth = getterOf<Window>(window, 'innerWidth') ?? ((): number => root.clientWidth);
const pageHeight = getterOf<Window>(window, 'innerHeight') ?? ((): number => root.clientHeight);
const pageRect = Element.prototype.getBoundingClientRect;

const isTyping = (): boolean => {
	const element = document.activeElement as HTMLElement;

	return !!element && (element.isContentEditable || element.tagName === 'TEXTAREA' ||
		element.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes((element as HTMLInputElement).type));
};

function turnStyles(rules: CSSRuleList): void {
	for (const rule of Array.from(rules)) {
		const {media, cssRules} = rule as CSSMediaRule;

		if (media && (swapped.has(rule) || isAboutShape(media.mediaText))) {
			if (!swapped.has(rule)) {
				swapped.set(rule, [media.mediaText, swapMedia(media.mediaText)]);
			}

			const text = swapped.get(rule)[turn ? 1 : 0];

			if (media.mediaText !== text) {
				media.mediaText = text;
			}
		}

		if (cssRules) {
			turnStyles(cssRules);
		}
	}
}

function turnAllStyles(): void {
	for (const sheet of Array.from(document.styleSheets)) {
		try {
			turnStyles(sheet.cssRules);
		} catch (e) {
			// from another site (the font): it may not be read, and has nothing of ours
		}
	}
}

function lay(): void {
	const {style} = document.body;
	const vars = turn ? {
		'--vw': `${turn.height / 100}px`,
		'--vh': `${turn.width / 100}px`,
		'--dvh': `${turn.width / 100}px`,
		'--safe-left': `env(safe-area-inset-${turn.side === 'left' ? 'top' : 'bottom'}, 0px)`,
		'--safe-right': `env(safe-area-inset-${turn.side === 'left' ? 'bottom' : 'top'}, 0px)`,
		'--safe-top': `env(safe-area-inset-${turn.side === 'left' ? 'right' : 'left'}, 0px)`,
		'--safe-bottom': `env(safe-area-inset-${turn.side === 'left' ? 'left' : 'right'}, 0px)`,
		// browsers differ in whose up and down is meant
		'--pan-y': 'pan-x pan-y'
	} : null;

	for (const name of ['--vw', '--vh', '--dvh', '--safe-left', '--safe-right', '--safe-top', '--safe-bottom', '--pan-y'] as const) {
		root.style.setProperty(name, vars?.[name] ?? null);
	}

	style.width = turn ? `${turn.height}px` : '';
	style.height = turn ? `${turn.width}px` : '';
	style.right = style.bottom = turn ? 'auto' : '';
	style.transformOrigin = turn ? '0 0' : '';
	style.transform = turn ? getMatrix(turn) : '';
	root.dataset.turned = turn ? turn.side : 'no';
}

/** The keyboard belongs to the page, so it comes from the side of the picture: what is typed into is pushed clear of it */
function clearKeyboard(): void {
	if (!turn) {
		return;
	}

	const view = window.visualViewport;
	let shift = 0;

	if (view && isTyping()) {
		const box = pageRect.call(document.activeElement);
		// where it would be without the push
		shift = Math.max(0, Math.round(box.bottom + turn.shift + KeyboardGap - view.offsetTop - view.height));
	}

	if (shift !== turn.shift) {
		turn = {...turn, shift};
		lay();
	}
}

/** @param isTold whether everybody else hears of the new size from the browser too */
function look(isTold: boolean, isForced: boolean = false): void {
	const now = {width: pageWidth(window), height: pageHeight(window)};
	const isTurned = isTurnNeeded(now, page, isTyping());

	// while typing the page only loses what the keyboard takes: the game is not drawn anew for that
	const isHeld = page && isTurned === page.isTurned && isTyping();

	if (!isForced && page && now.width === page.width && (isHeld || now.height === page.height) && (turn?.side ?? side) === side) {
		clearKeyboard();
		return;
	}

	page = {...now, isTurned};
	turn = isTurnedNow(isTurned, isKeptUpright) ? {...now, side, shift: 0} : null;
	turnAllStyles();
	lay();
	clearKeyboard();

	for (const listener of listeners) {
		listener();
	}

	if (!isTold) {
		window.dispatchEvent(new Event('resize'));
	}
}

function setSide(value: Side): void {
	if (value !== side) {
		side = value;
		look(false);
	}
}

/** Points and sizes as the picture has them */
function giveOut(): void {
	override(window, 'innerWidth', () => turn ? turn.height : pageWidth(window));
	override(window, 'innerHeight', () => turn ? turn.width : pageHeight(window));

	const points = (target: object, x: string, y: string, convert: (turn: Turn, x: number, y: number) => Point): void => {
		const getX = getterOf<object>(target, x);
		const getY = getterOf<object>(target, y);

		if (getX && getY) {
			override(target, x, function() {
				return turn ? convert(turn, getX(this), getY(this))[0] : getX(this);
			});
			override(target, y, function() {
				return turn ? convert(turn, getX(this), getY(this))[1] : getY(this);
			});
		}
	};

	for (const type of [window.MouseEvent, window.PointerEvent, window.Touch]) {
		if (type) {
			points(type.prototype, 'clientX', 'clientY', toPicture);
			// nothing scrolls: the same
			points(type.prototype, 'pageX', 'pageY', toPicture);
			points(type.prototype, 'x', 'y', toPicture);
			points(type.prototype, 'movementX', 'movementY', toPictureMove);
		}
	}

	Element.prototype.getBoundingClientRect = function(): DOMRect {
		const box = pageRect.call(this);

		if (!turn) {
			return box;
		}

		const [x0, y0] = toPicture(turn, box.left, box.top);
		const [x1, y1] = toPicture(turn, box.right, box.bottom);

		return new DOMRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
	};

	const matchPage = window.matchMedia.bind(window);
	window.matchMedia = (condition: string): MediaQueryList => (
		isAboutShape(condition) ? matchPicture(matchPage(condition), matchPage(swapMedia(condition))) : matchPage(condition)
	);
}

/** One answer out of two: the page's own, and the one for when it is turned */
function matchPicture(upright: MediaQueryList, turned: MediaQueryList): MediaQueryList {
	const events = new EventTarget();
	const read = (): boolean => (turn ? turned : upright).matches;
	let last = read();
	const tell = (): void => {
		if (read() !== last) {
			last = !last;
			events.dispatchEvent(Object.assign(new Event('change'), {matches: last, media: upright.media}));
		}
	};

	upright.addEventListener?.('change', tell);
	turned.addEventListener?.('change', tell);
	listeners.add(tell);

	override(events, 'matches', read);

	return Object.assign(events, {
		media: upright.media,
		addListener: (listener: EventListener) => events.addEventListener('change', listener),
		removeListener: (listener: EventListener) => events.removeEventListener('change', listener)
	}) as unknown as MediaQueryList;
}

/** Laid on the other side the picture would stand on its head. Only where the phone tells without being asked */
function followHand(): void {
	const motion = window.DeviceMotionEvent as unknown as {requestPermission?: unknown};

	if (!motion || motion.requestPermission) {
		return;
	}

	window.addEventListener('devicemotion', ({accelerationIncludingGravity: pull}) => {
		if (turn && !isSideChosen && pull && pull.x !== null) {
			setSide(findSide(pull.x, pull.y) ?? side);
		}
	});
}

/** Along a slider is up or down the page, which browsers take for scrolling: here the finger moves it instead */
function moveSliders(): void {
	const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
	let slide: {slider: HTMLInputElement; id: number; x: number; y: number; isSliding: boolean} = null;

	document.addEventListener('touchstart', ({changedTouches, target}) => {
		const touch = changedTouches[0];

		if (turn && !slide && (target as HTMLInputElement).type === 'range') {
			slide = {slider: target as HTMLInputElement, id: touch.identifier, x: touch.clientX, y: touch.clientY, isSliding: false};
		}
	}, {capture: true, passive: true});

	document.addEventListener('touchmove', e => {
		const touch = slide && Array.from(e.changedTouches).find(({identifier}) => identifier === slide.id);

		if (!touch) {
			return;
		}

		const {slider, x, y} = slide;

		// across it the panel scrolls, as ever
		slide.isSliding ||= Math.abs(touch.clientX - x) >= Math.abs(touch.clientY - y);

		if (!slide.isSliding) {
			slide = null;
			return;
		}

		if (e.cancelable) {
			e.preventDefault();
		}

		const {left, width} = slider.getBoundingClientRect();
		const share = Math.min(1, Math.max(0, (touch.clientX - left - SliderThumb / 2) / (width - SliderThumb)));
		const [min, max] = [Number(slider.min || 0), Number(slider.max || 100)];
		const before = slider.value;

		setValue.call(slider, String(min + share * (max - min)));

		if (slider.value !== before) {
			slider.dispatchEvent(new Event('input', {bubbles: true}));
		}
	}, {capture: true, passive: false});

	for (const name of ['touchend', 'touchcancel'] as const) {
		document.addEventListener(name, ({changedTouches}) => {
			if (slide && Array.from(changedTouches).some(({identifier}) => identifier === slide.id)) {
				if (slide.isSliding) {
					slide.slider.dispatchEvent(new Event('change', {bubbles: true}));
				}

				slide = null;
			}
		}, true);
	}
}

/** The finger's way before it counts as a scroll, and what is left of a flick's speed after a sixtieth of a second */
const ScrollSlop = 6;
const Glide = 0.95;

/** The nearest around what is touched that has more than it shows */
const scrollerOf = (target: EventTarget): HTMLElement => {
	for (let element = target as HTMLElement; element && element !== document.body; element = element.parentElement) {
		if (element.scrollHeight > element.clientHeight && /auto|scroll/.test(getComputedStyle(element).overflowY)) {
			return element;
		}
	}

	return null;
};

/**
 * Browsers differ in which way a finger scrolls what has been turned, and some do not scroll it at all (#688):
 * while the picture is turned the finger moves the list here, the same in every browser
 */
function moveScrollers(): void {
	let drag: {box: HTMLElement; id: number; x: number; y: number; last: number; at: number; speed: number; isOn: boolean} = null;
	let glide = 0;

	document.addEventListener('touchstart', ({changedTouches, target, timeStamp}) => {
		cancelAnimationFrame(glide);

		const touch = changedTouches[0];
		const box = turn && !drag ? scrollerOf(target) : null;

		if (box) {
			const {identifier: id, clientX: x, clientY: y} = touch;
			drag = {box, id, x, y, last: y, at: timeStamp, speed: 0, isOn: false};
		}
	}, {capture: true, passive: true});

	document.addEventListener('touchmove', e => {
		const touch = drag && Array.from(e.changedTouches).find(({identifier}) => identifier === drag.id);

		if (!touch) {
			return;
		}

		const {clientX, clientY} = touch;

		if (!drag.isOn) {
			const across = Math.abs(clientX - drag.x);
			const along = Math.abs(clientY - drag.y);

			// across a slider it is the slider's
			if ((e.target as HTMLInputElement).type === 'range' && across >= along && across > 0) {
				drag = null;
				return;
			}

			drag.isOn = along >= ScrollSlop;
		}

		// from the first move on, or the browser starts to scroll its own way
		if (e.cancelable) {
			e.preventDefault();
		}

		if (drag.isOn) {
			const way = drag.last - clientY;
			drag.box.scrollTop += way;
			drag.speed = way / Math.max(1, e.timeStamp - drag.at);
			drag.last = clientY;
			drag.at = e.timeStamp;
		}
	}, {capture: true, passive: false});

	const end = ({changedTouches, timeStamp}: TouchEvent): void => {
		if (!drag || !Array.from(changedTouches).some(({identifier}) => identifier === drag.id)) {
			return;
		}

		const {box, isOn, at} = drag;
		// pixels in a sixtieth of a second; a finger that rested first flicks nothing
		let speed = isOn && timeStamp - at < 80 ? drag.speed * 16 : 0;
		let top = box.scrollTop;

		drag = null;

		const step = (): void => {
			top += speed;
			box.scrollTop = top;
			speed *= Glide;

			if (Math.abs(speed) > 0.5 && Math.abs(box.scrollTop - top) < 1) {
				glide = requestAnimationFrame(step);
			}
		};

		if (speed) {
			glide = requestAnimationFrame(step);
		}
	};

	document.addEventListener('touchend', end, true);
	document.addEventListener('touchcancel', end, true);
}

function start(): void {
	try {
		const kept = localStorage.getItem(SideKey);
		isSideChosen = kept === 'left' || kept === 'right';
		side = kept === 'right' ? 'right' : 'left';
	} catch (e) {
		// not allowed: the usual side
	}

	giveOut();
	look(true);

	let timers: ReturnType<typeof setTimeout>[] = [];
	const again = (isTold: boolean): void => {
		look(isTold);
		timers.forEach(clearTimeout);
		timers = Settle.map(time => setTimeout(() => look(false), time));
	};

	// this file is the first one the game runs: everybody else hears of the new size after it
	window.addEventListener('resize', e => e.isTrusted && again(true));
	window.addEventListener('orientationchange', () => again(false));
	window.visualViewport?.addEventListener('resize', clearKeyboard);
	window.visualViewport?.addEventListener('scroll', clearKeyboard);
	document.addEventListener('focusin', clearKeyboard);
	document.addEventListener('focusout', () => setTimeout(() => {
		if (!isTyping()) {
			// an iPhone has scrolled the page to what was typed into
			window.scrollTo(0, 0);
			again(false);
		}
	}));

	// styles that come later
	new MutationObserver(turnAllStyles).observe(document.head, {childList: true});
	document.head.addEventListener('load', turnAllStyles, true);
	moveSliders();
	moveScrollers();
	followHand();
}

/** Decided once: a computer never becomes a phone */
export const IsPhone: boolean = isPhone(window.matchMedia('(pointer: coarse)').matches, window.screen);

if (IsPhone) {
	start();
}

export const isTurned = (): boolean => turn !== null;

/** The player turns the picture round, and it stays so in this browser */
export function turnRound(): void {
	isSideChosen = true;
	setSide(side === 'left' ? 'right' : 'left');

	try {
		localStorage.setItem(SideKey, side);
	} catch (e) {
		// not kept: it holds until the page is closed
	}
}

/**
 * The page that is up is to be seen as the phone is held (#973). The game says which ones: nothing here knows them.
 * A computer and a tablet are never turned either way
 */
export function keepUpright(value: boolean): void {
	if (value !== isKeptUpright) {
		isKeptUpright = value;

		if (page) {
			look(false, true);
		}
	}
}

/** Told when the picture is turned or no longer is */
export function onTurn(listener: Listener): () => void {
	listeners.add(listener);

	return () => {
		listeners.delete(listener);
	};
}

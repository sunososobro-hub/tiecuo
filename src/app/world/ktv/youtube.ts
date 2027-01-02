// YouTube's own player for the KTV room (#1480), by its IFrame API: https://developers.google.com/youtube/iframe_api_reference
// Its rules (docs/ktv.md): with its controls, nothing over it, at least 200 x 200, and nothing played while it is not to be seen

const Script = 'https://www.youtube.com/iframe_api';
const LoadSeconds = 15;
const Ended = 0;

export interface KtvPlayer {
	play(id: string): void;
	pause(): void;
	resume(): void;
	destroy(): void;
}

let loading: Promise<any> | null = null;

/** Asked for by the first song only: whoever sings nothing hears nothing of YouTube */
function loadApi(): Promise<any> {
	loading ??= new Promise((resolve, reject) => {
		const page = window as any;
		const script = document.createElement('script');
		const fail = (): void => {
			// the next song asks again
			loading = null;
			script.remove();
			reject(new Error('No player of YouTube'));
		};
		const timer = setTimeout(fail, LoadSeconds * 1000);

		page.onYouTubeIframeAPIReady = (): void => {
			clearTimeout(timer);
			resolve(page.YT);
		};
		script.src = Script;
		script.onerror = (): void => {
			clearTimeout(timer);
			fail();
		};
		document.head.append(script);
	});

	return loading;
}

/** @param place its only child becomes the player. @param failed: this one cannot be played here */
export default async function createPlayer(place: HTMLElement, id: string, {ended, failed}: {ended(): void; failed(): void}): Promise<KtvPlayer> {
	const api = await loadApi();
	const spot = document.createElement('div');

	place.replaceChildren(spot);

	return new Promise(resolve => {
		const player = new api.Player(spot, {
			width: '100%', height: '100%', videoId: id, host: 'https://www.youtube-nocookie.com',
			playerVars: {autoplay: 1, controls: 1, playsinline: 1, rel: 0, hl: 'zh-TW', origin: location.origin},
			events: {
				onReady: () => resolve({
					play: next => player.loadVideoById(next),
					pause: () => player.pauseVideo(),
					resume: () => player.playVideo(),
					destroy: () => {
						player.destroy();
						place.replaceChildren();
					}
				}),
				onStateChange: ({data}: {data: number}) => data === Ended && ended(),
				onError: () => failed()
			}
		});
	});
}

/* eslint-disable */
// #1104: made worse on purpose, to see the gates turn red. Never to be merged
const w = window as any;
// not-worse game: 8 ms more of the program in every frame
const burn = (): void => {
	const until = performance.now() + 8;
	while (performance.now() < until);
	requestAnimationFrame(burn);
};
requestAnimationFrame(burn);
// not-worse enter: the cover comes back for four seconds
let isBack = false;
new MutationObserver(list => {
	if (!isBack && list.some(({removedNodes}) => [...removedNodes as any].some((n: any) => n.classList?.contains('pm-load')))) {
		isBack = true;
		const cover = document.body.appendChild(document.createElement('div'));
		cover.className = 'pm-load';
		setTimeout(() => cover.remove(), 4000);
	}
}).observe(document.documentElement, {childList: true, subtree: true});
// perfgate online: 48 MB of pictures that nobody needs
const adapter = w.GPUAdapter?.prototype;
if (adapter) {
	const ask = adapter.requestDevice;
	adapter.requestDevice = async function (...all: any[]): Promise<any> {
		const device = await ask.apply(this, all);
		w.tryRed = [1, 2, 3].map(() => device.createTexture({size: [2048, 2048], format: 'rgba8unorm', usage: 6}));
		return device;
	};
}
export {};

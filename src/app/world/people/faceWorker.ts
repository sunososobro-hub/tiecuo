import fitScaredFace from "./scaredFace";

// Lays the scared face on a body away from the frames (#1052): one face is a single step of 80 to 160 ms on a phone

const scope = self as unknown as {
	onmessage: (event: MessageEvent) => void;
	postMessage(message: unknown): void;
	importScripts(url: string): void;
};
let loaded = false;

scope.onmessage = ({data: {body, release}}): void => {
	// the same release of partmoor as the page draws with (partmoorBootstrap.ts); the bundled one without the CDN
	if (!loaded && /^[0-9a-f]{40}$/.test(release)) {
		try {
			scope.importScripts(`https://cdn.jsdelivr.net/gh/sunososobro-hub/partmoor@${release}/dist/wear.js`);
		} catch (e) {
			console.warn('The bundled partmoor lays the faces', e);
		}
	}

	loaded = true;
	scope.postMessage(fitScaredFace(body));
};

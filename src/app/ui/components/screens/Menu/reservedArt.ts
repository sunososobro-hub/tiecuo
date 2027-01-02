// The rights-reserved pictures of the home page (#424): read from their own R2 bucket, so that the owner
// can change one by uploading a file of the same name; the copy shipped with the site when that cannot be had.
export const ArtHost = 'https://art.jovenven.com/';
// after this long the shipped copy is shown, and stays: a picture that changes under the eyes is worse
export const ArtWait = 2000;

export interface Probe {
	onload: () => void;
	onerror: () => void;
	src: string;
}

/** Where a picture may be, in the order to try: for one that nobody waits for (#1404) */
export const artAddresses = (file: string): string[] => [ArtHost + file, `reserved/${file}`];

// calls use() once, with the address to draw; returns what gives up waiting
// `shipped` is what is used when the bucket has none; null when there is no copy with the site (#427)
export const findArt = (
	file: string, use: (url: string) => void, probe: () => Probe, shipped: string = `reserved/${file}`
): () => void => {
	let done = false;
	const settle = (url: string): void => {
		if (done) {
			return;
		}

		done = true;
		clearTimeout(late);
		use(url);
	};
	const late = setTimeout(() => settle(shipped), ArtWait);
	const image = probe();

	image.onload = (): void => settle(ArtHost + file);
	image.onerror = (): void => settle(shipped);
	image.src = ArtHost + file;

	return (): void => {
		done = true;
		clearTimeout(late);
	};
};

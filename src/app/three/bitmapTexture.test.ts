import getBitmapTexture from "~/app/three/bitmapTexture";

jest.mock('three/webgpu', () => ({
	NoColorSpace: '', SRGBColorSpace: 'srgb',
	Texture: class {
		public constructor(public readonly image: unknown) {}
	}
}), {virtual: true});

it('is one texture for each picture and color space (#1082)', () => {
	const [leaves, litter] = [{}, {}] as ImageBitmap[];
	const texture = getBitmapTexture(leaves, 'srgb');

	expect(getBitmapTexture(leaves, 'srgb')).toBe(texture);
	expect(texture.colorSpace).toBe('srgb');
	expect(getBitmapTexture(leaves)).not.toBe(texture);
	expect(getBitmapTexture(litter, 'srgb')).not.toBe(texture);
});

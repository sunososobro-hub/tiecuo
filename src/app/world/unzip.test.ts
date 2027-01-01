import {gzipSync} from 'zlib';
import unzip from './unzip';

const bytes = (text: string): ArrayBuffer => new Uint8Array(Buffer.from(text)).buffer;

it('opens a gzipped copy to the same bytes, and leaves a plain file alone', async () => {
	const packed = new Uint8Array(gzipSync(Buffer.from('glTF and the rest'))).buffer;

	expect(Buffer.from(await unzip(packed)).toString()).toBe('glTF and the rest');

	const plain = bytes('glTF');
	expect(await unzip(plain)).toBe(plain);
	expect((await unzip(new ArrayBuffer(0))).byteLength).toBe(0);
});

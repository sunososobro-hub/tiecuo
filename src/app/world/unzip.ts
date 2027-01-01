/**
 * The copies of the models that ship with the site are gzipped by the build (webpack.config.js), under the same names;
 * what comes from the library on R2 is not. The first two bytes tell them apart: a GLB begins with "glTF"
 */
export default async function unzip(data: ArrayBuffer): Promise<ArrayBuffer> {
	const head = new Uint8Array(data, 0, Math.min(2, data.byteLength));

	if (head[0] !== 0x1f || head[1] !== 0x8b) {
		return data;
	}

	return new Response(new Response(data).body.pipeThrough(new (globalThis as any).DecompressionStream('gzip'))).arrayBuffer();
}

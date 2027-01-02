export async function fetchBytes(url: string): Promise<ArrayBuffer> {
	const response = await fetch(url);

	if (!response.ok) {
		throw new Error(`${url}: ${response.status}`);
	}

	return response.arrayBuffer();
}

/** A file packed with gzip, unpacked: some servers do that on the way */
export async function fetchPacked(url: string): Promise<ArrayBuffer> {
	const packed = await fetchBytes(url);
	const bytes = new Uint8Array(packed);

	return bytes[0] === 0x1f && bytes[1] === 0x8b ?
		new Response(new Blob([bytes]).stream().pipeThrough(new (window as any).DecompressionStream('gzip'))).arrayBuffer() :
		packed;
}

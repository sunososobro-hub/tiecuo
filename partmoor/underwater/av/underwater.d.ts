/** See underwater.js: sounds under the water, made on the spot */
export function createUnderwater(options: {sound: {context: AudioContext; direct: AudioNode}; [name: string]: unknown}): {
	update(state: {under: boolean; depth?: number; speed?: number}): void;
	destroy(): void;
};

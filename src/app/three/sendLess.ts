/** Bytes that go to the graphics card again although nothing about them has changed: at first half of all calls, and a megabyte in every frame (#598) */

/**
 * three.js sends whatever is marked as changing often (`DynamicDrawUsage`) again in every pass, all of it, changed or not: the far woods alone
 * were 768 kB a frame while the player stood still. `needsUpdate` says when there is something new, and everybody here sets it.
 */
export function sendChangedAttributes(backend: any): boolean {
	if (typeof backend.updateAttribute !== 'function' || typeof backend.getBufferAttribute !== 'function') {
		return false;
	}

	const send = backend.updateAttribute;
	/** The version of each buffer that is on the graphics card */
	const sent: WeakMap<object, number> = new WeakMap();

	backend.updateAttribute = function (attribute: any): void {
		const buffer = this.getBufferAttribute(attribute);

		if (buffer.version === undefined || sent.get(buffer) !== buffer.version) {
			send.call(this, attribute);
			sent.set(buffer, buffer.version);
		}
	};

	return true;
}

const isSame = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
	if (a.length !== b.length) {
		return false;
	}

	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) {
			return false;
		}
	}

	return true;
};

/**
 * Numbers of the shaders (WebGPU). What has changed in one block goes over in one piece, not number by number: the camera, the time and the
 * light lie apart, and there is such a block for every kind of material. Tables that stay the same are sent once.
 */
export function sendChangedNumbers(backend: any): boolean {
	if (!backend.isWebGPUBackend || typeof backend.updateBinding !== 'function') {
		return false;
	}

	const send = backend.updateBinding;
	/** What is on the graphics card, and in which buffer there */
	const sent: WeakMap<object, {card: object; numbers: Float32Array}> = new WeakMap();

	backend.updateBinding = function (binding: any): void {
		const {buffer: numbers, updateRanges} = binding;
		const card = this.get(binding).buffer;

		if (!(numbers instanceof Float32Array) || !card) {
			send.call(this, binding);

			return;
		}

		if (updateRanges.length > 0) {
			let start = Infinity;
			let end = 0;

			for (const range of updateRanges) {
				start = Math.min(start, range.start);
				end = Math.max(end, range.start + range.count);
			}

			this.device.queue.writeBuffer(card, start * numbers.BYTES_PER_ELEMENT, numbers, start, end - start);

			return;
		}

		const last = sent.get(binding);

		if (last?.card === card && isSame(last.numbers, numbers)) {
			return;
		}

		send.call(this, binding);

		if (last?.numbers.length === numbers.length) {
			last.card = card;
			last.numbers.set(numbers);
		} else {
			sent.set(binding, {card, numbers: numbers.slice()});
		}
	};

	return true;
}

export function fillTypedArraySequence<T extends TypedArray>(typedArray: T, sequence: T): T {
	const length = typedArray.length;
	let sequenceLength = sequence.length;
	let position = sequenceLength;

	if (length > 0) {
		typedArray.set(sequence);

		while (position < length) {
			if (position + sequenceLength > length) {
				sequenceLength = length - position;
			}

			typedArray.copyWithin(position, 0, sequenceLength);
			position += sequenceLength;
			sequenceLength <<= 1;
		}
	}

	return typedArray;
}

export function mergeTypedArrays<T extends TypedArray>(type: {new(l: number): T}, typedArrays: T[]): T {
	if (typedArrays.length > 0) {
		let length = 0;

		for (let i = 0; i < typedArrays.length; i++) {
			length += typedArrays[i].length;
		}

		const array = new type(length);

		let currentLength = 0;

		for (let i = 0; i < typedArrays.length; i++) {
			array.set(typedArrays[i], currentLength);
			currentLength += typedArrays[i].length;
		}

		return array;
	}

	return new type(0);
}

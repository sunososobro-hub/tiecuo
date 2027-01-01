import {fillTypedArraySequence, mergeTypedArrays} from "~/lib/tile-processing/typedArrays";

export default class Utils {
	public static fillTypedArraySequence<T extends TypedArray>(typedArray: T, sequence: T): T {
		return fillTypedArraySequence(typedArray, sequence);
	}

	public static mergeTypedArrays<T extends TypedArray>(type: {new(l: number): T}, typedArrays: T[]): T {
		return mergeTypedArrays(type, typedArrays);
	}

	public static resolveEndpointTemplate(
		{
			values,
			template
		}: {
			values: Record<string, number | string>;
			template: string;
		}
	): string {
		let result: string = template;

		for (const [key, value] of Object.entries(values)) {
			result = result.replace(`{${key}}`, value.toString())
		}

		return result;
	}
}
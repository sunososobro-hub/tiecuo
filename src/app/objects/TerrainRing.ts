import RenderableObject3D from "./RenderableObject3D";

export default class TerrainRing extends RenderableObject3D {
	public segmentCount: number;
	public holeSegmentCount: number;
	public size: number;
	public maskTextureTransform: Float32Array = new Float32Array(3);
	public waterTextureTransform0: Float32Array = new Float32Array(4);
	public waterTextureTransform1: Float32Array = new Float32Array(4);
	public heightTextureTransform0: Float32Array = new Float32Array(4);
	public heightTextureTransform1: Float32Array = new Float32Array(4);
	public morphOffset: Float32Array = new Float32Array(2);
	public isLastRing: boolean = false;

	public constructor(segmentCount: number, holeSegmentCount: number, size: number) {
		super();

		this.segmentCount = segmentCount;
		this.holeSegmentCount = holeSegmentCount;
		this.size = size;
	}
}

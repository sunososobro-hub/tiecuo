import TileTreeNode from "~/app/slippy-map/tree/TileTreeNode";

export default interface TileTreeImage {
	zoom: number;
	x: number;
	y: number;
	image: HTMLImageElement;
	parent?: TileTreeNode;
}
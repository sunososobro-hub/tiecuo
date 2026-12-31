import type {GroundPoint} from "../../../../../mapmoor/earthworks";
import type {PolygonArea, PolygonTools} from "../../../../../mapmoor/roads";
import getMapmoor from "~/lib/mapmoor";

/** Adding, cutting and growing areas on the ground. The code is mapmoor's. Points are [x, z] in meters */

/** Rings: outer ones and holes lie together, told apart by the way they turn */
export type Area = PolygonArea;

const tools = (): PolygonTools => getMapmoor().getPolygonTools();

/** Outlines in any order and direction, over each other or not */
export const getArea = (outlines: GroundPoint[][]): Area => tools().getArea(outlines);
export const unite = (...areas: Area[]): Area => tools().unite(...areas);
export const subtract = (area: Area, other: Area): Area => tools().subtract(area, other);
export const intersect = (area: Area, other: Area): Area => tools().intersect(area, other);
/** Grown by `distance`, or shrunk when it is negative. Corners that move outwards become round */
export const grow = (area: Area, distance: number, isRound: boolean = true): Area => tools().grow(area, distance, isRound);
/** Outer corners get this radius, and what is narrower than twice that goes */
export const round = (area: Area, radius: number): Area => tools().round(area, radius);
/** A strip along a line, half to each side */
export const getStrip = (line: GroundPoint[], width: number): Area => tools().getStrip(line, width);
/** All rings as closed lines, the first point again at the end */
export const getRings = (area: Area): GroundPoint[][] => tools().getRings(area);
/** Each piece with its holes. Slivers below `minSize` square meters are left out */
export const getPieces = (area: Area, minSize?: number): {outer: GroundPoint[]; holes: GroundPoint[][]}[] => tools().getPieces(area, minSize);

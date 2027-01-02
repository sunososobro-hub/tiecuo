import * as THREE from 'three/webgpu';
import {isPhone} from "~/app/three/engineChoice";

/** Texels a side of the picture of a phone: a quarter of the memory, and each look at it reads half as much */
const PhoneSize = 256;

let grit: any = null;

/**
 * Stones and soft noise that every ground near the camera takes its grains from: the concrete of harbours (harbourConcrete.ts) and those of
 * closeGround.ts. Worked out here once for the whole game: 2.8 MB of the graphics card, 0.7 MB on a phone, nothing to download.
 * Apache-2.0, as what it comes from (docs/licenses.md)
 */
export const getGrit = (): any => grit ??= Partmoor.createConcreteGrit(THREE, isPhone() ? {size: PhoneSize, quick: true} : {});

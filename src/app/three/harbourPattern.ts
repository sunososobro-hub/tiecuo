/**
 * The pattern of the concrete of harbours starts again after so many meters. The stones of its close layer are millimeters (partmoor
 * `concreteClose`), and the numbers of a graphics card hold those only within some 4 km of 0: the pattern of the other ground goes on for 39 km.
 * A multiple of the usual distances between joints, 6 and 7.5 m: where it starts again there is a joint anyway
 */
export const HarbourPatternSize = 7920;

/** Meters in the pattern of the ground to those of harbours, from -3960 to 3960 */
export const toHarbourPattern = (meters: number): number => meters - HarbourPatternSize * Math.floor(meters / HarbourPatternSize + 0.5);

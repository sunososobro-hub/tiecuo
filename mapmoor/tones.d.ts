/** Millimetres of rain in an average year, between the stations by their distance. null where none is near */
export declare function getYearlyRain(lat: number, lon: number): number | null;
export interface HarbourLight {
    /** Times the light that the ground of a harbour in Taiwan usually sends back. Linear: a colour in sRGB changes by its 2.2nd root */
    light: number;
    /** 0 to 1: how much there is to it. Goes down to 0 away from the harbours, so that nothing ends at a line */
    weight: number;
}
/** How light the bare ground of a harbour is there, as satellites see it. It changes little by little from place to place */
export declare function getHarbourLight(lat: number, lon: number): HarbourLight;
export interface ToneSources {
    rain: string;
    harbours: string;
}
/** Has to be named wherever the numbers are used */
export declare function getToneSources(): ToneSources;

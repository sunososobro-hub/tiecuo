// The first bite of the game of the first of the dead (#860): one thing to do at a time until it is done, for one who is new
// to it, and what those out of breath say. Pure; the numbers are `Tuning.firstBite`
// 自己寫 tutorial：partmoor 的 caption 是定時字幕；這裡照距離換步驟
import {Rules} from "./infection";
import {Tuning} from "./tuning";

export type CoachStep = 'walk' | 'near' | 'bite';

/** Kept in the browser: no more lessons */
export const TaughtKey = 'tiecuo-infect-taught';

/** @param far metres to the one to catch */
export const coachStep = (far: number): CoachStep => far <= Rules.bite ? 'bite' : far <= Tuning.firstBite.near ? 'near' : 'walk';

export const coachText = (step: CoachStep, isTouch: boolean): string => (
	step === 'walk' ? (isTouch ? '左手推著，往這走' : '按 W 往這走') : step === 'near' ? '再靠近一點' : isTouch ? '按「咬」！' : '點左鍵，咬！'
);

const Puffs = ['好喘啊…跑不動了', '呼…呼…不行了', '腳…腳好軟', '讓我…喘一下'];

/** The next way of saying it */
export function createPuffs(): () => string {
	let next = 0;

	return () => Puffs[next++ % Puffs.length];
}

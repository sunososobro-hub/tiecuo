// Looking under a neighbour's sleeve (#4, #17 A4 and A6): not every wound is a bite, and whoever was wrongly
// suspected takes it badly. Pure data. 估.
import {Wound} from "./health";

/** 估：幾成的人身上有跟咬無關的傷 */
export const CutNeighbours = 0.15;
/** This close one can look, metres */
export const InspectReach = 2.5;
/** This close others see what the player takes or puts on, metres */
export const SeenReach = 10;

/** @param share 0..1, always the same for the same person */
export const neighbourWound = (bitten: boolean, share: number): Wound => (
	bitten ? 'bite' : share < CutNeighbours ? 'cut' : 'none'
);

export const InspectResult: Record<Wound, {title: string; text: string}> = {
	bite: {title: '是咬痕', text: '袖子底下是一圈齒印。這個人撐不了多久。'},
	cut: {title: '只是割傷', text: '鐵皮劃的。你冤枉人了。'},
	none: {title: '沒有傷', text: '什麼都沒有。對方很不高興。'}
};

export const OffendedLines = ['不要碰我。', '你憑什麼掀我袖子？', '走開，我不想跟你講話。'];
export const SuspectLines = ['你拿藥要幹嘛？', '手伸出來給我看。', '你有沒有被咬？不要過來。'];
export const CaughtLines = ['拜託不要講出去……', '我只是小傷，真的。'];

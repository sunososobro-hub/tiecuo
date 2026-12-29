import {isPhone} from "~/app/three/engineChoice";

// 自己寫 forest：零件庫每格的種植時間不算「這格能不能種」的檢查，慢幀時每一叢又各拿前一幀的四分之一（四叢＝整幀，卡頓自己延續）；
// 這次排程沒有 partmoor 的寫入權限，之後搬進 `createForestAround`，這個檔拿掉（#598）

/** On a phone, what one grove may spend on new ground in one frame. Milliseconds */
const PhoneMs = 8;
/** On a phone a pass over the squares that was cut short is taken up again after so many seconds, not after a whole one */
const PhoneAgain = 0.3;

/**
 * The share of a frame of one grove of `createForestAround`: `begin` before its `update`, and `ready` answers "not yet" once `isOver`.
 * A square that was told so keeps what grows there and is asked again with the next pass. A desktop has all the time it takes
 */
export default class PlantTurn {
	/** To be handed to `createForestAround` */
	public readonly options: {again?: number};
	private until: number = Infinity;

	public constructor(private readonly ms: number = isPhone() ? PhoneMs : Infinity, private readonly now: () => number = (): number => performance.now()) {
		this.options = ms < Infinity ? {again: PhoneAgain} : {};
	}

	public begin(): void {
		this.until = this.now() + this.ms;
	}

	public get isOver(): boolean {
		return this.now() > this.until;
	}
}

import type {Ride, Seat} from "~/app/controls/FreeControlsNavigator";
import type {TrainHandle} from "~/app/world/train/TrainHandle";
import type TrainLine from "~/app/world/train/TrainLine";
import MathUtils from "~/lib/math/MathUtils";
import TrainDriver from "~/lib/scenery/trainDriver";

// One sits in the scenery train and it goes by itself (#1283): between RideSystem and what three/train/line.ts gives it,
// with a driver (lib/scenery/trainDriver.ts) in the place of the keys and two places to look from in that of the camera

/** Meters from the eyes behind the windscreen to the lamps on the nose */
const LampAhead = 2;

/** What getting in, driving and getting out already do; here only who drives, where the eyes are and what is written */
export default function carryPassenger(handle: TrainHandle, train: TrainLine, isTouch: () => boolean): TrainHandle {
	const {line, settings} = train;
	const origin = MathUtils.degrees2meters(line.origin.lat, line.origin.lon);
	const driver = new TrainDriver(line.stations, settings.braking, settings.dwell);
	let isInFront = false;

	const sit = (ride: Ride): Ride => ({
		...ride,
		move: (_, seconds): void => {
			const {throttle, handbrake} = driver.step(train.middle, train.state.speed, seconds);

			if (driver.way !== train.facing) {
				train.turnRound();
			}

			train.mayOpen = driver.isOpenFor;
			ride.move({throttle, steer: 0, handbrake}, seconds);
		},
		seat: {
			at: (): ReturnType<Seat['at']> => {
				const {x, y, z, heading} = isInFront ? train.getFront() : train.getSeat();

				return {x: origin.x + x * ride.scale, y: y * ride.scale, z: origin.y + z * ride.scale, heading};
			},
			turn: (): number => isInFront ? 0 : train.seatTurn,
			change: (): void => {
				isInFront = !isInFront;
			},
			other: (): string => isInFront ? '看窗外' : '看車頭',
			lamp: (): number => isInFront ? LampAhead : 0
		}
	});

	return {
		board: (x, z, y): Ride | null => {
			const ride = handle.board(x, z, y);

			if (!ride) {
				return null;
			}

			// asked every frame while somebody stands beside it: it waits for them, and begins when they are in
			driver.begin(train.middle);
			isInFront = false;
			train.mayOpen = true;

			return sit(ride);
		},
		get canLeave(): boolean {
			return driver.isOpenFor && handle.canLeave;
		},
		exit: (): ReturnType<TrainHandle['exit']> => {
			const spot = handle.exit();

			// it waits there, its doors open
			train.mayOpen = train.mayOpen || spot !== null;

			return spot;
		},
		get words(): string {
			const {standing, next} = driver;
			const keys = isTouch() ? '' : `　V ${isInFront ? '看窗外' : '看車頭'}`;

			if (standing) {
				return `${standing.name}${driver.isLast ? '（終點，等一下往回開）' : '到了'}　下一站 ${next.name}${keys}`;
			}

			return `${driver.isSoon(train.middle) ? '快到了' : '下一站'} ${next.name}　${Math.round(Math.abs(train.state.speed) * 3.6)} km/h${keys}`;
		}
	};
}

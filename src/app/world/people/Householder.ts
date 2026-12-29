import WalkCollision, {Room} from "~/app/controls/WalkCollision";
import {isWayOpen} from "../interiors/doors";
import {isMoving} from "../interiors/shutters";
import {createTrespass, passTrespass, Trespass, TrespassLines, whoIsHome} from "~/lib/game/trespass";
import {share} from "~/lib/game/ledger";
import {Home} from "./Settlement";
import {Walker} from "./Crowd";

// Somebody at home when the player comes in (#14): stands in the room, says to leave, and puts out whoever stays.
// Seen from the moment the door opens, not before: nothing outside tells whether anybody is in

/** This far past the doorway one is inside, metres; so far before it one is out of the way of the door */
const Inside = 0.5;
const Outside = 1;
/** Where they stand, metres into the house and to the side, the best first */
const Depths = [3.2, 2.6, 3.8, 2, 4.6];
const Sides = [0, 0.8, -0.8, 1.5, -1.5];
const Body = 0.3;
/** Not nose to nose with somebody who is in already */
const Apart = 1.2;
/** The door is shut again when whoever opened it has gone this far, metres */
const GoneAway = 6;
/** The street before the door, metres */
const PutOut = 1.8;
/** Seconds between two looks for a door that has opened */
const LookEvery = 0.2;
const IdleSeconds = 4;

export interface Visitor {
	x: number;
	z: number;
	feet: number;
	/** Map units per metre */
	scale: number;
	seconds: number;
	/** Has hands free to be led out: not dead, held or driving */
	isFree: boolean;
}

export interface Neighbourhood {
	collision: WalkCollision;
	getHome(id: number): Home | null;
	/** Nobody came back to it */
	isEmpty(home: Home): boolean;
	/** Out in the street, or gone */
	isAway(id: string): boolean;
	/** The player's own house */
	isOwn(houseId: number): boolean;
	isCareful(look: number): boolean;
	lookOf(id: string): number;
	say(line: string, who: Walker): void;
	/** To the street before the door */
	putOut(x: number, z: number): void;
	playDoor(isShutter: boolean): void;
}

interface Visit {
	room: Room;
	/** Null when nobody is in */
	person: {walker: Walker; trespass: Trespass; said: number} | null;
}

export default class Householder {
	private visit: Visit = null;
	private lookWait: number = 0;

	/** Who is to be drawn, and the height of the floor there */
	public get shown(): {walker: Walker; y: number} | null {
		return this.visit?.person ? {walker: this.visit.person.walker, y: this.visit.room.floorHeight} : null;
	}

	public clear(): void {
		this.visit = null;
	}

	/** How far past the doorway, metres; before it less than 0 */
	private static getDepth({door}: Room, x: number, z: number, scale: number): number {
		return ((x - door.x) * door.inX + (z - door.z) * door.inZ) / scale;
	}

	private static isInside(room: Room, {x, z, feet, scale}: Visitor, collision: WalkCollision): boolean {
		return room.isFloor(x, z, true) && Householder.getDepth(room, x, z, scale) > Inside &&
			(collision.getCeilingHeight(x, z, feet) !== null || collision.isUpstairs(x, z, feet));
	}

	/** The house one is in, or whose open door one stands at */
	private static findRoom({x, z, feet, scale}: Visitor, collision: WalkCollision): Room | null {
		const here = collision.findRoom(x, z);

		if (here) {
			return here;
		}

		const handle = collision.findHandle(x, z, feet);

		if (!handle || !isWayOpen(handle.door)) {
			return null;
		}

		const {inX, inZ} = handle.door;
		const depth = 1.5 * scale / Math.hypot(inX, inZ);

		return collision.findRoom(handle.x + inX * depth, handle.z + inZ * depth);
	}

	private static findPlace({door, isFloor, floorHeight}: Room, visitor: Visitor, collision: WalkCollision): {x: number; z: number} | null {
		const {scale} = visitor;

		for (const depth of Depths) {
			for (const side of Sides) {
				const x = door.x + (door.inX * depth - door.inZ * side) * scale;
				const z = door.z + (door.inZ * depth + door.inX * side) * scale;

				if (!isFloor(x, z) || Math.hypot(x - visitor.x, z - visitor.z) < Apart * scale) {
					continue;
				}

				const pushed = collision.push(x, z, floorHeight, Body * scale);

				if (Math.hypot(pushed.x - x, pushed.z - z) < 0.01) {
					return {x, z};
				}
			}
		}

		return null;
	}

	private open(room: Room, visitor: Visitor, around: Neighbourhood): Visit {
		const home = around.isOwn(room.houseId) ? null : around.getHome(room.houseId);
		const resident = home && !around.isEmpty(home) ? whoIsHome(home.residents, id => around.isAway(id)) : null;
		const place = resident && Householder.findPlace(room, visitor, around.collision);

		if (!place) {
			return {room, person: null};
		}

		const look = around.lookOf(resident.id);

		return {room, person: {
			walker: {...place, heading: 0, look, walking: false, phase: 0, resident: {id: resident.id, home}},
			trespass: createTrespass(around.isCareful(look) ? 'careful' : 'easy'),
			said: Math.floor(share(`${resident.id} says`) * 100)
		}};
	}

	private static lockUp({leaf: {state, shutter}}: Room, around: Neighbourhood): void {
		if (state.isOpen || shutter?.isOpen) {
			around.playDoor(Boolean(shutter?.isOpen));
		}

		state.isOpen = false;
		state.isLocked = true;

		if (shutter) {
			shutter.isOpen = false;
			shutter.rest = 0;
		}
	}

	/** @returns what they have just come to: 'out' when the visitor stands in the street now */
	public update(visitor: Visitor, around: Neighbourhood): 'ask' | 'warn' | 'out' | null {
		const {x, z, scale, seconds} = visitor;
		const {collision} = around;

		if (!this.visit) {
			this.lookWait -= seconds;

			if (this.lookWait > 0) {
				return null;
			}

			this.lookWait = LookEvery;
			const room = Householder.findRoom(visitor, collision);

			if (!room || !isWayOpen(room.leaf) && !Householder.isInside(room, visitor, collision)) {
				return null;
			}

			this.visit = this.open(room, visitor, around);
		}

		const {room, person} = this.visit;
		const {leaf} = room;
		const isInside = Householder.isInside(room, visitor, collision);
		const away = Math.hypot(x - room.door.x, z - room.door.z) / scale;

		if (!isInside) {
			const isShut = !leaf.state.isOpen && leaf.state.swing === 0 && !(leaf.shutter && isMoving(leaf.shutter));

			if (isShut || !person && away > GoneAway) {
				this.visit = null;
				return null;
			}
		}

		if (!person) {
			return null;
		}

		const {walker, trespass} = person;
		walker.heading = Math.atan2(x - walker.x, z - walker.z);
		walker.phase = (walker.phase + seconds / IdleSeconds) % 1;

		if (!isInside) {
			const isClear = Householder.getDepth(room, x, z, scale) < -Outside || away > GoneAway;

			if (isClear && (trespass.reached || away > GoneAway)) {
				Householder.lockUp(room, around);
			}

			return null;
		}

		const reaction = visitor.isFree ? passTrespass(trespass, seconds) : null;

		if (reaction === 'out') {
			around.putOut(room.door.x - room.door.inX * PutOut * scale, room.door.z - room.door.inZ * PutOut * scale);
			Householder.lockUp(room, around);
		} else if (reaction) {
			const lines = TrespassLines[trespass.manner][reaction];
			around.say(lines[person.said % lines.length], walker);
		}

		return reaction;
	}
}

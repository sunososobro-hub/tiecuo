// The line to the other player (#890): from opening a room on the home page to the end of the round. One for the page.
import {createRoom, makeCode, Room} from '../../../partmoor/net/room.js';
import {createRound, Duel, DuelVersion, Message, otherRole, readMessage, Role, Round} from "../../lib/game/duel";
import {StartPlaces} from "../../lib/game/mode";
import {defaultPlayer} from "../../lib/game/who";
import {playApart} from "../debug";
import Menu from "../menu/menuState";

export type SessionState = 'off' | 'connecting' | 'waiting' | 'playing';

/** Waits between tries to get back: together about as long as the server keeps the seat (60 s, #960) */
export const RetryMs = [500, 1000, 2000, 4000, 8000, 8000, 8000, 8000, 8000, 8000];
// spread in: the types copied from partmoor do not name it, room.js takes it
const Patience = {retryMs: RetryMs};

class DuelSession {
	public state: SessionState = 'off';
	public code: string = '';
	/** Why the last line was closed, see `describeClosed` */
	public why: string = null;
	public room: Room = null;
	public round: Round = null;
	/** The world of the game listens from when it is there; until then what comes is kept */
	private taker: (message: Message) => void = null;
	private kept: Message[] = [];
	/** The room has been opened anew since it was last reached: once is enough */
	private isReopened: boolean = false;
	/** Waiting for the page to be looked at again */
	private onSeen: () => void = null;
	private readonly listeners: Set<() => void> = new Set();

	public listen(listener: () => void): () => void {
		this.listeners.add(listener);

		return () => {
			this.listeners.delete(listener);
		};
	}

	private tell(): void {
		for (const listener of this.listeners) {
			listener();
		}
	}

	public open(role: Role): void {
		this.isReopened = false;
		this.connect(makeCode(5), role);
	}

	public join(code: string): void {
		this.connect(code, null);
	}

	/** @param role of whoever opens the room; the guest is told his */
	private connect(code: string, role: Role | null): void {
		this.leave();
		this.code = code;
		this.why = null;
		this.state = 'connecting';
		const isMine = (): boolean => this.room === room;
		const greet = (): void => {
			if (this.state === 'waiting' && role && room.players.filter(([, isThere]) => isThere).length === 2) {
				this.send(['role', role, DuelVersion]);
			}

			this.tell();
		};
		const room: Room = createRoom({url: Duel.url, code, create: role !== null, ...Patience, on: {
			ready: () => {
				if (isMine()) {
					this.isReopened = false;
					this.state = 'waiting';
					greet();
				}
			},
			back: () => isMine() && greet(),
			players: () => isMine() && greet(),
			message: raw => {
				const message = isMine() && readMessage(raw);

				if (message) {
					this.take(message, role);
				}
			},
			waiting: () => isMine() && this.tell(),
			closed: why => {
				if (!isMine()) {
					return;
				}

				// Gone to another app to send the invitation: the server has given the room up. Same code again (#960)
				if (role && this.state !== 'playing' && (why === 'none' || why === 'lost') && !this.isReopened) {
					this.reopen(code, role);
				} else {
					this.end(why);
				}
			}
		}});
		this.room = room;
		this.tell();
	}

	/** Not before somebody looks at the page: a phone lets nothing through to one in the background */
	private reopen(code: string, role: Role): void {
		this.room = null;
		this.state = 'connecting';
		this.tell();
		const seen = (): void => {
			if (typeof document !== 'undefined' && document.hidden) {
				return;
			}

			this.forget();
			this.connect(code, role);
			this.isReopened = true;
		};

		if (typeof document !== 'undefined' && document.hidden) {
			this.onSeen = seen;
			document.addEventListener('visibilitychange', seen);
		} else {
			seen();
		}
	}

	private forget(): void {
		if (this.onSeen) {
			document.removeEventListener('visibilitychange', this.onSeen);
			this.onSeen = null;
		}
	}

	private take(message: Message, role: Role | null): void {
		if (this.state === 'playing' && message[0] === 'role' && !role) {
			// the host has not heard the yes: the line broke right then
			this.send(['yes']);
		} else if (this.state === 'waiting') {
			if (message[0] === 'role' && !role) {
				if (message[2] !== DuelVersion) {
					this.end('version');
				} else {
					this.send(['yes']);
					this.begin(otherRole(message[1]));
				}
			} else if (message[0] === 'yes' && role) {
				// nobody else comes in; whoever drops out still gets back
				this.room.shut();
				this.begin(role);
			}
		} else if (this.taker) {
			this.taker(message);
		} else {
			this.kept.push(message);
		}
	}

	/** Both are here: into the street, each into the game of his side. Nothing of it touches what is kept of the game alone */
	private begin(role: Role): void {
		this.state = 'playing';
		this.round = createRound(role);
		playApart();
		const address = new URL(location.href);
		address.searchParams.delete('room');
		address.searchParams.delete('duel');
		history.replaceState(history.state, '', address);
		this.tell();
		Menu.close({mode: role === 'zombie' ? 'infect' : 'zombie', who: defaultPlayer(), place: StartPlaces.zombie});
	}

	public takeOver(taker: (message: Message) => void): void {
		this.taker = taker;
		this.kept.splice(0).forEach(taker);
	}

	public send(message: Message): void {
		this.room?.send(message);
	}

	/** null: he has given up his place; false: the line is down, he may come back */
	public get isOtherThere(): boolean | null {
		const other = this.room?.players.find(([id]) => id !== this.room.id);

		return other ? other[1] === 1 : null;
	}

	private end(why: string): void {
		const {room} = this;
		this.room = null;
		this.state = 'off';
		this.why = why;
		this.forget();
		room?.leave();
		this.tell();
	}

	public leave(): void {
		if (this.room || this.state !== 'off') {
			this.end(null);
		}

		this.why = null;
	}
}

export default new DuelSession;

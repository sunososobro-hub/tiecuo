// What a finished game of 「猜地點」 (#1100) sends to its own list, apart from the zombie one. No drawing: GuessScreen shows it.

import {Board, createGameBoard, isListed} from "../infection/InfectBoard";
import {isNameAllowed} from "../../../lib/game/infectionScore";
import {GuessBoardGame} from "../../../lib/game/guess";
import {getGameStorage} from "../../debug";

const NameKey = 'tiecuo-guess-name';

/** What the list says of a game; null when it is not on it */
export interface GuessPlace {
	rank: number;
	/** The best of this player, which may be an earlier game */
	best: number;
	name: string;
	/** What to say when the name was not taken, or nothing */
	rename: (name: string) => Promise<string>;
}

export default class GuessBoard {
	private board: Board = null;

	public begin(): void {
		if (isListed()) {
			this.board = createGameBoard(GuessBoardGame);
			this.board.start();
		}
	}

	public async finish(score: number): Promise<GuessPlace | null> {
		const {board} = this;
		const answer = await board?.send(score);

		if (!answer) {
			return null;
		}

		return {
			rank: answer.rank,
			best: answer.me.score,
			name: GuessBoard.readName() || answer.me.name,
			rename: async (name): Promise<string> => {
				if (!isNameAllowed(name)) {
					return '這個名字不能用，換一個';
				}

				if (!await board.rename(name)) {
					return '名字沒送到，再按一次';
				}

				try {
					getGameStorage().setItem(NameKey, name);
				} catch (e) {
					console.warn('Not kept', e);
				}

				return '';
			}
		};
	}

	private static readName(): string {
		try {
			return getGameStorage().getItem(NameKey) || '';
		} catch (e) {
			return '';
		}
	}
}

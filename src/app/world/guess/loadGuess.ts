/** All of 「猜地點」 (#1100) that is only needed while playing it. Asked for on its start page already, so that it is there in time */
const loadGuess = (): Promise<typeof import('./GuessPlay')> => import('./GuessPlay');

export default loadGuess;

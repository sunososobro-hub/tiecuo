// The name of the game: written once, in `title` of src/resources/config.json, and put here when the site is
// built (tools/title.js). Empty in tests, which build nothing.
export const GameName: string = typeof GAME_NAME === 'string' ? GAME_NAME : '';

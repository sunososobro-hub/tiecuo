// What a mode of the home page can do (#1284): the code names that "home" of src/resources/config.json may use. What is on the page,
// in what order and by what name is that config's alone; only a new thing to do needs code, a line here and its action in Menu.tsx.
export const HomeActions = ['resume', 'infect', 'survival', 'duel', 'board', 'relax', 'guess', 'guess-board', 'race', 'freeway', 'settings'] as const;
export type HomeAction = typeof HomeActions[number];

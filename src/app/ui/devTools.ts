/** Add `?dev` to the address to get the map's own tools back: building data panel, saved places, time of day, flight speed */
const devTools: boolean = typeof location !== 'undefined' && new URLSearchParams(location.search).has('dev');

export default devTools;

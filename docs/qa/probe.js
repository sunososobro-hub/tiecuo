// PROBE=docs/qa/probe.js: keeps hold of the running 當殭屍 game as window.__qa, without touching the game's code.
// InfectionGame sets `wantsBite` when it is made; the first time anything does, that object is kept.
Object.defineProperty(Object.prototype, 'wantsBite', {configurable: true, set(v) {
	window.__qa = this;
	Object.defineProperty(this, 'wantsBite', {value: v, writable: true, configurable: true, enumerable: true});
}});

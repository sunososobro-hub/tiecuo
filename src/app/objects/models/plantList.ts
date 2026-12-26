/**
 * The one list of the plants on the map: which model of meshmoor stands for what. To put in better ones, change a name
 * or `ref` (the commit of meshmoor they are taken from) here and every one on the map is replaced.
 * After a change run tools/plants.mjs, which bundles the same files for when R2 is down.
 * Every name is <root><name>.glb with _mid and, but for pots, _far; one material with one cut-out picture each.
 */
export default {
	ref: 'fa0f858e3342410914b50e86877ac768d025b8e7',
	root: 'styles/modern/realistic/nature/',
	/** For the four kinds of tree of the map data: tall broadleaf, cedar, wide broadleaf, banyan */
	trees: [
		['forest/tree_slim_a', 'forest/tree_slim_b', 'forest/tree_round_a'],
		['forest/cryptomeria_a', 'forest/cryptomeria_b'],
		['forest/tree_round_a', 'forest/tree_round_b'],
		['forest/tree_round_b']
	],
	shrubs: ['forest/shrub_wild'],
	/** Between town houses; a name twice comes up twice as often */
	weeds: ['forest/weed_flower', 'forest/weed_flower', 'forest/fern_clump'],
	pots: ['pots/pot_clay', 'pots/pot_plastic', 'pots/foam_box']
};

/**
 * The one list of the plants on the map: which model of meshmoor stands for what. To put in better ones, change a name
 * or `ref` (the commit of meshmoor they are taken from) here and every one on the map is replaced.
 * After a change run tools/plants.mjs, which bundles the same files for when R2 is down.
 * Every name is <root><name>.glb with _mid and, but for pots, _far; one material with one cut-out picture each.
 */
export default {
	ref: 'cec9dfb36a161dc14b5829f52aac76c4b326bf00',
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
	pots: ['pots/pot_clay', 'pots/pot_plastic', 'pots/foam_box'],
	/** What covers the slopes beside roads (three/bank.ts), by their names in partmoor's `bankRules`. The nearest silvergrass is its middle model: the full one has 4000 triangles */
	bank: {
		plants: {
			bank_grass_a: ['bank/bank_grass_a', 'bank/bank_grass_a_mid', 'bank/bank_grass_a_far'],
			bank_grass_b: ['bank/bank_grass_b', 'bank/bank_grass_b_mid', 'bank/bank_grass_b_far'],
			bank_grass_c: ['bank/bank_grass_c', 'bank/bank_grass_c_mid', 'bank/bank_grass_c_far'],
			bank_sweep: ['bank/bank_sweep', 'bank/bank_sweep_mid', 'bank/bank_sweep_far'],
			shrub_wild: ['forest/shrub_wild', 'forest/shrub_wild_mid', 'forest/shrub_wild_far'],
			fern_clump: ['forest/fern_clump', 'forest/fern_clump_mid', 'forest/fern_clump_far'],
			weed_flower: ['forest/weed_flower', 'forest/weed_flower_mid', 'forest/weed_flower_far'],
			silvergrass: ['silvergrass_mid', 'silvergrass_mid', 'silvergrass_far']
		},
		stones: {
			bank_boulder: ['bank/bank_boulder', 'bank/bank_boulder_mid', 'bank/bank_boulder_far'],
			bank_slab: ['bank/bank_slab', 'bank/bank_slab_mid', 'bank/bank_slab_far'],
			bank_shard: ['bank/bank_shard', 'bank/bank_shard_mid', 'bank/bank_shard_far']
		}
	}
};

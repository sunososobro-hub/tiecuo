/**
 * The one list of the plants on the map: which model of meshmoor stands for what. To put in better ones, change a name
 * here and every one on the map is replaced. After a change run tools/library.mjs, which bundles the same files for when
 * R2 is down.
 * Every name is <root><name>.glb with _mid and, but for pots, _far; one material with one cut-out picture each.
 */
export default {
	root: 'styles/modern/realistic/nature/',
	/** For the four kinds of tree of the map data: tall broadleaf, cedar, wide broadleaf, banyan */
	trees: [
		['forest/tree_slim_a', 'forest/tree_slim_b', 'forest/tree_round_a'],
		['forest/cryptomeria_a', 'forest/cryptomeria_b'],
		['forest/tree_round_a', 'forest/tree_round_b'],
		['forest/tree_round_b']
	],
	/** Along roads (`streetTrees` of config.json says which those are) */
	streetTrees: ['forest/street_tree'],
	shrubs: ['forest/shrub_wild'],
	/** On the banks of streams and ditches */
	taros: ['forest/giant_taro'],
	/** Between town houses; a name twice comes up twice as often */
	weeds: ['forest/weed_flower', 'forest/weed_flower', 'forest/fern_clump'],
	pots: ['pots/pot_clay', 'pots/pot_plastic', 'pots/foam_box'],
	/** What is grown, by the names the map tiles have it under. Far palms and acacias are pictures (flatPlants.ts): made anew when these change */
	farm: {
		betelPalm: ['farm/betel_palm'],
		rice: ['farm/rice_patch'],
		acacia: ['farm/acacia'],
		banana: ['farm/banana']
	},
	/** What covers the slopes beside roads (three/bank.ts), by its names in partmoor's `bankRules`. All but shrubs, ferns and silvergrass lie in bank/ */
	bank: {
		plants: ['bank_grass_a', 'bank_grass_b', 'bank_grass_c', 'bank_sweep', 'shrub_wild', 'fern_clump', 'weed_flower', 'silvergrass'],
		stones: ['bank_boulder', 'bank_slab', 'bank_shard'],
		/** Rock that lies on the slope like a cloth, where it is too steep for the others (three/bankFaces.ts) */
		faces: ['bank_face_a', 'bank_face_b']
	}
};

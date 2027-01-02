/**
 * The names and the sharing follow the table of #457.
 * Every material the ground is drawn with, for ?debug (#458): its name, the pictures the shaders
 * read for it, and the rules that lay it. No three.js here, so that it can be tested.
 * Change `materials.ts` or a handler that lays ground, and change the line here.
 */
import {ProjectedTextures as T} from "../../lib/tile-processing/tile3d/textures";
import {ProjectedLayers} from "../surfaces/pictureLayers";

/** The ground that is drawn under everything, as `createTerrain` tells it apart. The index is that of its highlight */
export const TerrainKinds = ['natural', 'band', 'apron', 'steep', 'forest'] as const;
export type TerrainKind = typeof TerrainKinds[number];

/** What it is like near the camera (#1420): which recipe of closeGround.ts, and which of its `looks` in "closeGround" of config.json */
export type CloseRecipe = 'soil' | 'asphalt' | 'paving' | 'gravel' | 'ballast' | 'field' | 'track' | 'sand' | 'woodland' | 'concrete';

export interface GroundMaterial {
	name: string;
	/** Ids of `ProjectedTextures` drawn with it */
	ids: number[];
	terrain: TerrainKind[];
	/** Names in resources.json */
	textures: string[];
	/** Where it is laid */
	places: string[];
	/** look: one for all, or one for each of its ids */
	close?: {recipe: CloseRecipe; look: string | Record<number, string>};
}

/** The three pictures of a texture id in the list of the engine */
const pictures = (id: number): string[] => ProjectedLayers.slice((id - 1) * 3, id * 3);

const own = (name: string, id: number, places: string[], close?: GroundMaterial['close']): GroundMaterial =>
	({name, ids: [id], terrain: [], textures: pictures(id), places, ...(close && {close})});

/** Asphalt has no picture of its own colour: `getRoad` mixes it, with the stones of the gravel */
const Stones = ['gravelDiffuse', 'gravelNormal'];

export const GroundMaterials: GroundMaterial[] = [
	{
		name: '柏油', ids: [T.Asphalt, T.AsphaltRoad, T.AsphaltUnmarkedRoad], terrain: [], textures: Stones,
		places: ['highway=* 的柏油馬路和路口', 'parking 停車場', '柏油步道、跑道', '顏色寫在程式裡，顆粒和凹凸用碎石貼圖'],
		close: {recipe: 'asphalt', look: {[T.Asphalt]: 'yard', [T.AsphaltRoad]: 'street', [T.AsphaltUnmarkedRoad]: 'alley'}}
	},
	{
		name: '水泥', ids: [T.Concrete], terrain: ['apron'],
		textures: ['concreteDiffuse', 'concreteNormal', 'concreteMask'],
		places: ['房子前的水泥地', '長出來房子的地坪', '路緣石', 'surface=concrete 的鋪面和步道', '房子周圍的底層地面（只取明暗）'],
		// also over the apron and the gravel strip of the ground under everything (`createTerrain`, #1464)
		close: {recipe: 'concrete', look: 'yard'}
	},
	{
		name: '水泥路', ids: [T.ConcreteRoad, T.ConcreteUnmarkedRoad], terrain: [],
		textures: ['concreteUnmarkedRoadDiffuse', ...Stones], places: ['surface=concrete 的馬路']
	},
	own('路磚', T.Pavement, ['大路旁照規則鋪的人行道', 'OSM 步道和行人區（沒寫材質的）', '碼頭、橋面、停機坪底', 'surface=paving_stones 的鋪面、步道和車道'], {recipe: 'paving', look: 'pavement'}),
	own('石塊路', T.Cobblestone, ['surface=sett／cobblestone 的車道，和石塊材質的路口'], {recipe: 'paving', look: 'cobblestone'}),
	own('水泥路口', T.ConcreteIntersection, ['水泥材質的路口']),
	{
		name: '水', ids: [T.Water, T.Shore], terrain: [], textures: [], places: ['河、湖、海、池塘和岸邊；沒有貼圖檔，波紋由 partmoor 算']
	},
	{name: '路面白漆', ids: [T.RoadPaint], terrain: [], textures: [], places: ['斑馬線、停止線、停車格；沒有貼圖，程式畫']},
	{name: '路面紅漆', ids: [T.RedPaint], terrain: [], textures: [], places: ['路緣紅線，台北有路緣石的漆在石頭上；沒有貼圖，程式畫']},
	{name: '路面黃漆', ids: [T.YellowPaint], terrain: [], textures: [], places: ['路緣黃線，只有台北有圖資；沒有貼圖，程式畫']},
	own('修剪草皮', T.ManicuredGrass, ['公園、草坪類用地', '分隔島的草']),
	own('花園', T.Garden, ['leisure=garden']),
	own('工地土', T.Soil, ['construction、brownfield、蓋到一半的房子'], {recipe: 'soil', look: 'site'}),
	own('草地', T.Grass, ['landuse=grass 等草地']),
	own('岩石地', T.Rock, ['natural=bare_rock 等']),
	own('沙地', T.Sand, ['沙灘、沙地'], {recipe: 'sand', look: 'sand'}),
	own('灌木叢地面', T.ForestFloor, ['scrub 灌木叢'], {recipe: 'woodland', look: 'scrub'}),
	own('農田（甲）', T.Farmland0, ['農地，三種隨機挑一'], {recipe: 'field', look: 'farmland0'}),
	own('農田（乙）', T.Farmland1, ['農地，三種隨機挑一'], {recipe: 'field', look: 'farmland1'}),
	own('農田（丙）', T.Farmland2, ['農地，三種隨機挑一'], {recipe: 'field', look: 'farmland2'}),
	own('足球場', T.FootballPitch, ['足球場']),
	own('籃球場', T.BasketballPitch, ['籃球場']),
	own('網球場', T.TennisCourt, ['網球場']),
	own('一般球場', T.GenericPitch, ['其他運動場']),
	own('直升機坪', T.Helipad, ['直升機坪']),
	own('自行車道', T.Cycleway, ['highway=cycleway']),
	own('鐵道道碴', T.Railway, ['鐵路路基'], {recipe: 'ballast', look: 'railway'}),
	own('鐵軌枕木', T.RailwayTop, ['鐵路上層']),
	own('鋼軌', T.Rail, ['鐵路、輕軌的軌']),
	own('木棧道', T.WoodRoad, ['木頭材質的步道和路']),
	own('泥土路', T.DirtRoad, ['dirt 材質的路'], {recipe: 'soil', look: 'dirtRoad'}),
	own('沙土路', T.SandRoad, ['sand 材質的路'], {recipe: 'track', look: 'sandRoad'}),
	own('碎石', T.Gravel, ['鋪碎石的地方'], {recipe: 'gravel', look: 'gravel'}),
	own('碼頭水泥', T.QuayConcrete, ['港口的碼頭和港區地面（圖磚的 harbour 層，quays.ts）', '碼頭邊的直牆和緣石', '水漬、磨白、縫是 partmoor concrete 畫的（harbourConcrete.ts）']),
	own('堤頂水泥', T.BreakwaterConcrete, ['防波堤的堤頂，和走在上面的車道、步道']),
	own('海堤', T.SeaWall, ['wall=seawall 的海堤；黑水痕、青苔、模板線是 partmoor concrete 畫的']),
	own('水溝蓋', T.DrainGrate, ['馬路邊的水溝蓋：水泥蓋板、單片格柵、整條格柵在同一張圖，哪裡鋪哪種由 mapmoor 決定（drainCovers）']),
	own('人孔蓋', T.Manhole, ['馬路上的人孔蓋']),
	own('樹籬', T.Hedge, ['分隔島和圍籬的樹籬']),
	own('木圍籬', T.WoodFence, ['木圍籬']),
	own('水泥圍籬', T.ConcreteFence, ['水泥圍籬']),
	own('鐵絲網', T.ChainLinkFence, ['鐵絲網圍籬']),
	own('金屬欄杆', T.MetalFence, ['金屬欄杆']),
	own('石牆', T.StoneWall, ['石牆']),
	own('水泥牆', T.ConcreteWall, ['水泥牆']),
	{
		name: '底層地面（土和草）', ids: [], terrain: ['natural'],
		textures: ['weedySoilDiffuse', 'weedySoilNormal', 'weedsDiffuse', 'genericTerrainNormal'],
		places: ['沒有別的東西蓋住的地面：乾濕泥土和草的自然混色（底層地面）', '富士山遠景高海拔的火山岩屑和裸岩（沿用土的貼圖）'],
		close: {recipe: 'soil', look: 'natural'}
	},
	{
		name: '底層地面（土和碎石帶）', ids: [], terrain: ['band'], textures: ['weedySoilDiffuse', 'weedySoilNormal', 'gravelDiffuse'],
		places: ['水泥地和野地之間的過渡：裸土與少量碎石（底層地面）']
	},
	{
		name: '陡坡岩壁', ids: [], terrain: ['steep'],
		textures: ['cliffRockDiffuse', 'rockLayeredDiffuse', 'concreteDiffuse', 'weedsDiffuse'],
		places: ['很陡的坡（底層地面）；路邊的切坡會加水泥格框']
	},
	{
		name: '樹林地面', ids: [], terrain: ['forest'], textures: ['forestFloorDiffuse'],
		places: ['有樹林的山坡（底層地面）', '富士山遠景林帶依坡度及高度過渡至火山岩屑'],
		close: {recipe: 'woodland', look: 'forest'}
	}
];

export function findByTextureId(id: number): GroundMaterial | null {
	// A fringe is its area with 128 added, see `FringeFlag`
	const base = id >= 128 && id !== T.Shore ? id - 128 : id;

	return GroundMaterials.find(material => material.ids.includes(base)) ?? null;
}

export const findByTerrain = (kind: TerrainKind): GroundMaterial => GroundMaterials.find(m => m.terrain.includes(kind));

export interface TextureUse {
	texture: string;
	/** The other materials that read the same file */
	others: string[];
}

export const getTextureUses = (material: GroundMaterial): TextureUse[] => material.textures.map(texture => ({
	texture, others: GroundMaterials.filter(m => m !== material && m.textures.includes(texture)).map(m => m.name)
}));

import * as THREE from 'three/webgpu';
import {
	attribute, cameraViewMatrix, cos, dFdx, dFdy, Discard, float, floor, Fn, fract, fwidth, If, int, ivec2, mat3, max, min, mix, mod,
	normalMap, positionGeometry, positionView, property, renderGroup, screenCoordinate, select, sin, smoothstep, sqrt, step, texture, textureLoad,
	uniform, uniformArray, uv, varying, varyingProperty, vec2, vec3, vec4
} from 'three/tsl';
import Config from "~/app/Config";
import GroundHeights from "~/app/three/GroundHeights";
import BuiltUpLand from "~/app/three/BuiltUpLand";
import PictureArray from "~/app/three/PictureArray";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {FringeFlag} from "~/app/three/projectedRuns";
import {Nobody} from "~/app/three/vertexPacking";
import {RingCells} from "~/app/three/ringGrid";
import {
	getGroundPlace, groundHash, groundNoise, groundTexture, groundYard, paintLine, toLinear
} from "~/app/three/groundNodes";
import {getSteepGround} from './steepGround';
import {getRoadWear, TarColor} from './roadWear';
import {getHouseSeed, getWallWear} from './wallWear';
import {getArcadeLight, getRoomDice, getRoomLight, getSignalGlow, getSignGlow, isRoomLit} from './nightGlow';
import {GlassOffset, TiledOffset} from "~/app/objects/models/HouseModels";
import {ForestLand, getForestLand, getHold, guessWood, toRoom} from "~/app/three/forestLand";

/** Size of the pictures in the fringe of an area, which has no UV for them. Meters */
const FringeMeters = 20;

/** How much of the dirt of a bare side wall the walls of drawn buildings get, 0 to 1 */
const DrawnWallWear = 0.45;
/** Meters added to their height: where their foot is they do not know, and it gets no dirt of its own */
const GroundedWear = 100;
/** The paint of signs fades in the sun: what is left of their color, 0 to 1 */
const SignColor = [0.66, 0.92];

/** What changes from frame to frame. Places are in meters from the pivot, see ThreeRenderSystem */
export interface ViewUniforms {
	camera: any;
	/** From the pivot to where the patterns on the ground start */
	patternOffset: any;
	/** North-west corner of the map of tiles in `BuiltUpLand` */
	mapCorner: any;
	time: any;
	windowLight: any;
	/** 0 leaves out the dirt on the buildings drawn from the map, on the lightest picture */
	wallWear: any;
	/** 0 when the power is cut: no sign and no traffic light burns */
	power: any;
	/** Rain on the streets, 0..1. Nothing sets it yet */
	wetness: any;
	/** Points to the sun */
	sun: any;
	ringOrigins: any;
	/** For each tile, by its number: where it stands (x, z), its ring of the ground, and the views that see it, a bit for each */
	tiles: any;
	/** The bit of what is being drawn right now: 1 is the picture, 2, 4 and 8 are the shadow maps */
	viewBit: any;
}

export function createViewUniforms(ringCount: number): ViewUniforms {
	return {
		// Shared by all that is drawn in one go: written once, and not again for every mesh
		camera: uniform(new THREE.Vector2()).setGroup(renderGroup),
		patternOffset: uniform(new THREE.Vector2()).setGroup(renderGroup),
		mapCorner: uniform(new THREE.Vector2()).setGroup(renderGroup),
		time: uniform(0).setGroup(renderGroup),
		windowLight: uniform(0).setGroup(renderGroup),
		wallWear: uniform(1).setGroup(renderGroup),
		power: uniform(1).setGroup(renderGroup),
		wetness: uniform(0).setGroup(renderGroup),
		sun: uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup),
		ringOrigins: uniformArray(Array.from({length: ringCount}, () => new THREE.Vector2()), 'vec2').setGroup(renderGroup),
		tiles: uniformArray(Array.from({length: Nobody + 1}, () => new THREE.Vector4()), 'vec4').setGroup(renderGroup),
		viewBit: uniform(1).setGroup(renderGroup)
	};
}

interface Surface {
	/** sRGB */
	color: any;
	roughness: any;
	/** Points up the slope, in the world */
	normal: any;
	glow?: any;
	/** Lies over it, already in linear color */
	forest?: ForestLand;
}

/** One function gives all of a surface, so that nothing is sampled twice */
function setSurface(material: any, getSurface: () => Surface): void {
	const roughness = property('float');
	const normal = property('vec3');

	material.colorNode = Fn(() => {
		const surface = getSurface();

		roughness.assign(surface.roughness);
		normal.assign(surface.normal);

		if (surface.forest) {
			const {color, amount, normal: forestNormal} = surface.forest;

			normal.assign(mix(normal, forestNormal, amount).normalize());

			return vec4(mix(toLinear(surface.color), color, amount), 1);
		}

		return vec4(toLinear(surface.color), 1);
	})();
	material.roughnessNode = roughness;
	material.metalnessNode = float(0);
	material.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize();
}

/** The normal of a picture that lies on the ground, turned with the slope */
const tilt = (ground: any, picture: any): any =>
	vec3(ground.x.add(picture.x), ground.y, ground.z.add(picture.y)).normalize();

const tableNode = (table: number[][]): any =>
	uniformArray(table.map(row => new THREE.Vector4(row[0], row[1] ?? 0, row[2] ?? 0, row[3] ?? 0)), 'vec4');

/** Height and slope of the ground */
export class GroundShape {
	private readonly cells: any;

	public constructor(private readonly heights: GroundHeights, private readonly view: ViewUniforms) {
		this.cells = uniformArray(heights.cellSizes, 'float');
	}

	/** x, z in meters from the pivot, then the height */
	public getCorner(corner: any, ring: any): {xz: any; shape: any} {
		const cell = this.cells.element(ring);
		const xz = this.view.ringOrigins.element(ring).add(vec2(corner).mul(cell)).toVar();
		const texel = textureLoad(this.heights.texture, corner).depth(ring).toVar();
		// Towards the edge a ring takes the shape of the next one, so there is no step between them
		const away = xz.sub(this.view.camera).abs();
		const part = max(away.x, away.y).div(cell.mul(RingCells / 2)).mul(2).sub(1);
		const morph = smoothstep(0, 1, part.sub(0.1).mul(1.25));

		return {xz, shape: vec3(mix(texel.x, texel.y, morph), texel.zw).toVar()};
	}

	/** Height and slope between the corners, on the very triangles the ground is drawn with */
	public getAt(xz: any, tileRing: any): any {
		const ring = int(tileRing).toVar();
		const place = xz.sub(this.view.ringOrigins.element(ring)).div(this.cells.element(ring)).toVar();

		If(place.x.lessThan(0).or(place.y.lessThan(0)).or(place.x.greaterThan(RingCells)).or(place.y.greaterThan(RingCells)), () => {
			ring.addAssign(1);
			place.assign(xz.sub(this.view.ringOrigins.element(ring)).div(this.cells.element(ring)));
		});

		const cell = floor(place).clamp(0, RingCells - 1).toVar();
		const local = place.sub(cell).toVar();
		const a = vec2(0).toVar();
		const b = vec2(1, 0).toVar();
		const c = vec2(0, 1).toVar();

		If(mod(cell.x.add(cell.y), 2).lessThan(0.5), () => {
			If(local.x.greaterThan(local.y), () => {
				a.assign(vec2(1, 0));
				b.assign(vec2(0, 0));
				c.assign(vec2(1, 1));
				local.x.assign(local.x.oneMinus());
			}).Else(() => {
				a.assign(vec2(0, 1));
				b.assign(vec2(1, 1));
				c.assign(vec2(0, 0));
				local.y.assign(local.y.oneMinus());
			});
		}).Else(() => {
			If(local.x.add(local.y).greaterThan(1), () => {
				a.assign(vec2(1, 1));
				b.assign(vec2(0, 1));
				c.assign(vec2(1, 0));
				local.assign(local.oneMinus());
			});
		});

		const shapeA = this.getCorner(ivec2(cell.add(a)), ring).shape;
		const shapeB = this.getCorner(ivec2(cell.add(b)), ring).shape;
		const shapeC = this.getCorner(ivec2(cell.add(c)), ring).shape;

		return shapeA.add(shapeB.sub(shapeA).mul(local.x)).add(shapeC.sub(shapeA).mul(local.y)).toVar();
	}
}

const slopeToNormal = (slope: any): any => vec3(slope.x.negate(), 1, slope.y.negate()).normalize();

export interface MapPictures {
	houses: PictureArray;
	ground: PictureArray;
	land: PictureArray;
	grass: PictureArray;
	trees: PictureArray;
	water: any;
}

export default class MapMaterials {
	public readonly terrain: any;
	public readonly house: any;
	/** Townhouses put together from parts */
	public readonly townhouse: any;
	public readonly sign: any;
	public readonly signal: any;
	public readonly surface: any;
	public readonly road: any;
	public readonly water: any;
	public readonly paint: any;
	public readonly fence: any;
	public readonly tree: any;
	public readonly wire: any;
	/** For what lies or stands on the ground: height and slope at a place */
	public readonly shape: GroundShape;
	private readonly groundTable: any;

	public constructor(
		private readonly view: ViewUniforms,
		private readonly pictures: MapPictures,
		heights: GroundHeights,
		private readonly builtUp: BuiltUpLand,
		private readonly palette: any
	) {
		this.shape = new GroundShape(heights, view);
		this.groundTable = tableNode(pictures.ground.table);
		this.terrain = this.createTerrain();
		this.house = this.createHouse();
		this.townhouse = this.createInstance(undefined, 'townhouse');
		this.sign = this.createInstance(undefined, 'sign');
		this.signal = this.createInstance(undefined, 'signal');
		this.surface = this.createOnGround('surface');
		this.road = this.createOnGround('road');
		this.water = this.createOnGround('water');
		this.paint = this.createOnGround('paint');
		this.fence = this.createOnGround('fence');
		this.tree = this.createTree();
		this.wire = this.createWire();
	}

	private createTerrain(): any {
		const {view, pictures: {land, grass}, builtUp} = this;
		const material = new THREE.MeshStandardNodeMaterial();
		const vSlope = varyingProperty('vec2', 'vSlope');
		const vPlace = varyingProperty('vec2', 'vPlace');
		const vHeight = varyingProperty('float', 'vHeight');

		material.positionNode = Fn(() => {
			const corner = positionGeometry.toVar();
			const {xz, shape} = this.shape.getCorner(ivec2(corner.xz), int(corner.y));

			vSlope.assign(shape.yz);
			vPlace.assign(xz);
			vHeight.assign(shape.x);

			return vec3(xz.x, shape.x, xz.y);
		})();


		setSurface(material, () => {
			const ground = getGroundPlace(vPlace.add(view.patternOffset).toVar());
			const {at} = ground;
			const tile = vec2(vPlace.y.sub(view.mapCorner.y), view.mapCorner.x.sub(vPlace.x)).div(Config.TileSize).toVar();
			const inMap = tile.x.greaterThanEqual(0).and(tile.y.greaterThanEqual(0))
				.and(tile.x.lessThan(Config.TerrainMaskResolution)).and(tile.y.lessThan(Config.TerrainMaskResolution));
			const slot = textureLoad(builtUp.map, ivec2(tile.clamp(0, Config.TerrainMaskResolution - 1))).x.mul(255).round();
			const inTile = fract(tile);
			const isLoaded = inMap.and(slot.lessThan(254)).toVar();
			const landUse = texture(builtUp.texture, vec2(inTile.x, inTile.y.oneMinus()).mul(builtUp.uvScale).add(builtUp.uvOffset))
				.depth(int(slot)).level(0).xy.toVar();
			const room = select(isLoaded, toRoom(landUse.y), guessWood(vSlope, vHeight, at)).toVar();
			const usage = select(isLoaded, landUse.x, 0).toVar();

			// One earth everywhere, as in terrain.frag: grass and trodden patches only tint it. The pictures give light and dark
			const luminance = (picture: any): any => picture.rgb.dot(vec3(0.3, 0.6, 0.1));
			// Sampled through noise, so the pictures do not lie in a grid
			const bent = at.add(vec2(groundNoise(at.div(27).add(3)), groundNoise(at.div(48).add(9))).mul(5)).toVar();
			const bentGround = {...ground, at: vec2(bent.y, bent.x), dx: ground.dx.yx, dy: ground.dy.yx};
			const near = smoothstep(0.08, 0.6, ground.pixel).oneMinus().toVar();

			const grain = mix(1, luminance(groundTexture(land.texture, 2, ground, 2.7)).div(0.35), near.mul(0.7).add(0.15));
			const coarse = luminance(groundTexture(land.texture, 2, bentGround, 14)).div(0.35).toVar();
			const light = grain.mul(mix(1, coarse, 0.35)).toVar();
			const patchy = groundNoise(bent.div(11)).mul(0.55).add(groundNoise(bent.div(3.7).add(40)).mul(0.3))
				.add(groundNoise(at.div(1.1).add(80)).mul(0.15));
			const straw = smoothstep(0.25, 0.75, groundNoise(bent.div(29).add(17)));
			const trodden = smoothstep(
				0.35, 0.8, groundNoise(bent.div(16).add(61)).mul(0.7).add(groundNoise(at.div(2.3).add(12)).mul(0.3))
			).toVar();
			const blade = mix(1, luminance(groundTexture(land.texture, 4, ground, 2)).div(0.3), near.mul(0.55));
			const earth = mix(vec3(0.47, 0.39, 0.28), vec3(0.54, 0.46, 0.33), trodden).mul(light).toVar();
			const green = mix(vec3(0.38, 0.41, 0.23), vec3(0.53, 0.48, 0.28), straw).mul(blade).mul(mix(1, coarse, 0.3));
			const cover = smoothstep(0.25, 0.75, patchy).mul(trodden.mul(-0.6).add(1)).mul(0.85).toVar();

			const color = mix(earth, green, cover).mul(groundNoise(bent.div(43).add(5)).mul(0.2).add(0.9)).toVar();
			// Once each: nobody sees bumps repeat
			const soilBump = texture(land.texture, at.div(2.7)).depth(3).xyz;
			const bump = mix(soilBump, texture(grass.texture, at.div(4)).depth(1).xyz, cover).toVar();

			// Around houses and beside roads: concrete, then a wide way through bare earth and gravel to the land
			If(usage.greaterThan(0), () => {
				const ragged = groundNoise(at.div(2.9).add(23)).sub(0.5).mul(0.3).add(groundNoise(at.div(0.8).add(70)).sub(0.5).mul(0.14));
				const reach = usage.add(ragged.mul(smoothstep(0.85, 1, usage).oneMinus())).toVar();
				const stony = smoothstep(0.02, 0.55, reach)
					.mul(smoothstep(0.3, 0.75, groundNoise(at.div(1.7).add(33)).mul(0.6).add(reach.mul(0.4))));
				const gravel = vec3(0.53, 0.48, 0.39).mul(mix(1, luminance(groundTexture(land.texture, 6, ground, 2.2)).div(0.38), near));

				color.assign(mix(color, earth, smoothstep(0, 0.6, reach).mul(0.7)));
				color.assign(mix(color, gravel, stony.mul(0.75)));

				// Stains and joints between the slabs, weeds in them
				const yard = groundYard(at, float(0.5), ground.pixel);
				const slab = vec3(luminance(groundTexture(land.texture, 0, ground, 3)));
				const concrete = mix(vec3(0.53, 0.5, 0.43), slab, 0.25).mul(mix(1, yard.z, 0.6))
					.mul(groundNoise(bent.div(6)).mul(0.14).add(0.93));
				const laid = smoothstep(0.45, 0.8, reach).toVar();

				color.assign(mix(color, concrete, laid));
				bump.assign(mix(bump, vec3(0.5, 0.5, 1), laid));
			});

			const steep = getSteepGround(land.texture, vPlace.add(view.patternOffset), vHeight, vSlope, usage.clamp(0, 1));

			color.assign(mix(color, steep.color, steep.amount));
			bump.assign(mix(bump, vec3(0.5, 0.5, 1), steep.amount));

			const forest = getForestLand({
				land: land.texture, room, ground, position: vec3(vPlace.x, vHeight, vPlace.y), up: slopeToNormal(vSlope), sun: view.sun
			});

			// No wood on a wall, and none on a cliff
			forest.amount = forest.amount.mul(steep.amount.mul(steep.wall).oneMinus()).mul(getHold(vSlope.length()));

			return {
				color,
				roughness: float(0.9),
				normal: tilt(slopeToNormal(vSlope), bump.xy.mul(2).sub(1)),
				forest
			};
		});

		return material;
	}

	private createHouse(): any {
		const {view, pictures: {houses}} = this;
		const material = new THREE.MeshStandardNodeMaterial();
		const packed = attribute('normalId', 'vec4');
		const paint = attribute('paint', 'vec4');
		const place = uv();
		const layers = tableNode(houses.table).element(int(varying(packed.w).mul(255).round())).toVar();
		const picture = (layer: any): any => texture(houses.texture, place).depth(int(layer.round()));
		const mask = picture(layers.z).toVar();
		const tileAt = this.getTile(paint.w);

		// A building that is drawn open stands somewhere else: its solid self shrinks to a point
		material.positionNode = Fn(() => {
			const tile = this.getTile(paint.w);

			return select(tile.isSeen, positionGeometry.add(vec3(tile.place.x, 0, tile.place.y)), vec3(0));
		})();
		material.colorNode = Fn(() => {
			const color = picture(layers.x).rgb.mul(mix(vec3(1), varying(paint.xyz), mask.z)).toVar();
			const outward = varying(packed.xyz.mul(255).sub(128).div(127));
			const at = varying(positionGeometry.add(vec3(tileAt.place.x.add(view.patternOffset.x), 0, tileAt.place.y.add(view.patternOffset.y))));
			const pixel = fwidth(at).length().toVar();

			// The same rain as on the townhouses between them, but not on the glass, and not where a pixel holds a whole floor
			If(view.wallWear.greaterThan(0).and(outward.y.abs().lessThan(0.5)).and(mask.x.greaterThan(0.4)).and(pixel.lessThan(1.5)), () => {
				const wall = vec2(at.x.mul(outward.z.negate()).add(at.z.mul(outward.x)), at.y);
				const wear = getWallWear(wall.add(vec2(0, GroundedWear)), float(0.5), float(DrawnWallWear), pixel);

				color.mulAssign(mix(wear, vec3(0.96), smoothstep(0.5, 1.5, pixel)));
			});

			return vec4(toLinear(color), 1);
		})();
		material.roughnessNode = mask.x;
		material.metalnessNode = mask.y;
		material.normalNode = normalMap(picture(layers.y).xyz);
		material.emissiveNode = Fn(() => {
			const glow = vec3(0).toVar();
			const dx = dFdx(place).toVar();
			const dy = dFdy(place).toVar();

			If(view.windowLight.greaterThan(0), () => {
				const window = vec2(floor(place.x.add(floor(place.y).mul(3)).mul(0.25)), floor(place.y));
				const noise = groundHash(window.add(500)).toVar();

				glow.assign(texture(houses.texture, place).depth(int(layers.w.round())).grad(dx, dy).rgb
					.mul(getRoomLight(noise)).mul(isRoomLit(noise, view.windowLight.mul(view.power))));
			});

			return glow;
		})();

		return material;
	}

	/** Where a tile stands, from its number (0 to 1, as a byte arrives), and whether this view sees it. See `TilePages` */
	private getTile(slot: any): {place: any; ring: any; isSeen: any} {
		const entry = this.view.tiles.element(int(slot.mul(255).round())).toVar();

		return {place: entry.xy, ring: int(entry.z.round()), isSeen: mod(floor(entry.w.div(this.view.viewBit)), 2).greaterThan(0.5)};
	}

	/** Flat things that take their height from the ground, and the fences that stand on it */
	private createOnGround(kind: 'surface' | 'road' | 'water' | 'paint' | 'fence'): any {
		const {view} = this;
		const isFence = kind === 'fence';
		const material = new THREE.MeshStandardNodeMaterial({
			side: isFence ? THREE.DoubleSide : THREE.FrontSide,
			depthWrite: isFence,
			polygonOffset: !isFence,
			polygonOffsetFactor: -1,
			polygonOffsetUnits: -2
		});
		const packed = attribute('normalId', 'vec4');
		const vSlope = varyingProperty('vec2', 'vSlope');
		const vPlace = varyingProperty('vec2', 'vPlace');

		material.positionNode = Fn(() => {
			const tile = this.getTile(packed.y);
			const position = vec3(0).toVar();

			// Nothing is worked out for tiles that this view does not see
			If(tile.isSeen.and(tile.ring.greaterThanEqual(0)), () => {
				const xz = positionGeometry.xz.add(tile.place).toVar();
				const shape = this.shape.getAt(xz, tile.ring);

				vSlope.assign(shape.yz);
				vPlace.assign(xz);
				position.assign(vec3(xz.x, positionGeometry.y.add(shape.x), xz.y));
			});

			return position;
		})();

		const flat = packed.xz.mul(255).sub(128).div(127);
		// y is not stored, see `packGround`
		const vNormal = varying(vec3(flat.x, sqrt(flat.dot(flat).oneMinus().max(0)), flat.y));
		const id = varying(packed.w).mul(255).round();

		if (isFence) {
			material.maskNode = this.getGroundPicture(id).color.a.greaterThan(0.5);
		}

		setSurface(material, () => {
			const up = slopeToNormal(vSlope).toVar();
			const at = vPlace.add(view.patternOffset).toVar();

			switch (kind) {
				case 'road':
					return this.getRoad(at, id, up);
				case 'water':
					return this.getWater(at, id, up);
				case 'paint':
					return this.getPaint(at, up);
			}

			const place = getGroundPlace(at);
			const isFringe = id.greaterThan(FringeFlag - 0.5).toVar();
			const picture = this.getGroundPicture(
				select(isFringe, id.sub(FringeFlag), id), select(isFringe, at.div(FringeMeters), uv())
			);

			if (isFence) {
				return {
					color: picture.color.rgb,
					roughness: picture.mask.x,
					normal: select(vNormal.y.greaterThan(0.99), up, vNormal.normalize())
				};
			}

			Discard(isFringe.and(this.isOutsideFringe(at)));

			// Leaves and wire are thinner than a pixel: more or fewer pixels instead of a hard edge
			Discard(picture.color.a.lessThan(fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233))).mul(43758.5453)).clamp(0.02, 0.98)));

			const color = picture.color.rgb.toVar();

			// Concrete before houses: slabs with joints, stains and weeds, as the ground around it (createTerrain)
			If(id.equal(ProjectedTextures.Concrete), () => {
				const yard = groundYard(at, float(0.5), place.pixel);

				color.mulAssign(yard.z.mul(groundNoise(at.div(6)).mul(0.16).add(0.86)));
			});

			return {
				color,
				roughness: picture.mask.x,
				normal: tilt(up, picture.normal.xy)
			};
		});

		return material;
	}

	/** The edge of an area: U runs across it. Ragged patches, fewer towards the outside and the inside */
	private isOutsideFringe(at: any): any {
		const patches = groundNoise(at.div(2.6).add(31)).mul(0.55).add(groundNoise(at.div(0.9).add(5)).mul(0.3))
			.add(groundNoise(at.div(0.3)).mul(0.15));

		return uv().x.mul(2).sub(1).abs().greaterThan(smoothstep(0.22, 0.78, patches));
	}

	private getGroundPicture(id: any, place: any = uv()): {color: any; normal: any; mask: any; layers: any} {
		const {ground} = this.pictures;
		const layers = this.groundTable.element(int(id).sub(1).clamp(0, ground.table.length - 1)).toVar();
		const read = (layer: any): any => texture(ground.texture, place).depth(int(layer.round())).toVar();

		return {color: read(layers.x), normal: read(layers.y).xyz.mul(2).sub(1), mask: read(layers.z), layers};
	}

	/** `wearRoad` of projected.frag: asphalt of small stones, crisp lines, dust at the very edge. How it ages: roadWear.ts */
	private getRoad(at: any, id: any, up: any): Surface {
		const {ground: pictures} = this.pictures;
		const {wetness} = this.view;
		const {Asphalt, AsphaltRoad, AsphaltUnmarkedRoad, ConcreteRoad, Gravel} = ProjectedTextures;
		const [gravelLayer, gravelNormalLayer] = pictures.table[Gravel - 1];
		const lanesAcross = 8;
		const laneMeters = 3;
		const width = lanesAcross * laneMeters;

		const ground = getGroundPlace(at);
		const place = uv();
		const isFringe = id.greaterThan(FringeFlag - 0.5).toVar();
		const isAsphalt = id.lessThan(AsphaltUnmarkedRoad + 0.5).or(isFringe);
		const isMarked = id.equal(AsphaltRoad).or(id.equal(ConcreteRoad));
		const isArea = id.equal(Asphalt).or(isFringe);

		Discard(isFringe.and(this.isOutsideFringe(at)));

		const sidePixel = fwidth(place.x).mul(width).toVar();
		const bareLayer = this.groundTable.element(int(select(isMarked, id, id.sub(1)).clamp(0, pictures.table.length - 1))).x;
		const concrete = texture(pictures.texture, place).depth(int(bareLayer.round())).rgb;
		const big = groundNoise(at.div(17)).mul(0.55).add(groundNoise(at.div(5.3).add(40)).mul(0.3))
			.add(groundNoise(at.div(1.4).add(80)).mul(0.15)).toVar();
		const fine = groundNoise(at.div(1.9).add(9)).mul(0.6).add(groundNoise(at.div(0.45).add(70)).mul(0.4)).toVar();
		const stones = groundTexture(pictures.texture, gravelLayer, ground, 0.8).rgb;
		const stoneBump = groundTexture(pictures.texture, gravelNormalLayer, ground, 0.8).xy.mul(2).sub(1);
		const stone = select(isAsphalt, stones.dot(vec3(0.3, 0.6, 0.1)).sub(0.386).mul(3.5).add(0.5).clamp(0, 1), 0.5).toVar();
		const asphalt = vec3(0.3, 0.3, 0.295).mul(mix(0.9, 1.1, smoothstep(0.25, 0.75, big)))
			.mul(mix(0.96, 1.04, fine)).mul(mix(0.62, 1.38, stone));
		const color = select(isAsphalt, asphalt, concrete).toVar();
		const roughness = float(0.9).toVar();
		const bump = float(1).toVar();

		If(isArea.not(), () => {
			// The whole number in front of the U says how many lanes there are, see getRoadUV
			const code = floor(place.x.div(3)).toVar();
			const lanes = mod(code, 81);
			const forward = mod(lanes, 9).toVar();
			const backward = floor(lanes.div(9)).toVar();
			const left = float(0.5).sub(forward.div(lanesAcross)).toVar();
			const right = float(0.5).add(backward.div(lanesAcross));
			const across = place.x.sub(code.mul(3)).sub(1).toVar();
			const edge = across.sub(left).min(right.sub(across)).mul(width).toVar();
			const road = vec2(across.sub(left).mul(width), place.y.mul(12)).toVar();

			If(isAsphalt, () => {
				const seed = mod(floor(code.div(81)), 8);
				const busy = select(isMarked.and(code.lessThan(81 * 8)), 1, 0);
				const wear = getRoadWear({road, edge, seed, busy, laneMeters, pixel: ground.pixel});
				// Wheels and repairs leave less of the stones to see
				const smooth = wear.track.mul(0.35).add(wear.repair.mul(0.3)).toVar();
				// Rain stands in the tracks first
				const water = smoothstep(0, 0.35, wetness.sub(wear.track.mul(0.5).add(0.15).oneMinus().mul(0.65))).toVar();

				color.assign(mix(color, vec3(0.3, 0.3, 0.295), smooth).mul(wear.tone));
				color.mulAssign(wear.crack.mul(0.62).oneMinus());
				color.assign(mix(color, TarColor, wear.tar.mul(0.82)));
				color.mulAssign(wetness.mul(0.4).oneMinus());
				roughness.assign(mix(wear.track.mul(-0.2).add(0.9), 0.5, wear.tar));
				roughness.assign(mix(roughness, 0.08, water));
				bump.assign(mix(smooth.oneMinus(), 0, max(wear.tar.mul(0.8), water)));
			});

			If(isMarked, () => {
				const middle = across.sub(0.5).mul(width).toVar();
				// The seed counts to 8, streets without a line in the middle add 8 to it
				const isDivided = code.lessThan(81 * 8);
				const isTwoWay = isDivided.and(forward.greaterThan(0)).and(backward.greaterThan(0));
				const yellow = select(isTwoWay, paintLine(middle.abs().sub(0.12).abs(), 0.06, sidePixel), 0);
				// Between lanes of one direction: 4 m of line, 6 m without
				const lane = fract(road.x.div(laneMeters).add(0.5)).sub(0.5).abs().mul(laneMeters);
				const dash = paintLine(mod(road.y, 10).sub(5).abs(), 2, ground.pixel);
				const white = paintLine(edge.sub(0.7).abs(), 0.075, sidePixel)
					.max(paintLine(lane, 0.05, sidePixel).mul(dash).mul(step(1, edge)).mul(step(1, middle.abs())).mul(select(isDivided, 1, 0)));
				// Paint fills the gaps between the stones and wears off their tops first
				const worn = smoothstep(0.62, 0.9, stone.mul(0.55).add(fine.mul(0.25)).add(big.mul(0.35))).mul(0.45).add(0.1).oneMinus();
				const shade = mix(0.9, 1.05, stone);

				color.assign(mix(color, vec3(0.78, 0.775, 0.75).mul(shade), white.mul(worn)));
				color.assign(mix(color, vec3(0.8, 0.6, 0.13).mul(shade), yellow.mul(worn)));
			});

			// The edge crumbles, dust and small stones collect there; they do not reach the line
			If(edge.lessThan(0.5), () => {
				const ragged = groundNoise(road.mul(vec2(3.1, 2.3))).sub(0.5).mul(0.34).add(groundNoise(road.mul(11)).sub(0.5).mul(0.1));
				const dust = smoothstep(0.2, 0.04, edge.add(ragged)).add(smoothstep(0.3, 0, edge).mul(0.25)).clamp(0, 1).toVar();

				color.assign(mix(color, groundTexture(pictures.texture, gravelLayer, ground, 2.2).rgb, dust.mul(0.8)));
			});
		});

		return {color, roughness, normal: tilt(up, stoneBump.mul(select(isAsphalt, bump.mul(0.45), 0)))};
	}

	/** White paint, whole and clean (#203): only a little darker where wheels go over it */
	private getPaint(at: any, up: any): Surface {
		// No wide clouds: on a stripe of 40 cm they look like smoke. Dust and rubber lie in grains
		const wear = groundNoise(at.div(0.35).add(21)).mul(0.35).add(groundNoise(at.div(0.05).add(57)).mul(0.65)).toVar();

		return {
			color: vec3(0.82, 0.815, 0.79).mul(mix(1, 0.92, smoothstep(0.35, 0.85, wear))),
			roughness: float(0.85),
			normal: up
		};
	}

	/** Only the color and the ripples of water.glsl so far; the bank is still grass */
	private getWater(at: any, id: any, up: any): Surface {
		const {time} = this.view;
		// Meters to the bank; plain water is out of reach of any
		const shore = select(id.equal(ProjectedTextures.Shore), uv().x, 1000).toVar();
		const pixel = fwidth(at).length().toVar();
		const waves = (size: number, x: number, z: number): any =>
			texture(this.pictures.water, at.add(vec2(x, z).mul(time)).div(size)).xy.mul(2).sub(1);
		const ripples = waves(17, 0.5, 0.3).add(waves(6.3, 0.35, -0.45)).mul(mix(0.5, 0.15, smoothstep(0.05, 0.6, pixel))).toVar();

		Discard(shore.lessThan(0));

		const silt = groundNoise(at.div(29).add(time.mul(0.01))).mul(0.6).add(groundNoise(at.div(9).add(30)).mul(0.4)).toVar();
		const depth = smoothstep(0, 9, shore.add(silt.sub(0.5).mul(3)));
		const deep = mix(vec3(0.21, 0.262, 0.205), vec3(0.268, 0.302, 0.225), smoothstep(0.25, 0.75, silt));

		return {
			color: mix(vec3(0.37, 0.36, 0.26), deep, depth.sqrt()),
			roughness: float(0.12),
			normal: vec3(ripples.x, 1.6, ripples.y).normalize()
		};
	}

	/** Position and normal of a model that is placed many times: x, y, z, scale and turn */
	private placeInstance(material: any): void {
		const place = attribute('place', 'vec4');
		const angle = attribute('turn', 'float');
		const c = cos(angle);
		const s = sin(angle);
		const rotate = (v: any): any => vec3(c.mul(v.x).add(s.mul(v.z)), v.y, c.mul(v.z).sub(s.mul(v.x)));

		material.positionNode = rotate(positionGeometry).mul(place.w).add(place.xyz);
		material.normalNode = this.toFacingView(varying(rotate(attribute('normal', 'vec3'))));
	}

	private toFacingView(normal: any): any {
		return cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize();
	}

	/**
	 * @param picture a picture of its own; without one the shared palette is used
	 * @param kind 'townhouse' of HouseModels: walls get dirt and paint of their own, rooms light up. 'sign' and 'signal' burn too
	 */
	public createInstance(picture?: any, kind?: 'townhouse' | 'sign' | 'signal'): any {
		const material = new THREE.MeshStandardNodeMaterial({side: picture ? THREE.DoubleSide : THREE.FrontSide, roughness: 0.8});

		const {view} = this;
		const isTownhouse = kind === 'townhouse';
		const seed = varying(getHouseSeed(attribute('place', 'vec4').xz.add(view.patternOffset))).setInterpolation('flat');
		const u = uv().x;
		const isGlass = varying(u.lessThan(-(TiledOffset + GlassOffset) / 2).select(1, 0));
		const isTiled = varying(u.lessThan(-TiledOffset / 2).and(u.greaterThan(-(TiledOffset + GlassOffset) / 2)).select(1, 0));
		const place = varying(vec2(
			u.add(u.lessThan(-(TiledOffset + GlassOffset) / 2).select(GlassOffset, u.lessThan(-TiledOffset / 2).select(TiledOffset, 0))), uv().y
		));
		const getColor = (): any => texture(picture ?? this.palette, place).mul(vec4(varying(attribute('color', 'vec3')), 1));

		this.placeInstance(material);
		material.colorNode = Fn(() => {
			const normal = attribute('normal', 'vec3').abs();
			const wall = varying(vec2(select(normal.x.greaterThan(normal.z), positionGeometry.z, positionGeometry.x), positionGeometry.y));
			const color = getColor().toVar();
			const shade = this.getTileShade(wall);

			Discard(color.a.lessThan(0.5));

			if (isTownhouse) {
				const isUpright = varying(attribute('normal', 'vec3')).y.abs().lessThan(0.5).and(isGlass.lessThan(0.5));
				const isSide = varying(normal.x.greaterThan(0.9).and(positionGeometry.x.abs().greaterThan(2.15)).select(1, 0));
				const wear = getWallWear(wall, seed, isSide, fwidth(wall).length());

				color.assign(vec4(color.rgb.mul(select(isUpright, wear, vec3(1))), color.a));
			} else if (kind === 'sign') {
				const gray = vec3(color.rgb.dot(vec3(0.3, 0.6, 0.1)));
				const dust = groundNoise(wall.div(vec2(0.5, 1.3)).add(seed.mul(700))).mul(0.16).add(0.86);

				color.assign(vec4(mix(gray, color.rgb, mix(SignColor[0], SignColor[1], fract(seed.mul(29)))).mul(dust), color.a));
			}

			return vec4(toLinear(color.rgb.mul(select(isTiled.greaterThan(0.5), shade, 1))), 1);
		})();

		if (isTownhouse) {
			material.emissiveNode = Fn(() => {
				const at = varying(positionGeometry);
				const dice = getRoomDice(at, seed).toVar();
				const lamp = getArcadeLight(at, varying(attribute('normal', 'vec3')).normalize(), seed, view.windowLight.mul(view.power));

				return getRoomLight(dice).mul(isRoomLit(dice, view.windowLight.mul(view.power))).mul(isGlass)
					.add(toLinear(getColor().rgb).mul(lamp).mul(isGlass.oneMinus()));
			})();
		} else if (kind === 'sign') {
			material.emissiveNode = getSignGlow(toLinear(getColor().rgb), seed, view.windowLight.mul(view.power));
		} else if (kind === 'signal') {
			material.emissiveNode = Fn(() => {
				const color = toLinear(getColor().rgb).toVar();
				const most = max(color.r, max(color.g, color.b));
				const isLens = most.sub(min(color.r, min(color.g, color.b))).greaterThan(most.mul(0.6)).and(positionGeometry.y.greaterThan(2.4));

				return getSignalGlow(varying(positionGeometry), select(isLens, 1, 0), varying(attribute('turn', 'float')), view.time).mul(view.power);
			})();
		}

		return material;
	}

	/**
	 * Leaves, petals and pots of the models in objects/models/plantList.ts, drawn as `instanceGeneric.frag` of the old
	 * engine draws them. `isFar` is the last level of detail, pictures crossing each other
	 */
	public createFoliage(picture: any, isFar: boolean): any {
		const material = new THREE.MeshStandardNodeMaterial({side: THREE.DoubleSide, roughness: 0.95});
		const color = texture(picture, uv());
		// Small copies of a cut-out picture lose their leaves: the further, the less it takes to be there
		const texel = fwidth(uv().mul(vec2(picture.image.width, picture.image.height)));
		const alpha = color.a.mul(max(texel.x, texel.y).log2().max(0).mul(0.25).add(1));

		this.placeInstance(material);
		// Normals of leaves point out from the crown: turned round on their backs, half of a tree would be black.
		// placeInstance gives a normal of its own, which three.js leaves as it is on back faces
		material.colorNode = vec4(toLinear(color.rgb.mul(varying(attribute('color', 'vec3')))), 1);

		if (isFar) {
			// The picture seen from its edge would show as a line
			const face = dFdx(positionView).cross(dFdy(positionView)).normalize();
			const seen = smoothstep(0.12, 0.5, face.dot(positionView.normalize()).abs());

			material.maskNode = alpha.mul(seen).greaterThan(0.4);
			// Only the picture seen from above casts a shadow: the upright ones would shade each other in hard
			// stripes. In the far picture of meshmoor it is every fourth square of eight in a row
			material.maskShadowNode = alpha.greaterThan(0.4).and(mod(floor(uv().x.mul(8)), 4).equal(3));
		} else {
			material.maskNode = alpha.greaterThan(0.4);
		}

		return material;
	}

	/** Ceramic tiles 24 x 6 cm in running bond. Far away the joints fade to their average */
	private getTileShade(wall: any): any {
		const scaled = wall.div(vec2(0.24, 0.06)).toVar();
		const width = fwidth(scaled).toVar();
		const tile = vec2(scaled.x.add(mod(floor(scaled.y), 2).mul(0.5)), scaled.y).toVar();
		const joint = vec2(0.03, 0.12);
		const edge = float(0.5).sub(fract(tile).sub(0.5).abs());
		const line = smoothstep(joint.sub(width.mul(0.5)), joint.add(width.mul(0.5)), edge).oneMinus().toVar();
		const coverage = mix(line.x.add(line.y).sub(line.x.mul(line.y)), 0.28, max(width.x, width.y).mul(1.5).sub(0.3).clamp(0, 1));
		// Every tile is fired a little differently
		const tone = groundHash(floor(tile).add(4000)).sub(0.5);

		return coverage.mul(-0.3).add(1.084).add(tone.mul(0.12).mul(width.y.mul(2).sub(0.5).clamp(0, 1).oneMinus()));
	}

	private createTree(): any {
		const {trees} = this.pictures;
		const material = new THREE.MeshStandardNodeMaterial({roughness: 0.9});
		const layer = int(varying(attribute('seed', 'float')).round().mul(2));

		const color = texture(trees.texture, uv()).depth(layer);

		this.placeInstance(material);
		// A mask and not Discard: the shadow has to know the shape of the leaves
		material.maskNode = color.a.greaterThan(0.5);
		// Toward the green of the models that stand nearer (plantList.ts), as in tree.frag of the old engine
		material.colorNode = vec4(toLinear(color.rgb.mul(vec3(1.3, 1.42, 1.15)).min(1)), 1);

		return material;
	}

	private createWire(): any {
		const material = new THREE.MeshStandardNodeMaterial({roughness: 0.8});
		const [z, y] = [attribute('turns', 'vec3').z, attribute('turns', 'vec3').y];
		const rotate = mat3(cos(y), 0, sin(y).negate(), 0, 1, 0, sin(y), 0, cos(y))
			.mul(mat3(cos(z), sin(z), 0, sin(z).negate(), cos(z), 0, 0, 0, 1));

		material.positionNode = rotate.mul(positionGeometry.mul(attribute('stretch', 'vec3'))).add(attribute('place', 'vec3'));
		material.normalNode = this.toFacingView(varying(rotate.mul(attribute('normal', 'vec3'))));
		material.colorNode = vec4(toLinear(texture(this.palette, uv()).rgb), 1);

		return material;
	}
}

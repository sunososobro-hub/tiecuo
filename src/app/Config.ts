import {SettingsSchema, SettingsSchemaRangeScale} from "~/app/settings/SettingsSchema";
import {libraryIsPinned} from "~/app/world/libraryVersion";

const Config = {
	TileSize: /*40075016.68 / (1 << 16)*/ 611.4962158203125,
	MaxConcurrentTiles: 150,
	MaxTilesPerWorker: 1,
	WorkersCount: Math.min(4, navigator.hardwareConcurrency),
	StartPosition: {lat: 24.9137, lon: 121.1457, pitch: 25, yaw: 0, distance: 250},
	MinCameraDistance: 10,
	MaxCameraDistance: 4000,
	SlippyMapTransitionDuration: 400,
	MinFreeCameraHeight: 2,
	CameraZoomSmoothing: 0.4,
	CameraZoomSpeed: 0.0005,
	CameraZoomTrackpadFactor: 4,
	MinCameraPitch: 5,
	MaxCameraPitch: 89.99,
	MinFreeCameraPitch: -86,
	MaxFreeCameraPitch: 86,
	GroundCameraSpeed: 400,
	GroundCameraSpeedFast: 1200,
	GroundCameraYawSpeed: 0.8,
	GroundCameraPitchSpeed: 0.8,
	FlightDefaultSpeed: 40,
	FlightMinSpeed: 5,
	FlightMaxSpeed: 2000,
	MinTexturedRoofArea: 50,
	MaxTexturedRoofAABBArea: 2e6,
	BuildingSmoothNormalsThreshold: 30,
	LightTransitionDuration: 1,
	OverpassRequestTimeout: 30000,
	CameraFOVZoomFactor: 2,
	CSMShadowCameraNear: 1,
	CSMShadowCameraFar: 20000,
	TerrainRingCount: 6,
	TerrainRingSegmentCount: 64,
	TerrainRingSizeZoom: 13,
	TerrainRingSize: 40075016.68 / (1 << 13),
	TerrainMaskResolution: 32,
	TerrainNormalMixRange: [10000, 14500],
	TerrainUsageTextureSize: 512,
	TerrainUsageTexturePadding: 3,
	TerrainUsageSDFPasses: 4,
	TerrainDetailUVScale: 64,
	SlippyMapMinZoom: 0,
	SlippyMapMaxZoom: 16,
	SlippyMapZoomFactor: 0.001,
	SlippyMapFetchBatchSize: 4,
	SettingsSchema: {
		fov: {
			label: '垂直視野角度',
			selectRange: [5, 120, 1],
			selectRangeDefault: 40,
			category: 'general'
		},
		labels: {
			label: '地圖文字',
			status: ['off', 'on'],
			statusLabels: ['關', '開'],
			statusDefault: 'on',
			category: 'general'
		},
		terrainHeight: {
			label: '地形起伏',
			status: ['off', 'on'],
			statusLabels: ['關', '開'],
			statusDefault: 'on',
			category: 'general'
		},
		quality: {
			label: '畫質',
			status: ['auto', '0', '1', '2', '3'],
			statusLabels: ['自動', '最高', '高', '中', '低'],
			statusDefault: 'auto',
			category: 'graphics'
		},
		// Phones only (#1006), a computer has no limit
		smooth: {
			label: '幀率（60 比較耗電、會燙）',
			// 'auto' is sixty while the phone keeps up (#1026); what was kept before, 'on' or 'off', counts as it too
			status: ['auto', '30'],
			statusLabels: ['自動', '固定 30'],
			statusDefault: 'auto',
			category: 'graphics'
		},
		mist: {
			label: '霧',
			status: ['0', '4', '1', '2', '3'],
			statusLabels: ['無', '遠景', '淡', '中', '濃'],
			statusDefault: '3',
			category: 'graphics'
		},
		shadows: {
			label: '陰影',
			status: ['off', 'low', 'medium', 'high'],
			statusLabels: ['關', '低', '中', '高'],
			statusDefault: 'medium',
			category: 'graphics'
		},
		taa: {
			label: '反鋸齒（TAA）',
			status: ['off', 'on'],
			statusLabels: ['關', '開'],
			statusDefault: 'on',
			category: 'graphics'
		},
		dof: {
			label: '景深',
			status: ['off', 'low', 'high'],
			statusLabels: ['關', '低品質', '高品質'],
			statusDefault: 'off',
			category: 'graphics'
		},
		dofAperture: {
			label: '光圈',
			parent: 'dof',
			parentStatusCondition: ['low', 'high'],
			selectRange: [0.001, 1, 0.001],
			selectRangeDefault: 0.01,
			selectRangeScale: SettingsSchemaRangeScale.Logarithmic,
			category: 'graphics'
		},
		dofMode: {
			label: '對焦位置',
			parent: 'dof',
			parentStatusCondition: ['low', 'high'],
			status: ['center', 'cursor'],
			statusLabels: ['畫面中央', '游標位置'],
			statusDefault: 'center',
			category: 'graphics'
		},
		bloom: {
			label: '光暈、光束',
			status: ['off', 'on'],
			statusLabels: ['關', '開'],
			statusDefault: 'on',
			category: 'graphics'
		},
		ssr: {
			label: '畫面反射',
			status: ['off', 'low', 'high'],
			statusLabels: ['關', '低品質', '高品質'],
			statusDefault: 'off',
			category: 'graphics'
		},
		ssao: {
			label: '角落陰影、反彈光',
			status: ['off', 'on'],
			statusLabels: ['關', '開'],
			statusDefault: 'on',
			category: 'graphics'
		},
		bodycam: {
			label: '密錄器鏡頭（第一人稱）',
			status: ['off', 'on'],
			statusLabels: ['關', '開'],
			statusDefault: 'on',
			category: 'graphics'
		}
	} as SettingsSchema,
	// Finding supplies only; map tiles come from our own map below, not Overpass (#80)
	OverpassEndpoints: [
		{url: 'https://overpass.private.coffee/api/interpreter', isEnabled: true}
	],
	// Set to false to stop asking Nominatim (search and saved-place names) without touching code (#80)
	NominatimEnabled: true,
	// Preview follows v/main.json; release domains use games/tiecuo/version.json (README).
	LibraryIsPinned: libraryIsPinned(globalThis.location?.hostname ?? ''),
	OwnMapEndpoint: 'https://map.jovenven.com',
	OwnHeightFile: 't/c13d807c2bd5b1368f86f063b8a59d9d109aabd8.pmtiles',
	// Japan around Mount Fuji (tools/map/japan.json, #668): the name the map-japan workflow prints after "stored:"
	FujiMapFile: 't/9c16f6abc50c6920de7dc56fc3b01938f4726bd7.pmtiles',
	// The island of the scenery mode (tools/map/island, #1031): the names the map-island workflow prints after "stored:"
	IslandMapFile: 't/06923b5ea9b6321223bdbb6cb079d796765822a2.pmtiles',
	IslandHeightFile: 't/1683df9c7f6cafa9ee22ff723ca4229f893d5d8e.pmtiles',
	SlippyEndpointTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
};

export default Config;

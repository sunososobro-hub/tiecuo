import TileSystem from "./systems/TileSystem";
import ControlsSystem from "./systems/ControlsSystem";
import PickingSystem from "./systems/PickingSystem";
import CursorStyleSystem from "./systems/CursorStyleSystem";
import TileObjectsSystem from "./systems/TileObjectsSystem";
import PeopleSystem from "./systems/PeopleSystem";
import GuessSystem from "./systems/GuessSystem";
import RunSystem from "./systems/RunSystem";
import FreewaySystem from "./systems/FreewaySystem";
import StoreSystem from "./systems/StoreSystem";
import StreetSystem from "./systems/StreetSystem";
import DoorSystem from "./systems/DoorSystem";
import RideSystem from "./systems/RideSystem";
import PhoneHudSystem from "./systems/PhoneHudSystem";
import FurnitureSystem from "./systems/FurnitureSystem";
import FittingsSystem from "./systems/FittingsSystem";
import HandsSystem from "./systems/HandsSystem";
import TileLoadingSystem from "./systems/TileLoadingSystem";
import MapWorkerSystem from "./systems/MapWorkerSystem";
import MapTimeSystem from "./systems/MapTimeSystem";
import UISystem from "./systems/UISystem";
import SceneSystem from "./systems/SceneSystem";
import TerrainSystem from "./systems/TerrainSystem";
import SettingsSystem from "./systems/SettingsSystem";
import SlippyMapSystem from "./systems/SlippyMapSystem";
import System from "./System";

export type SystemType = new () => System;

/** There from the first moment: the home page needs them */
export const FirstSystems: SystemType[] = [SettingsSystem, UISystem];

/** The others, once the engine has come. They are updated in this order, after the first ones */
export const getSystems = (engine: SystemType): SystemType[] => [
	ControlsSystem,
	MapTimeSystem,
	TerrainSystem,
	TileSystem,
	SceneSystem,
	CursorStyleSystem,
	PickingSystem,
	TileObjectsSystem,
	PeopleSystem,
	StoreSystem,
	StreetSystem,
	FurnitureSystem,
	FittingsSystem,
	DoorSystem,
	RideSystem,
	PhoneHudSystem,
	HandsSystem,
	SlippyMapSystem,
	GuessSystem,
	RunSystem,
	FreewaySystem,
	engine,
	MapWorkerSystem,
	TileLoadingSystem
];

/** What each system is called in the record (#617): 模擬 alone did not say where a long frame came from */
export const SystemNames: ReadonlyMap<SystemType, string> = new Map<SystemType, string>([
	[ControlsSystem, '走路和鏡頭'],
	[PeopleSystem, '人和殭屍'],
	[TileSystem, '圖磚清單'],
	[TileObjectsSystem, '圖磚物件'],
	[SceneSystem, '場景'],
	[StreetSystem, '街上物件'],
	[StoreSystem, '店'],
	[FurnitureSystem, '家具'],
	[FittingsSystem, '外牆掛件'],
	[DoorSystem, '門'],
	[RideSystem, '車'],
	[TerrainSystem, '地形'],
	[TileLoadingSystem, '載圖磚'],
	[MapWorkerSystem, '圖磚工人'],
	[MapTimeSystem, '時間'],
	[HandsSystem, '手'],
	[UISystem, '介面'],
	[PhoneHudSystem, '手機按鈕'],
	[SlippyMapSystem, '平面地圖'],
	[PickingSystem, '點選'],
	[GuessSystem, '猜地點'],
	[RunSystem, '跑山計分'],
	[FreewaySystem, '國道']
]);

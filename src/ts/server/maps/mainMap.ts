import { sample } from 'lodash';
import { TileType, ServerFlags } from '../../common/interfaces';
import * as entities from '../../common/entities';
import {
	addSpawnPointIndicators, pickEntity, checkNotCollecting, pickGift, checkLantern, pickCandy, checkBasket, pickEgg,
	pickClover, positionClover
} from '../mapUtils';
import { createSign, createSignWithText } from '../controllerUtils';
import { ServerEntity, ServerMap } from '../serverInterfaces';
import { World } from '../world';
import { createServerMap, snapshotTiles, setTile } from '../serverMap';
import { rect } from '../../common/rect';
import { deserializeTiles } from '../../common/compress';
import * as ctrl from '../controllers';
import { isNightTime, isDayTime } from '../../common/timeUtils';
import { Holiday, MapFlags, MapType, Season } from '../../common/commonInterfaces';
import { holdItem } from '../playerUtils';
import { give, interactBehavior, setInteract, createBehaviorContext } from '../mapBehaviors';
import { readMapFiles, loadBaseMap, applySeasonLayers, MapFiles } from '../mapFiles';

export const mainMapFiles: MapFiles = readMapFiles('main');
const mainMapTiles = deserializeTiles(mainMapFiles.base.tiles!);

export function updateMainMapSeason(world: World, map: ServerMap, season: Season, holiday: Holiday) {
	applySeasonLayers(world, map, mainMapFiles, season, holiday);

	const isWinter = season === Season.Winter;

	for (let y = 0, i = 0; y < map.height; y++) {
		for (let x = 0; x < map.width; x++ , i++) {
			const tile = mainMapTiles[i];

			if (isWinter) {
				if (x > 18 && (tile === TileType.Water || tile === TileType.WalkableWater || tile === TileType.Boat)) {
					setTile(map, x, y, tile === TileType.Water ? TileType.Ice : TileType.WalkableIce);
				}
				else {
					setTile(map, x, y, tile);
				}
			}
			else {
				if (tile === TileType.Ice || tile === TileType.SnowOnIce) {
					setTile(map, x, y, TileType.Water);
				}
				else if (tile === TileType.WalkableIce) {
					setTile(map, x, y, TileType.WalkableWater);
				}
				else {
					setTile(map, x, y, tile);
				}
			}
		}
	}

	snapshotTiles(map);

	for (const controller of map.controllers) {
		controller.initialize(world.now / 1000);
	}
}

function addDebugEntities(world: World, map: ServerMap) {
	const ctx = createBehaviorContext(world, map);

	const add = (entity: ServerEntity) => {
		entity.serverFlags = (entity.serverFlags || 0) | ServerFlags.DoNotSave;
		return world.addEntity(entity, map);
	};

	const pickable = (entity: ServerEntity, item = entities.getEntityTypeName(entity.type)) =>
		setInteract(entity, { action: 'hold', args: { item } }, ctx);

	if (world.featureFlags.test) {
		const goToPublicIsland = interactBehavior({ action: 'goToMap', args: { map: 'public-island' } }, ctx);
		add(createSign(14.5, 70, 'Public Island', goToPublicIsland, entities.signDebug));
		add(createSignWithText(60.7, 60.2, 'Pickable items', `Click on the item to carry it around`, entities.signDebug));
		add(pickable(entities.flower3Pickable(60, 60), entities.getEntityTypeName(entities.flowerPick.type)));
		add(pickable(entities.apple(61, 61)));
		add(pickable(entities.appleGreen2(61.3, 61.4)));
		add(pickable(entities.orange(60.3, 61.2)));
		add(pickable(entities.grapesPurple[0](60.67, 61.63)));
	}

	if (BETA) {
		const objects = [
			entities.fence1, entities.box, entities.boxLanterns, entities.gift3, entities.pumpkin, entities.sign,
			entities.rope,
		].map(e => e.type);

		const goToPalette = interactBehavior({ action: 'goToMap', args: { map: 'palette' } }, ctx);
		add(createSign(62.7, 58.2, 'Jack-o-Lanterns', give(entities.jackoLanternOn.type, 'Have a lantern'), entities.signDebug));
		add(createSign(62.7, 60.2, 'Pickable objects', (_, client) => holdItem(client.pony, sample(objects)!), entities.signDebug));
		add(createSign(77.0, 69.0, 'Palette', goToPalette, entities.signDebug));
	}
}

export function createMainMap(world: World): ServerMap {
	const mapSize = 20;
	const map = createServerMap('', MapType.None, mapSize, mapSize, TileType.Grass);

	map.flags |= MapFlags.EdibleGrass;

	loadBaseMap(world, map, mainMapFiles);

	if (!DEVELOPMENT) {
		snapshotTiles(map);
	}

	if (DEVELOPMENT) {
		addSpawnPointIndicators(world, map);
	}

	addDebugEntities(world, map);

	updateMainMapSeason(world, map, world.season, world.holiday);

	const apples = [entities.apple, entities.apple2, entities.apple, entities.apple2, entities.appleGreen, entities.appleGreen2];
	const otherFruits = [entities.orange, entities.orange2, entities.pear, entities.banana];

	const ctrls = map.controllers;

	ctrls.push(new ctrl.UpdateController(map));
	ctrls.push(new ctrl.TorchController(world, map));
	ctrls.push(new ctrl.CloudController(world, map, 5));
	ctrls.push(new ctrl.CollectableController(world, map, apples, 8, pickEntity, checkNotCollecting));
	ctrls.push(new ctrl.CollectableController(world, map, otherFruits, 3, pickEntity, checkNotCollecting));

	ctrls.push(new ctrl.CollectableController(
		world, map, [entities.gift1, entities.gift2], 50, pickGift, undefined, undefined, undefined,
		() => world.holiday === Holiday.Christmas));

	ctrls.push(new ctrl.CollectableController(
		world, map, [entities.candy], 60, pickCandy, checkLantern, undefined, undefined,
		() => world.holiday === Holiday.Halloween));

	ctrls.push(new ctrl.CollectableController(
		world, map, entities.eggs, 200, pickEgg, checkBasket, 5, undefined,
		() => world.holiday === Holiday.Easter));

	ctrls.push(new ctrl.CollectableController(
		world, map, [entities.fourLeafClover], 2, pickClover, checkNotCollecting, 1, positionClover,
		() => world.season === Season.Spring || world.season === Season.Summer));

	ctrls.push(new ctrl.PlantController(world, map, {
		area: rect(116.2, 14.2, 7.8, 9.6),
		count: 100,
		stages: [
			[entities.carrot4],
			[entities.carrot3],
			[entities.carrot2, entities.carrot2b],
			[entities.carrot1, entities.carrot1b],
		],
		growOnlyOn: TileType.Dirt,
		onPick: (_, client) => holdItem(client.pony, entities.carrotHeld.type),
		isActive: () => world.season !== Season.Winter,
	}));

	if (!DEVELOPMENT) {
		ctrls.push(new ctrl.FlyingCritterController(
			world, map, entities.bat, 2, 20, () => isNightTime(world.time)));
		ctrls.push(new ctrl.FlyingCritterController(
			world, map, entities.firefly, 1, 40, () => world.season !== Season.Winter && isNightTime(world.time)));
		ctrls.push(new ctrl.FlyingCritterController(
			world, map, entities.butterfly, 1.5, 40, () => world.season !== Season.Winter && isDayTime(world.time)));
	}

	if (BETA) {
		ctrls.push(new ctrl.WallController(world, map, entities.woodenWalls));
	}

	return map;
}

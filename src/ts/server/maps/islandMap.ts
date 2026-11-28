import { ServerMap, MapUsage } from '../serverInterfaces';
import { World } from '../world';
import { addSpawnPointIndicators, generateTileIndicesAndColliders, removePonies, worldForTemplates } from '../mapUtils';
import { serverMapInstanceFromTemplate, createServerMap, copyMapTiles, loadMap } from '../serverMap';
import { TileType } from '../../common/interfaces';
import { TorchController, UpdateController } from '../controllers';
import { resetRegionUpdates } from '../serverRegion';
import { MapType } from '../../common/commonInterfaces';
import { readMapFiles, loadBaseMap, applySeasonLayers } from '../mapFiles';

const islandMapFiles = readMapFiles('island');

let islandMapTemplate: ServerMap | undefined;

export function createIslandMap(world: World, instanced: boolean, template = false): ServerMap {
	if (!template && !islandMapTemplate) {
		islandMapTemplate = createIslandMap(worldForTemplates, false, true);
	}

	const map = (instanced && islandMapTemplate) ?
		serverMapInstanceFromTemplate(islandMapTemplate) :
		createServerMap('island', MapType.Island, 7, 7, TileType.Water, instanced ? MapUsage.Party : MapUsage.Public);

	map.usage = instanced ? MapUsage.Party : MapUsage.Public;

	if (template) {
		loadMap(world, map, islandMapFiles.base, { loadSpawns: true });
		generateTileIndicesAndColliders(map);
		return map;
	}

	if (islandMapTemplate) {
		copyMapTiles(map, islandMapTemplate);
	}

	loadBaseMap(world, map, islandMapFiles, { skipTiles: !!islandMapTemplate });
	applySeasonLayers(world, map, islandMapFiles, world.season, world.holiday);

	map.controllers.push(new TorchController(world, map));
	map.controllers.push(new UpdateController(map));

	if (DEVELOPMENT) {
		addSpawnPointIndicators(world, map);
	}

	if (!islandMapTemplate) {
		generateTileIndicesAndColliders(map);
	}

	return map;
}

export function resetIslandMap(map: ServerMap) {
	copyMapTiles(map, islandMapTemplate!);

	for (const region of map.regions) {
		region.clients = [];
		removePonies(region.entities);
		removePonies(region.movables);
		resetRegionUpdates(region);
	}
}

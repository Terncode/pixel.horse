import * as entities from '../../common/entities';
import { rect } from '../../common/rect';
import { ServerMap, MapUsage } from '../serverInterfaces';
import { World } from '../world';
import { addSpawnPointIndicators } from '../mapUtils';
import { TileType, EntityState } from '../../common/interfaces';
import { createServerMap, MapData, saveMap } from '../serverMap';
import { WallController } from '../controllers';
import { resetRegionUpdates } from '../serverRegion';
import { tileHeight, HOUSE_ENTITY_LIMIT } from '../../common/constants';
import { MapFlags, MapType } from '../../common/commonInterfaces';
import { readMapFiles, loadBaseMap } from '../mapFiles';

export let defaultHouseSave: MapData | undefined = undefined;

const houseMapFiles = readMapFiles('house');

export function createHouseMap(world: World, instanced: boolean, _template = false): ServerMap {
	const map = createServerMap('house', MapType.House, 2, 2, TileType.Wood, instanced ? MapUsage.Party : MapUsage.Public);

	map.usage = instanced ? MapUsage.Party : MapUsage.Public;
	map.defaultTile = TileType.None;
	map.flags |= MapFlags.EditableWalls | MapFlags.EditableEntities | MapFlags.EditableTiles;
	map.editableEntityLimit = HOUSE_ENTITY_LIMIT;
	map.editableArea = rect(0, 76 / tileHeight, map.width, map.height);

	const wallController = new WallController(world, map, entities.woodenWalls);
	map.controllers.push(wallController);
	wallController.top = 3;

	loadBaseMap(world, map, houseMapFiles);

	wallController.lockOuterWalls = true;

	if (DEVELOPMENT) {
		addSpawnPointIndicators(world, map);
	}

	for (const region of map.regions) {
		resetRegionUpdates(region);
	}

	if (!defaultHouseSave) {
		defaultHouseSave = saveMap(map, {
			saveTiles: true, saveEntities: true, saveOnlyEditableEntities: true, saveWalls: true
		});
	}

	return map;
}

export function resetHouseMap(map: ServerMap) {
	for (const { tiles } of map.regions) {
		for (let i = 0; i < tiles.length; i++) {
			tiles[i] = TileType.Wood;
		}
	}
}

function findEntityByType(map: ServerMap, type: number) {
	for (const region of map.regions) {
		for (const entity of region.entities) {
			if (entity.type === type) {
				return entity;
			}
		}
	}

	return undefined;
}

export function removeToolbox(world: World, map: ServerMap) {
	const toolbox = findEntityByType(map, entities.toolboxFull.type);

	if (toolbox) {
		world.removeEntity(toolbox, map);
	}
}

export function restoreToolbox(world: World, map: ServerMap) {
	const toolbox = findEntityByType(map, entities.toolboxFull.type);

	const data = houseMapFiles.base.entities!.find(e => e.type === entities.getEntityTypeName(entities.toolboxFull.type));

	if (!toolbox && data) {
		const entity = entities.toolboxFull(data.x, data.y);
		entity.state |= EntityState.Editable;
		world.addEntity(entity, map);
	}
}

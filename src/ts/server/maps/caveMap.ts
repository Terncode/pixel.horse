import { ServerMap, MapUsage } from '../serverInterfaces';
import { World } from '../world';
import { addSpawnPointIndicators } from '../mapUtils';
import { createServerMap } from '../serverMap';
import { TileType } from '../../common/interfaces';
import { TorchController, FlyingCritterController } from '../controllers';
import * as entities from '../../common/entities';
import { WallController } from '../controllers/wallController';
import { MapType } from '../../common/commonInterfaces';
import { readMapFiles, loadBaseMap } from '../mapFiles';

const caveMapFiles = readMapFiles('cave');

export function createCaveMap(world: World): ServerMap {
	const map = createServerMap('cave', MapType.Cave, 7, 7, TileType.None, MapUsage.Public);

	map.tilesLocked = true;

	map.controllers.push(new TorchController(world, map));
	map.controllers.push(new FlyingCritterController(world, map, entities.bat, 2, 10, () => true, true));

	const wallController = new WallController(world, map, entities.stoneWalls);
	map.controllers.push(wallController);
	wallController.top = 3;
	wallController.isTall = (x, y) => {
		if (y === 10 && x >= 17 && x <= 23) {
			return true;
		}

		if (x >= 31 && x <= 39 && y >= 22 && y <= 25) {
			return true;
		}

		if (y === 31 && x >= 33 && x <= 34) {
			return true;
		}

		return false;
	};

	loadBaseMap(world, map, caveMapFiles);

	if (DEVELOPMENT) {
		addSpawnPointIndicators(world, map);
	}

	return map;
}

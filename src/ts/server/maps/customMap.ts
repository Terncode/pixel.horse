import { TileType } from '../../common/interfaces';
import { createServerMap } from '../serverMap';
import { World } from '../world';
import { MapType } from '../../common/commonInterfaces';
import { readMapFiles, loadBaseMap } from '../mapFiles';

const customMapFiles = readMapFiles('custom');

export function createCustomMap(world: World) {
	// size: 4 by 4 regions -> 32 by 32 tiles
	// default tiles: grass
	const map = createServerMap('custom', MapType.None, 4, 4, TileType.Grass);

	loadBaseMap(world, map, customMapFiles);

	return map;
}

import { ServerEntity, ServerMap, IClient } from './serverInterfaces';
import { World } from './world';
import { Rect, PonyOptions } from '../common/interfaces';
import { roundPosition } from '../common/positionUtils';
import { addEntityToRegion, getRegionTiles, removeEntityFromRegion } from './serverRegion';
import * as entities from '../common/entities';
import { updateTileIndices } from '../common/tileUtils';
import { generateRegionCollider, getRegionGlobal } from '../common/region';
import { PONY_TYPE, tileWidth, tileHeight } from '../common/constants';
import { saySystem } from './chat';
import { updateAccountState } from './accountUtils';
import { toInt, includes } from '../common/utils';
import { holdItem } from './playerUtils';
import { random, sample } from 'lodash';
import { findEntities } from './serverMap';
import { randomPosition } from './controllers/collectableController';

export const worldForTemplates: any = {
	featureFlags: {},
	addEntity(entity: ServerEntity, map: ServerMap) {
		roundPosition(entity);
		const region = getRegionGlobal(map, entity.x, entity.y);
		entity.region = region;
		addEntityToRegion(region, entity, map);
		return entity;
	},
	removeEntity(entity: ServerEntity, map: ServerMap) {
		let removed = false;

		if (entity.region) {
			removed = removeEntityFromRegion(entity.region, entity, map);
		}

		return removed;
	},
};

export function addSpawnPointIndicators(world: World, map: ServerMap) {
	const addSpawn = ({ x, y, w, h }: Rect) => {
		world.addEntity(entities.spawnPole(x, y), map);

		if (w && h) {
			world.addEntity(entities.spawnPole(x + w, y), map);
			world.addEntity(entities.spawnPole(x, y + h), map);
			world.addEntity(entities.spawnPole(x + w, y + h), map);
		}
	};

	addSpawn(map.spawnArea);

	for (const spawn of Array.from(map.spawns.values())) {
		addSpawn(spawn);
	}
}

export function generateTileIndicesAndColliders(map: ServerMap) {
	for (const region of map.regions) {
		getRegionTiles(region); // initialize encodedTiles

		if (region.tilesDirty) {
			updateTileIndices(region, map);
		}
	}

	for (const region of map.regions) {
		if (region.colliderDirty) {
			generateRegionCollider(region, map);
		}
	}
}

export function removePonies(entities: ServerEntity[]) {
	for (let i = entities.length - 1; i >= 0; i--) {
		if (entities[i].type === PONY_TYPE) {
			entities.splice(i, 1);
		}
	}
}

const patchTypes = [
	entities.cloverPatch3, entities.cloverPatch4, entities.cloverPatch5, entities.cloverPatch6, entities.cloverPatch7
].map(x => x.type);

const eggBasketTypes = entities.eggBaskets.map(b => b.type);

export function pickCandy(client: IClient) {
	let count = 0;
	updateAccountState(client.account, state => state.candies = count = toInt(state.candies) + 1);
	saySystem(client, `${count} 🍬`);
}

export function pickGift(client: IClient) {
	let count = 0;
	updateAccountState(client.account, state => state.gifts = count = toInt(state.gifts) + 1);
	saySystem(client, `${count} 🎁`);
	holdItem(client.pony, entities.gift2.type);
}

export function pickClover(client: IClient) {
	let count = 0;
	updateAccountState(client.account, state => state.clovers = count = toInt(state.clovers) + 1);
	saySystem(client, `${count} 🍀`);
	holdItem(client.pony, entities.cloverPick.type);
}

export function pickEgg(client: IClient) {
	let count = 0;
	updateAccountState(client.account, state => state.eggs = count = toInt(state.eggs) + 1);
	saySystem(client, `${count} 🥚`);

	if (Math.random() < 0.05) {
		const options = client.pony.options as PonyOptions;
		const basketIndex = eggBasketTypes.indexOf(options.hold || 0);

		if (basketIndex >= 0 && basketIndex < (eggBasketTypes.length - 1)) {
			holdItem(client.pony, eggBasketTypes[basketIndex + 1]);
		}
	}
}

export function pickEntity(client: IClient, entity: ServerEntity) {
	holdItem(client.pony, entity.type);
}

export function checkLantern(client: IClient) {
	const options = client.pony.options as PonyOptions;
	const canPick = options.hold === entities.jackoLanternOn.type || options.hold === entities.jackoLanternOff.type;

	if (!canPick) {
		saySystem(client, 'Get a lantern to collect candies');
	}

	return canPick;
}

export function checkBasket(client: IClient) {
	const options = client.pony.options as PonyOptions;
	const canPick = includes(eggBasketTypes, options.hold);

	if (!canPick) {
		saySystem(client, 'Get a basket to collect eggs');
	}

	return canPick;
}

export function checkNotCollecting(client: IClient) {
	const options = client.pony.options as PonyOptions;
	const canPick = includes(eggBasketTypes, options.hold) ||
		options.hold === entities.jackoLanternOn.type ||
		options.hold === entities.jackoLanternOff.type;
	return !canPick;
}

export function positionClover(map: ServerMap) {
	const patch = sample(findEntities(map, e => includes(patchTypes, e.type)));

	if (patch && patch.bounds) {
		const bounds = patch.bounds;
		const position = {
			x: patch.x + bounds.x / tileWidth + random(0, bounds.w / tileWidth, true),
			y: patch.y + bounds.y / tileHeight + random(0, bounds.h / tileHeight, true),
		};
		return position;
	}
	else {
		return randomPosition(map);
	}
}

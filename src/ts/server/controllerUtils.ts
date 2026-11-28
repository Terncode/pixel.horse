import { ServerEntity, Interact } from './serverInterfaces';
import { give, boopLight, say } from './mapBehaviors';
import { EntityState, setAnimationToEntityState } from '../common/interfaces';
import * as entities from '../common/entities';
import { setEntityName, updateEntityState } from './entityUtils';
import { hasFlag } from '../common/utils';

export { give, boopLight };

export function createSign(x: number, y: number, name: string, interact: Interact, create = entities.sign) {
	const entity = create(x, y) as ServerEntity;
	setEntityName(entity, name);
	entity.interact = interact;
	return entity;
}

export function createSignWithText(x: number, y: number, name: string, text: string, create = entities.sign) {
	return createSign(x, y, name, say(text), create);
}

export function turnOff(entity: ServerEntity) {
	updateEntityState(entity, EntityState.None);
}

export function turnOn(entity: ServerEntity) {
	updateEntityState(entity, setAnimationToEntityState(EntityState.On, 1));
}

export function updateLights(entities: ServerEntity[], on: boolean) {
	for (const entity of entities) {
		if (hasFlag(entity.state, EntityState.On) !== on && Math.random() < 0.2) {
			if (entity.lightDelay === undefined || entity.lightDelay < Date.now()) {
				if (on) {
					turnOn(entity);
				}
				else {
					turnOff(entity);
				}
			}
		}
	}
}

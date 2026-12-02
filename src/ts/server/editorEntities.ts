import {
	EditorEntityData, EditorEntityInfo, EditorBehaviorInfo, EditorBehaviorKind, editorBehaviorKinds, EditorBehavior,
	EntityFlags, EntityState, ServerFlags
} from '../common/interfaces';
import { hasFlag } from '../common/utils';
import { ServerEntity, ServerMap } from './serverInterfaces';
import { World } from './world';
import { serializeEntity } from './serverMap';
import {
	BehaviorKind, getBehaviorActions, getBehaviorArgsTemplate, getBehaviorDef, getEntityBehavior, isDerivedBehavior,
	createBehavior, createBehaviorContext
} from './mapBehaviors';
import { setEntityName, updateEntityNameInfo, updateEntityOptions, updateEntityState } from './entityUtils';
import { getLoadedLayers } from './mapFiles';
import { UpdateController } from './controllers/updateController';

const MAX_TEXT_LENGTH = 1000;

function getProperty(kind: EditorBehaviorKind): 'interact' | 'trigger' | 'boop' | 'serverUpdate' {
	return kind === 'update' ? 'serverUpdate' : kind;
}

function isFixedBehavior(entity: ServerEntity, kind: EditorBehaviorKind) {
	const callback = getEntityBehavior(entity, kind);
	return !!callback && !getBehaviorDef(callback) && !isDerivedBehavior(callback);
}

export function canHaveBehavior(entity: ServerEntity, kind: EditorBehaviorKind) {
	switch (kind) {
		case 'interact':
			return hasFlag(entity.flags, EntityFlags.Interactive);
		case 'trigger':
			return !!entity.triggerBounds;
		default:
			return true;
	}
}

export function getEditorEntityInfo(entity: ServerEntity): EditorEntityInfo {
	const saved = serializeEntity(entity, () => { });
	const result: EditorEntityData = { ...saved };
	delete (result as any).type;
	delete (result as any).x;
	delete (result as any).y;

	if (entity.layer) {
		result.layer = entity.layer;
	}

	return {
		id: entity.id,
		type: saved.type,
		data: result,
		canInteract: canHaveBehavior(entity, 'interact'),
		canTrigger: canHaveBehavior(entity, 'trigger'),
		fixed: editorBehaviorKinds.filter(kind => isFixedBehavior(entity, kind)),
	};
}

export function getEditorBehaviorInfo(map: ServerMap): EditorBehaviorInfo {
	const templates: { [key: string]: any; } = {};
	const actions = {} as EditorBehaviorInfo['actions'];

	for (const kind of editorBehaviorKinds) {
		actions[kind] = getBehaviorActions(kind).sort();

		for (const action of actions[kind]) {
			const template = getBehaviorArgsTemplate(kind, action);

			if (template !== undefined) {
				templates[`${kind}:${action}`] = template;
			}
		}
	}

	return { actions, templates, layers: getLoadedLayers(map) };
}

function validateText(value: any, field: string): string | undefined {
	if (value === undefined || value === null || value === '') {
		return undefined;
	}

	if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) {
		throw new Error(`invalid ${field}`);
	}

	return value;
}

function isPlainObject(value: any) {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneJSON<T>(value: T): T {
	return JSON.parse(JSON.stringify(value));
}

export function applyEditorEntityData(world: World, map: ServerMap, entity: ServerEntity, data: EditorEntityData) {
	if (!isPlainObject(data)) {
		throw new Error('invalid data');
	}

	const name = validateText(data.name, 'name');
	const tag = validateText(data.tag, 'tag');
	const layer = validateText(data.layer, 'layer');

	if (layer !== undefined && getLoadedLayers(map).indexOf(layer) === -1) {
		throw new Error(`layer "${layer}" is not loaded on this map`);
	}

	if (data.options !== undefined && data.options !== null && !isPlainObject(data.options)) {
		throw new Error('options must be an object');
	}

	const ctx = createBehaviorContext(world, map);
	const behaviors = new Map<EditorBehaviorKind, ((...args: any[]) => any) | undefined>();

	for (const kind of editorBehaviorKinds) {
		const def = data[kind] as EditorBehavior | null | undefined;

		if (def === undefined || isFixedBehavior(entity, kind)) {
			continue;
		}

		if (def === null) {
			behaviors.set(kind, undefined);
			continue;
		}

		if (!isPlainObject(def) || typeof def.action !== 'string') {
			throw new Error(`invalid ${kind} behavior`);
		}

		if (!canHaveBehavior(entity, kind)) {
			throw new Error(`${data.name || 'entity'} can't have ${kind} behavior`);
		}

		if (def.args !== undefined && !isPlainObject(def.args)) {
			throw new Error(`${kind} arguments must be an object`);
		}

		const args = def.args === undefined ? undefined : cloneJSON(def.args);
		behaviors.set(kind, createBehavior(kind as BehaviorKind, { action: def.action, args }, ctx, entity));
	}

	if (name !== entity.name) {
		if (name) {
			setEntityName(entity, name);
		}
		else {
			entity.name = undefined;
			entity.nameBad = undefined;
			entity.encodedName = undefined;
		}

		updateEntityNameInfo(entity);
	}

	entity.tag = tag;

	if (data.options !== undefined) {
		const options = data.options ? cloneJSON(data.options) : {};
		entity.options = {} as any;
		updateEntityOptions(entity, options);
	}

	if (data.editable !== undefined) {
		const state = data.editable ? (entity.state | EntityState.Editable) : (entity.state & ~EntityState.Editable);

		if (state !== entity.state) {
			updateEntityState(entity, state);
		}
	}

	if (data.layer !== undefined) {
		entity.layer = layer;

		if (layer) {
			entity.serverFlags = (entity.serverFlags || 0) | ServerFlags.Seasonal;
		}
		else {
			entity.serverFlags = (entity.serverFlags || 0) & ~ServerFlags.Seasonal;
		}
	}

	behaviors.forEach((callback, kind) => (entity as any)[getProperty(kind)] = callback);

	if (behaviors.has('update')) {
		for (const controller of map.controllers) {
			if (controller instanceof UpdateController) {
				controller.initialize();
			}
		}
	}
}

import { random, sample } from 'lodash';
import { ServerEntity, ServerMap, IClient, Interact, MapUsage } from './serverInterfaces';
import { MessageType, EntityState } from '../common/interfaces';
import * as entities from '../common/entities';
import { getEntityType, getEntityTypeName, BunnyAnimation, GhostAnimation, CatAnimation } from '../common/entities';
import { sayTo, saySystem, sayToAll } from './chat';
import { holdItem, unholdItem, isGift, getNextToyOrExtra } from './playerUtils';
import { updateEntityOptions, updateEntityVelocity, setEntityAnimation, updateEntityState } from './entityUtils';
import { updateAccountState } from './accountUtils';
import { toInt, hasFlag } from '../common/utils';
import { World, goToMap } from './world';

export interface BehaviorDef {
	action: string;
	args?: any;
}

export type BehaviorKind = 'interact' | 'trigger' | 'boop' | 'update';

export const behaviorKinds: BehaviorKind[] = ['interact', 'trigger', 'boop', 'update'];

export interface BehaviorContext {
	world: World;
	map: ServerMap;
	getTagged(tag: string): ServerEntity | undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BehaviorCallback = (...args: any[]) => any;
type Boop = (this: ServerEntity, client: IClient) => void;
type ServerUpdate = (delta: number, now: number) => void;

type InteractFactory = (args: any, ctx: BehaviorContext, entity: ServerEntity) => Interact;
type BoopFactory = (args: any, ctx: BehaviorContext, entity: ServerEntity) => Boop;
type UpdateFactory = (args: any, ctx: BehaviorContext, entity: ServerEntity) => ServerUpdate;

const interactActions = new Map<string, InteractFactory>();
const boopActions = new Map<string, BoopFactory>();
const updateActions = new Map<string, UpdateFactory>();

const argsTemplates = new Map<string, any>();
const definitions = new WeakMap<BehaviorCallback, BehaviorDef>();
const derived = new WeakSet<BehaviorCallback>();

function getRegistry(kind: BehaviorKind): Map<string, (args: any, ctx: BehaviorContext, entity: ServerEntity) => BehaviorCallback> {
	switch (kind) {
		case 'interact':
		case 'trigger':
			return interactActions;
		case 'boop':
			return boopActions;
		case 'update':
			return updateActions;
		default:
			throw new Error(`Invalid behavior kind (${kind})`);
	}
}

function getProperty(kind: BehaviorKind): 'interact' | 'trigger' | 'boop' | 'serverUpdate' {
	return kind === 'update' ? 'serverUpdate' : kind;
}

function setArgsTemplate(kind: string, action: string, template: any) {
	if (template !== undefined) {
		argsTemplates.set(`${kind}:${action}`, template);
	}
}

export function registerInteractAction(action: string, factory: InteractFactory, argsTemplate?: any) {
	interactActions.set(action, factory);
	setArgsTemplate('interact', action, argsTemplate);
}

export function registerBoopAction(action: string, factory: BoopFactory, argsTemplate?: any) {
	boopActions.set(action, factory);
	setArgsTemplate('boop', action, argsTemplate);
}

export function registerUpdateAction(action: string, factory: UpdateFactory, argsTemplate?: any) {
	updateActions.set(action, factory);
	setArgsTemplate('update', action, argsTemplate);
}

export function getBehaviorActions(kind: BehaviorKind) {
	return Array.from(getRegistry(kind).keys());
}

export function getBehaviorArgsTemplate(kind: BehaviorKind, action: string): any {
	return argsTemplates.get(`${kind === 'trigger' ? 'interact' : kind}:${action}`);
}

export function markDerivedBehavior<T extends BehaviorCallback>(callback: T): T {
	derived.add(callback);
	return callback;
}

export function isDerivedBehavior(callback: BehaviorCallback) {
	return derived.has(callback);
}

export function getBehaviorDef(callback: BehaviorCallback | undefined): BehaviorDef | undefined {
	return callback && definitions.get(callback);
}

export function getEntityBehavior(entity: ServerEntity, kind: BehaviorKind): BehaviorCallback | undefined {
	return entity[getProperty(kind)] as BehaviorCallback | undefined;
}

export function defineBehavior<T extends BehaviorCallback>(callback: T, def: BehaviorDef): T {
	definitions.set(callback, def);
	return callback;
}

function throwNoContext(): never {
	throw new Error('Behavior requires context');
}

export const noContext: BehaviorContext = {
	get world(): World {
		return throwNoContext();
	},
	get map(): ServerMap {
		return throwNoContext();
	},
	getTagged: () => undefined,
};

export function createBehavior(kind: BehaviorKind, def: BehaviorDef, ctx: BehaviorContext, entity: ServerEntity): BehaviorCallback {
	const factory = getRegistry(kind).get(def.action);

	if (!factory) {
		throw new Error(`Unknown ${kind} behavior action (${def.action})`);
	}

	const callback = factory(def.args || {}, ctx, entity);
	definitions.set(callback, def.args === undefined ? { action: def.action } : { action: def.action, args: def.args });
	return callback;
}

export function interactBehavior(def: BehaviorDef | string, ctx = noContext): Interact {
	const behavior = typeof def === 'string' ? { action: def } : def;
	return createBehavior('interact', behavior, ctx, undefined as any) as Interact;
}

export function setBehavior(
	entity: ServerEntity, kind: BehaviorKind, def: BehaviorDef | string, ctx: BehaviorContext
): ServerEntity {
	const behavior = typeof def === 'string' ? { action: def } : def;
	(entity as any)[getProperty(kind)] = createBehavior(kind, behavior, ctx, entity);
	return entity;
}

export function setInteract(entity: ServerEntity, def: BehaviorDef | string, ctx: BehaviorContext) {
	return setBehavior(entity, 'interact', def, ctx);
}

export function setTrigger(entity: ServerEntity, def: BehaviorDef | string, ctx: BehaviorContext) {
	return setBehavior(entity, 'trigger', def, ctx);
}

export function setBoop(entity: ServerEntity, def: BehaviorDef | string, ctx: BehaviorContext) {
	return setBehavior(entity, 'boop', def, ctx);
}

export function setUpdate(entity: ServerEntity, def: BehaviorDef | string, ctx: BehaviorContext) {
	return setBehavior(entity, 'update', def, ctx);
}

export function createBehaviorContext(world: World, map: ServerMap, tagged?: Map<string, ServerEntity>): BehaviorContext {
	return {
		world,
		map,
		getTagged(tag: string) {
			if (tagged) {
				return tagged.get(tag);
			}

			for (const region of map.regions) {
				for (const entity of region.entities) {
					if (entity.tag === tag) {
						return entity;
					}
				}
			}

			return undefined;
		},
	};
}

function getItemType(name: string | undefined): number {
	const type = name ? getEntityType(name) : 0;

	if (!type) {
		throw new Error(`Invalid item type (${name})`);
	}

	return type;
}

export function itemName(type: number) {
	return getEntityTypeName(type);
}

export interface GoToMapArgs {
	map: string;
	spawn?: string;
	publicMap?: string;
}

registerInteractAction('goToMap', ({ map, spawn, publicMap }: GoToMapArgs, { world, map: current }) => {
	const target = (publicMap !== undefined && current.usage !== MapUsage.Party) ? publicMap : map;
	return (_, client) => goToMap(world, client, target || '', spawn);
}, { map: '', spawn: '' });

export interface GiveArgs {
	item: string;
	message?: string;
}

export function give(type: number, message?: string): Interact {
	const args: GiveArgs = message ? { item: itemName(type), message } : { item: itemName(type) };

	return defineBehavior<Interact>((e, client) => {
		if (client.pony.options && client.pony.options.hold === type) {
			unholdItem(client.pony);
		}
		else {
			if (message) {
				sayTo(client, e, message, MessageType.Announcement);
			}

			holdItem(client.pony, type);
		}
	}, { action: 'give', args });
}

registerInteractAction('give', ({ item, message }: GiveArgs) => give(getItemType(item), message), { item: '', message: '' });

registerInteractAction('hold', ({ item }: { item: string; }) => {
	const type = getItemType(item);
	return (_, client) => holdItem(client.pony, type);
}, { item: '' });

registerInteractAction('say', ({ text }: { text: string; }) => {
	return (entity, client) => sayTo(client, entity, text, MessageType.System);
}, { text: '' });

export function say(text: string): Interact {
	return interactBehavior({ action: 'say', args: { text } });
}

registerInteractAction('toyStash', () => (_, client) => updateEntityOptions(client.pony, getNextToyOrExtra(client)));

registerInteractAction('itemStash', () => {
	const types = entities.stashEntities.map(e => e.type);

	return (_, client) => {
		const index = types.indexOf(client.pony.options!.hold || 0);
		holdItem(client.pony, types[(index + 1) % types.length]);
	};
});

registerInteractAction('crystalLantern', () => (_, client) => {
	if (client.pony.options!.hold === entities.crystalHeld.type) {
		holdItem(client.pony, entities.crystalLantern.type);
	}
	else {
		holdItem(client.pony, entities.lanternOn.type);
	}
});

registerInteractAction('donateGift', () => (_, client) => {
	if (client.account.state && client.account.state.gifts) {
		let count = 0;
		updateAccountState(client.account, state => state.gifts = count = Math.max(0, toInt(state.gifts) - 1));
		saySystem(client, `${count} 🎁`);
	}

	if (isGift(client.pony.options && client.pony.options.hold)) {
		unholdItem(client.pony);
	}
});

registerInteractAction('donateCandy', () => (_, client) => {
	if (client.account.state && client.account.state.candies) {
		let count = 0;
		updateAccountState(client.account, state => state.candies = count = Math.max(0, toInt(state.candies) - 1));
		saySystem(client, `${count} 🍬`);
	}
});

registerInteractAction('donateEgg', () => (_, client) => {
	if (client.account.state && client.account.state.eggs) {
		let count = 0;
		updateAccountState(client.account, state => state.eggs = count = Math.max(0, toInt(state.eggs) - 1));
		saySystem(client, `${count} 🥚`);
	}
});

export function boopLight(this: ServerEntity) {
	setTimeout(() => {
		if (hasFlag(this.state, EntityState.On)) {
			updateEntityState(this, EntityState.None);
			this.lightDelay = Date.now() + 3000;
		}
	}, 300);
}

defineBehavior(boopLight, { action: 'light' });

registerBoopAction('light', () => boopLight);

export interface BunnyArgs {
	waypoints: [number, number][];
}

registerUpdateAction('bunny', ({ waypoints }: BunnyArgs, _, entity) => {
	const bunnySpeed = 2;

	let waypoint = 0;
	let sleepUntil = 0;

	return (_delta, now) => {
		if (sleepUntil > now) {
			return;
		}

		const [x, y] = waypoints[waypoint];
		const reachedX = Math.abs(entity.x - x) < 0.2;
		const reachedY = Math.abs(entity.y - y) < 0.2;

		if (reachedX && reachedY) {
			const rand = Math.random();
			updateEntityVelocity(entity, 0, 0, now);

			if (rand < 0.1) {
				setEntityAnimation(entity, BunnyAnimation.Clean);
				sleepUntil = now + 2;
			}
			else if (rand < 0.2) {
				setEntityAnimation(entity, BunnyAnimation.Look);
				sleepUntil = now + 2;
			}
			else if (rand < 0.3) {
				setEntityAnimation(entity, BunnyAnimation.Blink);
				sleepUntil = now + 2;
			}
			else if (rand < 0.6) {
				setEntityAnimation(entity, BunnyAnimation.Sit);
				sleepUntil = now + 2;
			}
			else {
				waypoint = (waypoint + 1) % waypoints.length;
				setEntityAnimation(entity, BunnyAnimation.Sit);
				sleepUntil = now + random(0.2, 2, true);
			}
		}
		else {
			const vx = reachedX ? 0 : (x < entity.x ? -bunnySpeed : bunnySpeed);
			const vy = reachedY ? 0 : (y < entity.y ? -bunnySpeed : bunnySpeed);

			if (entity.vx !== vx || entity.vy !== vy) {
				updateEntityVelocity(entity, vx, vy, now);
				setEntityAnimation(entity, BunnyAnimation.Walk, vx === 0 ? undefined : vx > 0);
			}
		}
	};
}, { waypoints: [] });

export interface GhostArgs {
	anims: number[];
	hooves?: string;
}

registerUpdateAction('ghost', ({ anims, hooves: hoovesTag }: GhostArgs, ctx, ghost) => {
	const randomDelay = () => random(1 * 60, 5 * 60, true);
	let delay = randomDelay();
	let resetDelay = 0;
	let reset = true;
	let hooves: ServerEntity | undefined = undefined;
	let hoovesResolved = false;

	const animate = (anim: number, flip?: boolean) => {
		if (!hoovesResolved) {
			hooves = hoovesTag ? ctx.getTagged(hoovesTag) : undefined;
			hoovesResolved = true;
		}

		setEntityAnimation(ghost, anim, flip);

		if (hooves) {
			setEntityAnimation(hooves, anim, flip);
		}
	};

	return delta => {
		delay -= delta;
		resetDelay -= delta;

		if (delay < 0) {
			animate(sample(anims)!, Math.random() > 0.5);
			delay = randomDelay();
			reset = false;
			resetDelay = 5;
		}
		else if (!reset && resetDelay < 0) {
			animate(GhostAnimation.None);
			reset = true;
		}
	};
}, { anims: [], hooves: '' });

registerUpdateAction('eyes', (_, __, entity) => {
	let delay = 5;
	let open = true;

	return delta => {
		delay -= delta;

		if (delay < 0) {
			if (open) {
				setEntityAnimation(entity, 1);
				delay = 0.2;
				open = false;
			}
			else {
				setEntityAnimation(entity, 0);
				delay = random(5, 10, true);
				open = true;
			}
		}
	};
});

registerUpdateAction('cat', (_, __, entity) => {
	let delay = 5;
	let boopDelay = 5;
	let hideDelay = 5;
	let hidden = false;

	entity.boopY = -0.1;
	entity.boop = markDerivedBehavior(() => {
		if (!hidden && boopDelay < 0) {
			setTimeout(() => sayToAll(entity, '😠', '😠', MessageType.Thinking, {}), 500);
			boopDelay = random(5, 10, true);
		}
	});

	return delta => {
		delay -= delta;
		boopDelay -= delta;
		hideDelay -= delta;

		if (hideDelay < 0 && delay < 0) {
			if (hidden) {
				hidden = false;
				setEntityAnimation(entity, CatAnimation.Enter);
				hideDelay = random(30, 60, true);
				delay = random(2, 4, true);
			}
			else {
				hidden = true;
				setEntityAnimation(entity, CatAnimation.Exit);
				hideDelay = random(15, 30, true);
			}
		}
		else if (!hidden && delay < 0) {
			const rand = Math.random();

			if (rand < 0.1) {
				sayToAll(entity, 'meow', 'meow', MessageType.System, {});
				delay = random(2, 4, true);
			}
			else if (rand < 0.5) {
				setEntityAnimation(entity, CatAnimation.Wag);
				delay = random(2, 4, true);
			}
			else {
				setEntityAnimation(entity, CatAnimation.Blink);
				delay = random(2, 4, true);
			}
		}
	};
});

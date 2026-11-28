import '../lib';
import { expect } from 'chai';
import { stub } from 'sinon';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as entities from '../../common/entities';
import { EntityState, ServerFlags } from '../../common/interfaces';
import { Season, Holiday } from '../../common/commonInterfaces';
import {
	createServerMap, saveMap, loadMap, loadEntities, isSaveableEntity, serializeEntity, encodeLockedTiles,
	decodeLockedTiles, stringifyMapData, findEntities, MapData
} from '../../server/serverMap';
import { worldForTemplates } from '../../server/mapUtils';
import { setInteract, setUpdate, createBehaviorContext, getBehaviorDef, give } from '../../server/mapBehaviors';
import { applyMapLayers, getActiveLayerNames, MapFiles, loadBaseMap, saveMapFiles, readMapFiles } from '../../server/mapFiles';
import { ServerEntity, ServerMap } from '../../server/serverInterfaces';
import { mockClient } from '../mocks';

describe('map files', () => {
	let map: ServerMap;
	const world: any = worldForTemplates;

	beforeEach(() => {
		map = createServerMap('test', 0, 2, 2);
	});

	describe('isSaveableEntity()', () => {
		it('returns true for regular entity', () => {
			expect(isSaveableEntity(entities.barrel(1, 1))).equal(true);
		});

		it('returns false for players', () => {
			const client = mockClient();
			expect(isSaveableEntity(client.pony)).equal(false);
		});

		it('returns false for wandering critters', () => {
			expect(isSaveableEntity(entities.butterfly(1, 1))).equal(false);
			expect(isSaveableEntity(entities.bat(1, 1))).equal(false);
		});

		it('returns true for static critters', () => {
			expect(isSaveableEntity(entities.spider(1, 1))).equal(true);
		});

		it('returns false for entities marked as not saveable', () => {
			const entity = entities.barrel(1, 1);
			entity.serverFlags = ServerFlags.DoNotSave;
			expect(isSaveableEntity(entity)).equal(false);
		});
	});

	describe('serializeEntity()', () => {
		it('saves type, position, name and options', () => {
			const entity = entities.barrel(1.5, 2) as ServerEntity;
			entity.name = 'test';
			entity.options = { foo: 1 } as any;

			expect(serializeEntity(entity)).eql({ type: 'barrel', x: 1.5, y: 2, name: 'test', options: { foo: 1 } });
		});

		it('saves behaviors', () => {
			const ctx = createBehaviorContext(world, map);
			const entity = setInteract(entities.sign(1, 1), { action: 'goToMap', args: { map: 'cave' } }, ctx);

			expect(serializeEntity(entity)).eql({
				type: 'sign', x: 1, y: 1, interact: { action: 'goToMap', args: { map: 'cave' } },
			});
		});

		it('saves editable flag and tag', () => {
			const entity = entities.barrel(1, 1) as ServerEntity;
			entity.state |= EntityState.Editable;
			entity.tag = 'foo';

			expect(serializeEntity(entity)).eql({ type: 'barrel', x: 1, y: 1, tag: 'foo', editable: true });
		});

		it('warns about callbacks that cannot be saved', () => {
			const warn = stub();
			const entity = entities.barrel(1, 1) as ServerEntity;
			entity.interact = () => { };

			expect(serializeEntity(entity, warn)).eql({ type: 'barrel', x: 1, y: 1 });
			expect(warn.calledOnce).equal(true);
		});

		it('does not warn about callbacks created by other behaviors', () => {
			const warn = stub();
			const entity = setUpdate(entities.cat(1, 1), 'cat', createBehaviorContext(world, map));

			expect(serializeEntity(entity, warn)).eql({ type: 'cat', x: 1, y: 1, update: { action: 'cat' } });
			expect(entity.boop).not.equal(undefined);
			expect(warn.called).equal(false);
		});
	});

	describe('give()', () => {
		it('creates serializable behavior', () => {
			expect(getBehaviorDef(give(entities.rose.type, 'msg'))).eql({ action: 'give', args: { item: 'rose', message: 'msg' } });
		});
	});

	describe('loadEntities()', () => {
		it('creates entities with behaviors', () => {
			const [entity] = loadEntities(world, map, [
				{ type: 'sign', x: 1, y: 2, name: 'foo', interact: { action: 'say', args: { text: 'hi' } } },
			]);

			expect(entity.type).equal(entities.sign.type);
			expect(entity.name).equal('foo');
			expect(entity.interact).not.equal(undefined);
			expect(serializeEntity(entity)).eql({
				type: 'sign', x: 1, y: 2, name: 'foo', interact: { action: 'say', args: { text: 'hi' } },
			});
		});

		it('resolves tagged entities', () => {
			const [ghost] = loadEntities(world, map, [
				{ type: 'ghost-1', x: 1, y: 1, update: { action: 'ghost', args: { anims: [1], hooves: 'h' } } },
				{ type: 'ghost-hooves-1', x: 1, y: 1, tag: 'h' },
			]);

			ghost.serverUpdate!(1000, 0);
		});

		it('does not share options object with map data', () => {
			const data = [{ type: 'direction-sign', x: 1, y: 1, options: { sign: { r: 1 } } }];
			const [entity] = loadEntities(world, map, data);

			expect(entity.options).eql({ sign: { r: 1 } });
			expect(entity.options).not.equal(data[0].options);
		});

		it('throws on unknown entity type', () => {
			expect(() => loadEntities(world, map, [{ type: 'not-an-entity', x: 1, y: 1 }])).throw('Invalid entity type');
		});

		it('throws on unknown behavior', () => {
			expect(() => loadEntities(world, map, [{ type: 'sign', x: 1, y: 1, interact: { action: 'foo' } }]))
				.throw('Unknown interact behavior action (foo)');
		});
	});

	describe('saveMap() / loadMap()', () => {
		it('round trips entities, spawns and locked tiles', () => {
			const data: MapData = {
				width: map.width, height: map.height,
				spawnArea: { x: 1, y: 2, w: 3, h: 4 },
				spawns: { foo: { x: 5, y: 6, w: 1, h: 1 } },
				lockedTiles: [3, 2, 10, 1],
				entities: [
					{ type: 'barrel', x: 1, y: 1 },
					{ type: 'sign', x: 2, y: 2, interact: { action: 'goToMap', args: { map: '', spawn: 'center' } } },
				],
			};

			loadMap(world, map, data, { loadEntities: true, loadSpawns: true, loadLockedTiles: true });

			expect(saveMap(map, { saveEntities: true, saveSpawns: true, saveLockedTiles: true })).eql(data);
		});

		it('does not save players and entities marked as not saveable', () => {
			world.addEntity(entities.barrel(1, 1), map);
			const carrot = entities.carrot1(2, 2) as ServerEntity;
			carrot.serverFlags = ServerFlags.DoNotSave;
			world.addEntity(carrot, map);
			world.addEntity(mockClient().pony, map);

			expect(saveMap(map, { saveEntities: true }).entities).eql([{ type: 'barrel', x: 1, y: 1 }]);
		});
	});

	describe('encodeLockedTiles() / decodeLockedTiles()', () => {
		it('encodes tiles as ranges', () => {
			expect(encodeLockedTiles([5, 1, 2, 3, 7, 8])).eql([1, 3, 5, 1, 7, 2]);
		});

		it('round trips', () => {
			const tiles = [0, 1, 2, 10, 11, 100];
			expect(Array.from(decodeLockedTiles(encodeLockedTiles(tiles)))).eql(tiles);
		});
	});

	describe('stringifyMapData()', () => {
		it('outputs valid JSON with one entity per line', () => {
			const data: MapData = { width: 1, height: 2, entities: [{ type: 'a', x: 1, y: 2 }, { type: 'b', x: 3, y: 4 }] };
			const json = stringifyMapData(data);

			expect(JSON.parse(json)).eql(data);
			expect(json).contain('\t\t{"type":"a","x":1,"y":2},\n\t\t{"type":"b","x":3,"y":4}\n');
		});
	});

	describe('applyMapLayers()', () => {
		const files: MapFiles = {
			name: 'test',
			base: { width: 16, height: 16, lockedTiles: [1, 1] },
			layers: new Map([
				['winter', { entities: [{ type: 'snowpile-big', x: 1, y: 1 }], lockedTiles: [5, 2] }],
				['summer', { entities: [{ type: 'flowers-1', x: 2, y: 2 }] }],
			]),
		};

		it('loads layer entities and locked tiles', () => {
			applyMapLayers(world, map, files, ['winter']);

			expect(findEntities(map, () => true).map(e => entities.getEntityTypeName(e.type))).eql(['snowpile-big']);
			expect(Array.from(map.lockedTiles)).eql([1, 5, 6]);
		});

		it('replaces previous layers', () => {
			applyMapLayers(world, map, files, ['winter']);
			applyMapLayers(world, map, files, ['summer']);

			const loaded = findEntities(map, () => true);
			expect(loaded.map(e => entities.getEntityTypeName(e.type))).eql(['flowers-1']);
			expect(loaded[0].serverFlags! & ServerFlags.Seasonal).not.equal(0);
			expect(Array.from(map.lockedTiles)).eql([1]);
		});
	});

	describe('saveMapFiles()', () => {
		let dir: string;

		beforeEach(() => {
			dir = fs.mkdtempSync(path.join(os.tmpdir(), 'map-files-'));
		});

		afterEach(() => {
			fs.rmSync(dir, { recursive: true, force: true });
		});

		it('saves base map and loaded layers to separate files', () => {
			const files: MapFiles = {
				name: 'test',
				base: { width: map.width, height: map.height, lockedTiles: [1, 1], entities: [{ type: 'barrel', x: 1, y: 1 }] },
				layers: new Map([
					['winter', { entities: [{ type: 'snowpile-big', x: 1, y: 1 }], lockedTiles: [5, 2] }],
					['christmas', { entities: [{ type: 'holly', x: 2, y: 2 }] }],
				]),
			};

			loadBaseMap(world, map, files);
			applyMapLayers(world, map, files, ['winter', 'christmas']);
			world.addEntity(entities.box(3, 3), map);
			world.addEntity(mockClient().pony, map);

			const { saved, warnings } = saveMapFiles(map, dir, 'saved');
			const result = readMapFiles('saved', dir);

			expect(saved).members(['saved.json', 'saved.winter.json', 'saved.christmas.json']);
			expect(warnings).eql([]);
			expect(result.base.entities).eql([{ type: 'barrel', x: 1, y: 1 }, { type: 'box', x: 3, y: 3 }]);
			expect(result.base.lockedTiles).eql([1, 1]);
			expect(result.layers.get('winter')).eql(files.layers.get('winter'));
			expect(result.layers.get('christmas')).eql(files.layers.get('christmas'));
		});
	});

	describe('getActiveLayerNames()', () => {
		it('returns season layer', () => {
			expect(getActiveLayerNames(Season.Winter, Holiday.None)).eql(['winter']);
		});

		it('returns season and holiday layers', () => {
			expect(getActiveLayerNames(Season.Autumn, Holiday.Halloween)).eql(['autumn', 'halloween']);
		});
	});
});

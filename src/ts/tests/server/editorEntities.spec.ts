import '../lib';
import { expect } from 'chai';
import * as entities from '../../common/entities';
import { EntityState, ServerFlags } from '../../common/interfaces';
import { createServerMap } from '../../server/serverMap';
import { worldForTemplates } from '../../server/mapUtils';
import { ServerEntity, ServerMap } from '../../server/serverInterfaces';
import { getBehaviorDef, setInteract, createBehaviorContext } from '../../server/mapBehaviors';
import { applyEditorEntityData, getEditorEntityInfo, getEditorBehaviorInfo } from '../../server/editorEntities';
import { applyMapLayers, loadBaseMap } from '../../server/mapFiles';

describe('editorEntities', () => {
	const world: any = worldForTemplates;
	let map: ServerMap;

	beforeEach(() => {
		map = createServerMap('test', 0, 2, 2);
	});

	function add(entity: ServerEntity) {
		return world.addEntity(entity, map) as ServerEntity;
	}

	describe('getEditorEntityInfo()', () => {
		it('returns saved data and what behaviors entity supports', () => {
			const sign = add(entities.sign(1, 1));
			sign.name = 'hello';
			setInteract(sign, { action: 'say', args: { text: 'hi' } }, createBehaviorContext(world, map));

			const info = getEditorEntityInfo(sign);

			expect(info.type).equal('sign');
			expect(info.data).eql({ name: 'hello', interact: { action: 'say', args: { text: 'hi' } } });
			expect(info.canInteract).equal(true);
			expect(info.canTrigger).equal(false);
			expect(info.fixed).eql([]);
		});

		it('reports trigger support', () => {
			expect(getEditorEntityInfo(add(entities.triggerDoor(1, 1))).canTrigger).equal(true);
		});

		it('reports behaviors set by code as fixed', () => {
			const sign = add(entities.sign(1, 1));
			sign.interact = () => { };

			expect(getEditorEntityInfo(sign).fixed).eql(['interact']);
		});
	});

	describe('getEditorBehaviorInfo()', () => {
		it('lists actions and argument templates', () => {
			const info = getEditorBehaviorInfo(map);

			expect(info.actions.interact).include('goToMap');
			expect(info.actions.trigger).eql(info.actions.interact);
			expect(info.actions.boop).include('light');
			expect(info.templates['trigger:goToMap']).eql({ map: '', spawn: '' });
		});
	});

	describe('applyEditorEntityData()', () => {
		it('sets trigger behavior', () => {
			const door = add(entities.triggerDoor(1, 1));

			applyEditorEntityData(world, map, door, { trigger: { action: 'goToMap', args: { map: 'cave' } } });

			expect(getBehaviorDef(door.trigger)).eql({ action: 'goToMap', args: { map: 'cave' } });
		});

		it('removes behavior', () => {
			const sign = add(entities.sign(1, 1));
			setInteract(sign, 'toyStash', createBehaviorContext(world, map));

			applyEditorEntityData(world, map, sign, { interact: null });

			expect(sign.interact).equal(undefined);
		});

		it('keeps behaviors that are not in data', () => {
			const sign = add(entities.sign(1, 1));
			setInteract(sign, 'toyStash', createBehaviorContext(world, map));

			applyEditorEntityData(world, map, sign, { name: 'x' });

			expect(getBehaviorDef(sign.interact)).eql({ action: 'toyStash' });
		});

		it('sets name, tag, editable and options', () => {
			const barrel = add(entities.barrel(1, 1));

			applyEditorEntityData(world, map, barrel, { name: 'Bob', tag: 'b1', editable: true, options: { flip: true } });

			expect(barrel.name).equal('Bob');
			expect(barrel.tag).equal('b1');
			expect(barrel.state & EntityState.Editable).not.equal(0);
			expect(barrel.options).eql({ flip: true });
		});

		it('clears name and tag', () => {
			const barrel = add(entities.barrel(1, 1));
			applyEditorEntityData(world, map, barrel, { name: 'Bob', tag: 'b1' });

			applyEditorEntityData(world, map, barrel, { name: '', tag: '' });

			expect(barrel.name).equal(undefined);
			expect(barrel.tag).equal(undefined);
		});

		it('rejects trigger on entity without trigger bounds and changes nothing', () => {
			const barrel = add(entities.barrel(1, 1));

			expect(() => applyEditorEntityData(world, map, barrel, { name: 'Bob', trigger: { action: 'goToMap' } }))
				.throw(`can't have trigger behavior`);
			expect(barrel.name).equal(undefined);
			expect(barrel.trigger).equal(undefined);
		});

		it('rejects unknown action and changes nothing', () => {
			const sign = add(entities.sign(1, 1));

			expect(() => applyEditorEntityData(world, map, sign, { name: 'Bob', interact: { action: 'nope' } }))
				.throw('Unknown interact behavior action (nope)');
			expect(sign.name).equal(undefined);
		});

		it('rejects non-object arguments', () => {
			const sign = add(entities.sign(1, 1));

			expect(() => applyEditorEntityData(world, map, sign, { interact: { action: 'say', args: 'hi' } }))
				.throw('interact arguments must be an object');
		});

		it('does not replace behaviors set by code', () => {
			const sign = add(entities.sign(1, 1));
			const interact = () => { };
			sign.interact = interact;

			applyEditorEntityData(world, map, sign, { interact: null });

			expect(sign.interact).equal(interact);
		});

		it('moves entity to loaded layer', () => {
			const files = { name: 'test', base: { width: map.width, height: map.height }, layers: new Map([['winter', {}]]) };
			loadBaseMap(world, map, files);
			applyMapLayers(world, map, files, ['winter']);
			const barrel = add(entities.barrel(1, 1));

			applyEditorEntityData(world, map, barrel, { layer: 'winter' });

			expect(barrel.layer).equal('winter');
			expect(barrel.serverFlags! & ServerFlags.Seasonal).not.equal(0);

			applyEditorEntityData(world, map, barrel, { layer: '' });

			expect(barrel.layer).equal(undefined);
			expect(barrel.serverFlags! & ServerFlags.Seasonal).equal(0);
		});

		it('rejects layer that is not loaded', () => {
			const barrel = add(entities.barrel(1, 1));

			expect(() => applyEditorEntityData(world, map, barrel, { layer: 'winter' })).throw('is not loaded');
		});
	});
});

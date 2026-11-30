import { loadSprites } from '../lib';
import { expect } from 'chai';
import * as entities from '../../common/entities';
import { defaultWorldState } from '../../common/interfaces';
import { Season } from '../../common/commonInterfaces';
import { mockPaletteManager } from '../../common/ponyInfo';
import { allEntities } from '../../server/api/account';
import { createEntitiesFromName, getEntityPreview, hasEntityPreview } from '../../client/entityPreview';

describe('entityPreview', () => {
	before(loadSprites);

	describe('createEntitiesFromName()', () => {
		it('creates entity at given position', () => {
			const [entity] = createEntitiesFromName('barrel', 1, 2, mockPaletteManager, defaultWorldState);

			expect(entity.type).equal(entities.barrel.type);
			expect(entity.x).equal(1);
			expect(entity.y).equal(2);
		});

		it('creates all parts of multi part entities', () => {
			expect(createEntitiesFromName('tree', 0, 0, mockPaletteManager, defaultWorldState).length).greaterThan(1);
		});

		it('returns empty list for unknown name', () => {
			expect(createEntitiesFromName('not-an-entity', 0, 0, mockPaletteManager, defaultWorldState)).eql([]);
		});
	});

	describe('getEntityPreview()', () => {
		it('renders preview of an entity', () => {
			const preview = getEntityPreview('barrel', defaultWorldState)!;

			expect(preview).not.equal(null);
			expect(preview.width).greaterThan(0);
			expect(preview.height).greaterThan(0);
		});

		it('returns null for entities that are not drawn', () => {
			expect(getEntityPreview('triggerDoor', defaultWorldState)).equal(null);
		});

		it('caches previews per season', () => {
			const summer = getEntityPreview('tree', { season: Season.Summer });

			expect(getEntityPreview('tree', { season: Season.Summer })).equal(summer);
			expect(hasEntityPreview('tree', { season: Season.Winter })).equal(false);
		});

		it('renders all editor entities without errors', () => {
			for (const name of allEntities) {
				expect(() => getEntityPreview(name, defaultWorldState), name).not.throw();
			}
		});
	});
});

import { loadSprites } from '../lib';
import { expect } from 'chai';
import { TileType, tileTypeNames } from '../../common/interfaces';
import { Season } from '../../common/commonInterfaces';
import { getTilePreview, TILE_PREVIEW_WIDTH, TILE_PREVIEW_HEIGHT } from '../../client/tilePreview';

describe('tilePreview', () => {
	before(loadSprites);

	it('renders preview of a tile', () => {
		const preview = getTilePreview(TileType.Water, Season.Summer)!;

		expect(preview.width).equal(TILE_PREVIEW_WIDTH);
		expect(preview.height).equal(TILE_PREVIEW_HEIGHT);
	});

	it('caches previews per tile and season', () => {
		const summer = getTilePreview(TileType.Grass, Season.Summer);

		expect(getTilePreview(TileType.Grass, Season.Summer)).equal(summer);
		expect(getTilePreview(TileType.Grass, Season.Winter)).not.equal(summer);
	});

	it('renders all tile types in all seasons', () => {
		for (const season of [Season.Summer, Season.Autumn, Season.Winter, Season.Spring]) {
			tileTypeNames.forEach((name, tile) => {
				expect(getTilePreview(tile as TileType, season), name).not.equal(null);
			});
		}
	});
});

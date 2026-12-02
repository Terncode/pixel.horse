import { TileType, defaultDrawOptions } from '../common/interfaces';
import { Season, MapType } from '../common/commonInterfaces';
import { REGION_SIZE, tileWidth, tileHeight } from '../common/constants';
import { createRegion, setRegionTile } from '../common/region';
import { createTileSets, updateTileIndices, drawTiles } from '../common/tileUtils';
import { mockPaletteManager } from '../common/ponyInfo';
import { drawCanvas } from '../graphics/contextSpriteBatch';
import { paletteSpriteSheet } from '../generated/sprites';

const PATCH_START = 2;
const PATCH_SIZE = 3;
const VIEW_START = 1;
const VIEW_SIZE = 5;

export const TILE_PREVIEW_WIDTH = VIEW_SIZE * tileWidth;
export const TILE_PREVIEW_HEIGHT = VIEW_SIZE * tileHeight;

const previewCache = new Map<string, HTMLCanvasElement | null>();

function getBackgroundTile(tile: TileType) {
	return tile === TileType.Dirt || tile === TileType.ElevatedDirt ? TileType.Grass : TileType.Dirt;
}

function renderTilePreview(tile: TileType, season: Season, mapType: MapType): HTMLCanvasElement | null {
	const region = createRegion(0, 0);
	const background = getBackgroundTile(tile);

	for (let y = 0; y < REGION_SIZE; y++) {
		for (let x = 0; x < REGION_SIZE; x++) {
			const inPatch = x >= PATCH_START && x < PATCH_START + PATCH_SIZE && y >= PATCH_START && y < PATCH_START + PATCH_SIZE;
			setRegionTile(region, x, y, inPatch ? tile : background);
		}
	}

	const map: any = { width: REGION_SIZE, height: REGION_SIZE, regionsX: 1, regionsY: 1, regions: [region], tileTime: 0 };
	updateTileIndices(region, map);

	const tileSets = createTileSets(mockPaletteManager, season, mapType);
	const camera = {
		x: VIEW_START * tileWidth, y: VIEW_START * tileHeight, actualY: VIEW_START * tileHeight,
		w: TILE_PREVIEW_WIDTH, h: TILE_PREVIEW_HEIGHT, offset: 0, shift: 0, shiftTarget: 0, shiftRatio: 0,
	};

	try {
		return drawCanvas(TILE_PREVIEW_WIDTH, TILE_PREVIEW_HEIGHT, paletteSpriteSheet, undefined, batch => {
			batch.translate(-camera.x, -camera.actualY);
			drawTiles(batch, region, camera, map, tileSets, { ...defaultDrawOptions, season });
		});
	}
	catch (e) {
		console.warn(`failed to render preview of tile ${tile}`, e);
		return null;
	}
}

export function getTilePreview(tile: TileType, season: Season, mapType = MapType.None): HTMLCanvasElement | null {
	const key = `${tile}:${season}:${mapType}`;
	let preview = previewCache.get(key);

	if (preview === undefined) {
		preview = renderTilePreview(tile, season, mapType);
		previewCache.set(key, preview);
	}

	return preview;
}

import * as entities from '../common/entities';
import { Entity, EntityWorldState, defaultDrawOptions, Rect, PaletteManager } from '../common/interfaces';
import { setPaletteManager } from '../common/mixins';
import { mockPaletteManager } from '../common/ponyInfo';
import { addRects } from '../common/rect';
import { toScreenX, toScreenYWithZ } from '../common/positionUtils';
import { drawCanvas } from '../graphics/contextSpriteBatch';
import { TRANSPARENT } from '../common/colors';
import { paletteSpriteSheet } from '../generated/sprites';

export function createEntitiesFromName(
	name: string, x: number, y: number, paletteManager: PaletteManager, worldState: EntityWorldState
): Entity[] {
	const factory = (entities as any)[name];

	if (typeof factory !== 'function') {
		return [];
	}

	setPaletteManager(paletteManager);

	try {
		const created = typeof factory.type === 'number' ? factory(x, y, {}, worldState) : factory(x, y);
		const list: Entity[] = Array.isArray(created) ? created : [created];
		return list.filter(e => e && typeof e.type === 'number');
	}
	catch {
		return [];
	}
}

function getScreenBounds(entity: Entity): Rect | undefined {
	const bounds = entity.bounds;

	if (!entity.draw || !bounds || bounds.w <= 0 || bounds.h <= 0) {
		return undefined;
	}

	return {
		x: toScreenX(entity.x) + bounds.x,
		y: toScreenYWithZ(entity.y, entity.z) + bounds.y,
		w: bounds.w,
		h: bounds.h,
	};
}

const MAX_PREVIEW_SIZE = 512;
const previewCache = new Map<string, HTMLCanvasElement | null>();

export function getEntityPreview(name: string, worldState: EntityWorldState): HTMLCanvasElement | null {
	const key = `${name}:${worldState.season}`;
	let preview = previewCache.get(key);

	if (preview === undefined) {
		preview = renderEntityPreview(name, worldState);
		previewCache.set(key, preview);
	}

	return preview;
}

export function hasEntityPreview(name: string, worldState: EntityWorldState) {
	return previewCache.has(`${name}:${worldState.season}`);
}

function renderEntityPreview(name: string, worldState: EntityWorldState): HTMLCanvasElement | null {
	const list = createEntitiesFromName(name, 0, 0, mockPaletteManager, worldState);
	const parts: { entity: Entity; bounds: Rect; }[] = [];

	for (const entity of list) {
		const bounds = getScreenBounds(entity);

		if (bounds) {
			parts.push({ entity, bounds });
		}
	}

	if (!parts.length) {
		return null;
	}

	const total = parts.map(p => p.bounds).reduce(addRects);
	const width = Math.min(Math.ceil(total.w), MAX_PREVIEW_SIZE);
	const height = Math.min(Math.ceil(total.h), MAX_PREVIEW_SIZE);

	if (width <= 0 || height <= 0) {
		return null;
	}

	try {
		return drawCanvas(width, height, paletteSpriteSheet, undefined, batch => {
			batch.translate(-Math.floor(total.x), -Math.floor(total.y));
			const options = { ...defaultDrawOptions, shadowColor: TRANSPARENT, season: worldState.season };

			for (const { entity } of parts) {
				entity.draw!(batch, options);
			}
		});
	}
	catch (e) {
		console.warn(`failed to render preview of ${name}`, e);
		return null;
	}
}

export function drawPreviewToCanvas(target: HTMLCanvasElement, preview: HTMLCanvasElement | null) {
	const context = target.getContext('2d')!;
	const { width, height } = target;
	context.clearRect(0, 0, width, height);

	if (!preview) {
		return;
	}

	const scale = Math.min(width / preview.width, height / preview.height, 2);
	const w = preview.width * scale;
	const h = preview.height * scale;
	context.imageSmoothingEnabled = scale < 1;
	context.drawImage(preview, Math.round((width - w) / 2), Math.round((height - h) / 2), w, h);
}

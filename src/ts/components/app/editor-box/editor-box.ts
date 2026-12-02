import { Component, NgZone, ChangeDetectionStrategy, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { uniq } from 'lodash';
import {
	faEdit, faCog, faDrawPolygon, faTrash, emptyIcon, faCheck, faPaintbrush, faMapMarkerAlt, faRedo, faHashtag,
	faChevronDown, faMinus, faPlus, faInfoCircle, faSave, faTimes
} from '../../../client/icons';
import { PonyTownGame, engines } from '../../../client/game';
import { StorageService } from '../../services/storageService';
import { Model, getEntityNameFromType, getEntityNames, getEntityTypesFromName } from '../../services/model';
import { getAlpha, withAlpha, colorToHexRGB, parseColor } from '../../../common/color';
import { BLACK } from '../../../common/colors';
import {
	Entity, Engine, EngineInfo, DebugFlags, tileTypeNames, ChatType, TileType, EditorTool, EditorPick
} from '../../../common/interfaces';
import { clamp } from '../../../common/utils';

const MAX_RECENT = 10;
const MAX_BRUSH_SIZE = 8;

interface SelectionGroup {
	type: number;
	name: string;
	count: number;
}

interface ToolInfo {
	id: EditorTool;
	name: string;
	title: string;
	icon: any;
}

const hints: { [key: string]: string[]; } = {
	'': ['Pick a tool to edit the map', 'Middle click: place current entity'],
	select: [
		'Click: select', 'Drag empty area: box select', 'Shift: add or remove', 'Drag selected: move', 'Arrows: nudge',
		'Delete: remove', 'Esc: deselect',
	],
	place: ['Click: place', 'Right click: pick entity from map', 'Backspace: undo', 'Esc: exit'],
	tile: ['Click or drag: paint', 'Right click: pick tile from map', 'Esc: exit'],
};

@Component({
	changeDetection: ChangeDetectionStrategy.Eager,
	standalone: false,
	selector: 'editor-box',
	templateUrl: 'editor-box.pug',
	styleUrls: ['editor-box.scss'],
})
export class EditorBox implements OnDestroy {
	readonly dev = DEVELOPMENT;
	readonly cogIcon = faCog;
	readonly editIcon = faEdit;
	readonly deleteIcon = faTrash;
	readonly checkIcon = faCheck;
	readonly undoIcon = faRedo;
	readonly snapIcon = faHashtag;
	readonly caretIcon = faChevronDown;
	readonly minusIcon = faMinus;
	readonly plusIcon = faPlus;
	readonly infoIcon = faInfoCircle;
	readonly saveIcon = faSave;
	readonly closeIcon = faTimes;
	readonly selectIcon = faDrawPolygon;
	readonly emptyIcon = emptyIcon;
	readonly engines = engines;
	readonly editorEntities: string[];
	readonly showFields: (keyof DebugFlags)[] = ['id', 'bounds', 'collider', 'cover', 'interact', 'trigger'];
	readonly tools: ToolInfo[] = [
		{ id: 'select', name: 'Select', title: 'Select and move entities', icon: faDrawPolygon },
		{ id: 'place', name: 'Place', title: 'Place entities', icon: faMapMarkerAlt },
		{ id: 'tile', name: 'Paint', title: 'Paint tiles', icon: faPaintbrush },
	];
	readonly tileTypes = tileTypeNames.map((name, type) => ({ name, type: type as TileType }));
	showPicker = false;
	showTiles = false;
	recentEntities: string[];
	private showEditor = false;
	private typeToName = new Map<number, string>();
	private groupsCache: { key: Entity[]; length: number; groups: SelectionGroup[]; } | undefined;
	private subscription: Subscription;
	constructor(
		public model: Model,
		public game: PonyTownGame,
		private storage: StorageService,
		private zone: NgZone,
	) {
		this.game.editor.type = this.storage.getItem('editor-entity') || 'rock';
		this.game.editor.tile = clamp(this.storage.getInt('editor-tile') || TileType.Grass, 0, tileTypeNames.length - 1);
		this.game.editor.brushSize = clamp(this.storage.getInt('editor-brush') || 1, 1, MAX_BRUSH_SIZE);
		this.game.editor.snapToTile = this.storage.getBoolean('editor-snap');
		this.showEditor = this.storage.getBoolean('show-editor');
		this.editorEntities = getEntityNames().slice().sort();
		this.recentEntities = this.storage.getJSON<string[]>('editor-recent', [])
			.filter(name => this.editorEntities.indexOf(name) !== -1)
			.slice(0, MAX_RECENT);

		for (const name of this.editorEntities) {
			const types = getEntityTypesFromName(name) || [];

			if (types.length === 1 && !this.typeToName.has(types[0])) {
				this.typeToName.set(types[0], name);
			}
		}

		this.subscription = this.game.onEditorPick.subscribe(pick => this.pickFromMap(pick));
	}
	ngOnDestroy() {
		this.subscription.unsubscribe();
	}
	get editor() {
		return this.game.editor;
	}
	get tool() {
		return this.game.editor.tool;
	}
	get hint() {
		return hints[this.tool] || hints[''];
	}
	get hasElevation() {
		return this.game.engine === Engine.LayeredTiles;
	}
	get editorElevation() {
		return this.game.editor.elevation;
	}
	get editorSpecial() {
		return this.game.editor.special;
	}
	get editorEntity() {
		return this.game.editor.type;
	}
	set editorEntity(value: string) {
		this.game.editor.type = value;
		this.storage.setItem('editor-entity', value);
	}
	get editorTile() {
		return this.game.editor.tile;
	}
	get editorTileName() {
		return tileTypeNames[this.editorTile] || 'none';
	}
	get brushSize() {
		return this.game.editor.brushSize;
	}
	get hasEditor() {
		return this.model.isMod && this.showEditor;
	}
	setTool(tool: EditorTool) {
		const next = this.tool === tool ? '' : tool;
		this.game.setEditorTool(next);
		this.showPicker = next === 'place' && this.showPicker;
		this.showTiles = next === 'tile' && this.showTiles;
	}
	isTool(tool: EditorTool) {
		return this.tool === tool;
	}
	togglePicker() {
		this.showPicker = !this.showPicker;
	}
	pickEntity(name: string) {
		this.editorEntity = name;
		this.recentEntities = [name, ...this.recentEntities.filter(n => n !== name)].slice(0, MAX_RECENT);
		this.storage.setJSON('editor-recent', this.recentEntities);

		if (this.tool !== 'place') {
			this.game.setEditorTool('place');
		}
	}
	toggleTiles() {
		this.showTiles = !this.showTiles;
	}
	pickTile(tile: TileType) {
		this.game.editor.tile = tile;
		this.storage.setInt('editor-tile', tile);
		this.showTiles = false;

		if (this.tool !== 'tile') {
			this.game.setEditorTool('tile');
		}
	}
	changeBrush(delta: number) {
		this.game.editor.brushSize = clamp(this.brushSize + delta, 1, MAX_BRUSH_SIZE);
		this.storage.setInt('editor-brush', this.game.editor.brushSize);
	}
	toggleSnap() {
		this.game.editor.snapToTile = !this.game.editor.snapToTile;
		this.storage.setBoolean('editor-snap', this.game.editor.snapToTile);
	}
	undo() {
		this.game.send(server => server.editorAction({ type: 'undo' }));
	}
	overwriteMap() {
		if (DEVELOPMENT && confirm('Overwrite source map files in src/maps with the current map? The server will restart.')) {
			this.game.send(server => server.say(0, '/overwritemap', ChatType.Say));
		}
	}
	saveMap() {
		const name = prompt('Save map as (saved to store folder)', 'map');

		if (name && /^[a-z0-9_-]+$/i.test(name)) {
			this.game.send(server => server.say(0, `/savemap ${name}`, ChatType.Say));
		}
		else if (name) {
			alert('Invalid file name, use only letters, numbers, dashes and underscores');
		}
	}
	private pickFromMap(pick: EditorPick) {
		if (pick.entityType !== undefined) {
			const name = this.typeToName.get(pick.entityType);

			if (name) {
				this.pickEntity(name);
			}
		}
		else if (pick.tile !== undefined && tileTypeNames[pick.tile]) {
			this.pickTile(pick.tile);
		}
	}
	get selectedCount() {
		return this.editor.selectedEntities.length;
	}
	get oneEntity() {
		return this.editor.selectedEntities[0];
	}
	get singleEntity() {
		return this.editor.selectedEntities.length === 1;
	}
	get hasSelectedEntities() {
		return this.editor.selectedEntities.length > 0;
	}
	get selectedEntityNames() {
		return uniq(this.editor.selectedEntities.map(e => this.typeToName.get(e.type))).filter(x => !!x) as string[];
	}
	get isLightEntity() {
		return this.editor.selectedEntities.some(e => !!e.drawLight);
	}
	get isLightSpriteEntity() {
		return this.editor.selectedEntities.some(e => !!e.drawLightSprite);
	}
	get shadowOpacity() {
		return getAlpha(this.game.shadowColor);
	}
	set shadowOpacity(value) {
		this.game.shadowColor = withAlpha(this.game.shadowColor, value);
	}
	private getEntityValue<T>(map: (entity: Entity) => T) {
		const entity = this.editor.selectedEntities[0] as any;
		return map(entity);
	}
	get entityName() {
		const entities = this.editor.selectedEntities;
		const types = entities.map(e => e.type);
		const names = uniq(types).map(type => getEntityNameFromType(type)).join(', ');
		return types.length === 1 ? `${names} [${entities[0].id}]` : names;
	}
	get entityLightColor() {
		return colorToHexRGB(this.getEntityValue(e => e && e.lightColor || BLACK));
	}
	set entityLightColor(value) {
		this.editor.selectedEntities.forEach(e => e.lightColor = parseColor(value));
	}
	get entityLightSpriteColor() {
		const entity = this.editor.selectedEntities[0];
		return colorToHexRGB(entity && entity.lightSpriteColor || BLACK);
	}
	set entityLightSpriteColor(value) {
		this.editor.selectedEntities.forEach(e => e.lightSpriteColor = parseColor(value));
	}
	get entityLightSpriteX() {
		const entity = this.editor.selectedEntities[0];
		return entity && entity.lightSpriteX || 0;
	}
	set entityLightSpriteX(value) {
		this.editor.selectedEntities.forEach(e => e.lightSpriteX = value);
	}
	get entityLightSpriteY() {
		const entity = this.editor.selectedEntities[0];
		return entity && entity.lightSpriteY || 0;
	}
	set entityLightSpriteY(value) {
		this.editor.selectedEntities.forEach(e => e.lightSpriteY = value);
	}
	get entityLightScale() {
		return this.editor.selectedEntities.length ? this.editor.selectedEntities[0].lightScaleAdjust : 1;
	}
	set entityLightScale(value) {
		this.editor.selectedEntities.forEach(e => e.lightScaleAdjust = value);
	}
	get entityX() {
		return this.oneEntity.x;
	}
	set entityX(value) {
		this.moveEntity(value, this.oneEntity.y);
	}
	get entityY() {
		return this.oneEntity.y;
	}
	set entityY(value) {
		this.moveEntity(this.oneEntity.x, value);
	}
	private moveEntity(x: number, y: number) {
		const entity = this.oneEntity;
		entity.x = x;
		entity.y = y;
		const { id } = entity;
		this.game.send(server => server.editorAction({ type: 'move', entities: [{ id, x, y }] }));
	}
	editorClear() {
		if (confirm('Remove all entities placed with the editor?')) {
			this.game.send(server => server.editorAction({ type: 'clear' }));
		}
	}
	clearLocalStorage() {
		this.storage.clear();
	}
	setEngine(engine: EngineInfo) {
		this.game.engine = engine.engine;
	}
	isActiveEngine(engine: EngineInfo) {
		return this.game.engine === engine.engine;
	}
	toggleEditor() {
		this.zone.run(() => {
			this.showEditor = !this.showEditor;
			this.storage.setBoolean('show-editor', this.showEditor);

			if (!this.showEditor) {
				this.game.setEditorTool('');
			}
		});
	}
	listEntities() {
		this.game.send(server => server.editorAction({ type: 'list' }));
	}
	deleteEntities() {
		const entities = this.editor.selectedEntities.map(e => e.id);
		this.game.send(server => server.editorAction({ type: 'remove', entities }));
		this.editor.selectedEntities = [];
	}
	clearSelection() {
		this.editor.selectedEntities = [];
	}
	get selectionGroups(): SelectionGroup[] {
		const selected = this.editor.selectedEntities;
		const cache = this.groupsCache;

		if (cache && cache.key === selected && cache.length === selected.length) {
			return cache.groups;
		}

		const counts = new Map<number, number>();
		selected.forEach(e => counts.set(e.type, (counts.get(e.type) || 0) + 1));

		const groups = Array.from(counts.entries())
			.map(([type, count]) => ({ type, count, name: this.typeToName.get(type) || '' }))
			.filter(g => !!g.name)
			.sort((a, b) => b.count - a.count);

		this.groupsCache = { key: selected, length: selected.length, groups };
		return groups;
	}
	selectSameType() {
		const types = new Set(this.editor.selectedEntities.map(e => e.type));
		this.game.selectEditorEntities(this.game.map.entities.filter(e => types.has(e.type)));
	}
	selectOnly(type: number) {
		this.editor.selectedEntities = this.editor.selectedEntities.filter(e => e.type === type);
	}
	showEntitiesInfo() {
		console.log(this.editor.selectedEntities);
	}
	toggleShow(field: keyof DebugFlags) {
		(this.game.debug as any)[field] = !this.isShow(field);
		this.game.saveDebug();
	}
	isShow(field: keyof DebugFlags) {
		return !!this.game.debug[field];
	}
}

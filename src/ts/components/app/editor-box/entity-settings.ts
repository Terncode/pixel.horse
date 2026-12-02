import { Component, ChangeDetectionStrategy, Input, OnChanges, OnDestroy, NgZone, inject } from '@angular/core';
import { Subscription } from 'rxjs';
import { PonyTownGame } from '../../../client/game';
import {
	EditorEntityInfo, EditorBehaviorInfo, EditorBehaviorKind, editorBehaviorKinds, EditorEntityData, EditorBehavior
} from '../../../common/interfaces';
import { faRedo, faCheck, faCode } from '../../../client/icons';

type FieldType = 'string' | 'text' | 'number' | 'boolean';

interface ArgField {
	key: string;
	type: FieldType;
	value: any;
}

interface BehaviorDraft {
	kind: EditorBehaviorKind;
	label: string;
	hint: string;
	fixed: boolean;
	action: string;
	raw: boolean;
	json: string;
	fields: ArgField[];
}

const kindLabels: { [K in EditorBehaviorKind]: [string, string]; } = {
	interact: ['On click', 'Runs when player clicks the entity'],
	trigger: ['On enter', 'Runs when player walks into the trigger area'],
	boop: ['On boop', 'Runs when player boops the entity'],
	update: ['Every tick', 'Runs continuously on the server'],
};

const textKeys = ['text', 'message'];

function isPrimitive(value: any) {
	return value === null || ['string', 'number', 'boolean'].indexOf(typeof value) !== -1;
}

function canUseFields(args: any) {
	return !!args && typeof args === 'object' && !Array.isArray(args) && Object.keys(args).every(key => isPrimitive(args[key]));
}

function toFields(args: any): ArgField[] {
	return Object.keys(args || {}).map(key => {
		const value = args[key];
		const type: FieldType = typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' :
			textKeys.indexOf(key) !== -1 ? 'text' : 'string';
		return { key, type, value: value === null ? '' : value };
	});
}

function fromFields(fields: ArgField[]) {
	const args: any = {};

	for (const field of fields) {
		args[field.key] = field.type === 'number' ? (+field.value || 0) : field.value;
	}

	return args;
}

function stringify(value: any) {
	return value === undefined ? '' : JSON.stringify(value, null, 2);
}

function parseJSON(text: string, label: string) {
	if (!text.trim()) {
		return undefined;
	}

	try {
		return JSON.parse(text);
	}
	catch {
		throw new Error(`${label}: invalid JSON`);
	}
}

@Component({
	changeDetection: ChangeDetectionStrategy.Eager,
	standalone: false,
	selector: 'entity-settings',
	templateUrl: 'entity-settings.pug',
	styleUrls: ['entity-settings.scss'],
})
export class EntitySettings implements OnChanges, OnDestroy {
	@Input() entityId = 0;
	@Input() itemNames: string[] = [];
	readonly revertIcon = faRedo;
	readonly applyIcon = faCheck;
	readonly codeIcon = faCode;
	readonly game = inject(PonyTownGame);
	private readonly zone = inject(NgZone);
	entity: EditorEntityInfo | undefined;
	info: EditorBehaviorInfo | undefined;
	loading = false;
	error = '';
	name = '';
	tag = '';
	layer = '';
	editable = false;
	options = '';
	behaviors: BehaviorDraft[] = [];
	private original = '';
	private subscription: Subscription;
	constructor() {
		this.subscription = this.game.onEditorEntityInfo.subscribe(({ entities, info }) => this.zone.run(() => {
			const entity = entities.find(e => e.id === this.entityId);

			if (entity) {
				this.info = info;
				this.load(entity);
			}
		}));
	}
	ngOnChanges() {
		this.entity = undefined;
		this.error = '';
		this.refresh();
	}
	ngOnDestroy() {
		this.subscription.unsubscribe();
	}
	get layers() {
		return this.info ? this.info.layers : [];
	}
	get dirty() {
		try {
			return JSON.stringify(this.build()) !== this.original;
		}
		catch {
			return true;
		}
	}
	refresh() {
		if (this.entityId) {
			this.loading = true;
			this.game.send(server => server.editorAction({ type: 'inspect', entities: [this.entityId] }));
		}
	}
	actionsFor(kind: EditorBehaviorKind) {
		return this.info ? this.info.actions[kind] : [];
	}
	setAction(behavior: BehaviorDraft, action: string) {
		behavior.action = action;
		const template = this.info && this.info.templates[`${behavior.kind}:${action}`];
		this.setArgs(behavior, template === undefined ? undefined : JSON.parse(JSON.stringify(template)));
	}
	toggleRaw(behavior: BehaviorDraft) {
		if (behavior.raw) {
			const args = parseJSON(behavior.json, behavior.label);

			if (args !== undefined && !canUseFields(args)) {
				this.error = `${behavior.label}: arguments are too complex for fields`;
				return;
			}

			behavior.fields = toFields(args);
			behavior.raw = false;
		}
		else {
			behavior.json = stringify(behavior.fields.length ? fromFields(behavior.fields) : undefined);
			behavior.raw = true;
		}

		this.error = '';
	}
	revert() {
		if (this.entity) {
			this.load(this.entity);
		}
	}
	apply() {
		if (!this.entity) {
			return;
		}

		try {
			const data = this.build();
			this.error = '';
			this.game.send(server => server.editorAction({ type: 'update', id: this.entity!.id, data }));
		}
		catch (e) {
			this.error = (e as Error).message;
		}
	}
	trackKind(_: number, behavior: BehaviorDraft) {
		return behavior.kind;
	}
	private setArgs(behavior: BehaviorDraft, args: any) {
		behavior.raw = args !== undefined && !canUseFields(args);
		behavior.fields = behavior.raw ? [] : toFields(args);
		behavior.json = stringify(args);
	}
	private load(entity: EditorEntityInfo) {
		const data = entity.data;
		this.entity = entity;
		this.loading = false;
		this.error = '';
		this.name = data.name || '';
		this.tag = data.tag || '';
		this.layer = data.layer || '';
		this.editable = !!data.editable;
		this.options = stringify(data.options);
		this.behaviors = editorBehaviorKinds
			.filter(kind => kind === 'interact' ? entity.canInteract : kind === 'trigger' ? entity.canTrigger : true)
			.map(kind => {
				const def = data[kind] as EditorBehavior | undefined;
				const [label, hint] = kindLabels[kind];
				const behavior: BehaviorDraft = {
					kind, label, hint, fixed: entity.fixed.indexOf(kind) !== -1, action: def ? def.action : '',
					raw: false, json: '', fields: [],
				};
				this.setArgs(behavior, def && def.args);
				return behavior;
			});
		this.original = JSON.stringify(this.build());
	}
	private build(): EditorEntityData {
		const data: EditorEntityData = {
			name: this.name,
			tag: this.tag,
			layer: this.layer,
			editable: this.editable,
			options: parseJSON(this.options, 'Options') || null,
		};

		for (const behavior of this.behaviors) {
			if (behavior.fixed) {
				continue;
			}

			if (!behavior.action) {
				data[behavior.kind] = null;
			}
			else {
				const args = behavior.raw ? parseJSON(behavior.json, behavior.label) : fromFields(behavior.fields);
				const hasArgs = args !== undefined && !(typeof args === 'object' && args && Object.keys(args).length === 0);
				data[behavior.kind] = hasArgs ? { action: behavior.action, args } : { action: behavior.action };
			}
		}

		return data;
	}
}

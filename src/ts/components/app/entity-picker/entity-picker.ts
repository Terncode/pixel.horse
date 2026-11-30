import {
	Component, ChangeDetectionStrategy, Input, Output, EventEmitter, ElementRef, NgZone, OnDestroy, AfterViewInit,
	ViewChild, Directive, DoCheck, inject, OnChanges, ChangeDetectorRef
} from '@angular/core';
import { faTimes, faSearch } from '../../../client/icons';
import { EntityWorldState, defaultWorldState } from '../../../common/interfaces';
import { getEntityPreview, drawPreviewToCanvas, hasEntityPreview } from '../../../client/entityPreview';
import { loadAndInitSpriteSheets } from '../../../client/loadSprites';

const FRAME_BUDGET = 8;

class PreviewScheduler {
	private queue: EntityPreviewCanvas[] = [];
	private frame = 0;
	ready = false;
	constructor(private zone: NgZone) {
		loadAndInitSpriteSheets().then(() => {
			this.ready = true;
			this.schedule();
		});
	}
	add(canvas: EntityPreviewCanvas) {
		if (this.queue.indexOf(canvas) === -1) {
			this.queue.push(canvas);
			this.schedule();
		}
	}
	remove(canvas: EntityPreviewCanvas) {
		const index = this.queue.indexOf(canvas);

		if (index !== -1) {
			this.queue.splice(index, 1);
		}
	}
	private schedule() {
		if (this.ready && !this.frame && this.queue.length) {
			this.zone.runOutsideAngular(() => this.frame = requestAnimationFrame(this.process));
		}
	}
	private process = () => {
		this.frame = 0;
		const start = performance.now();

		while (this.queue.length && performance.now() - start < FRAME_BUDGET) {
			this.queue.shift()!.draw();
		}

		this.schedule();
	};
}

let scheduler: PreviewScheduler | undefined;

function getScheduler(zone: NgZone) {
	return scheduler || (scheduler = new PreviewScheduler(zone));
}

@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	standalone: false,
	selector: 'entity-picker',
	templateUrl: 'entity-picker.pug',
	styleUrls: ['entity-picker.scss'],
})
export class EntityPicker implements OnChanges, AfterViewInit, OnDestroy {
	readonly closeIcon = faTimes;
	readonly searchIcon = faSearch;
	@Input() names: string[] = [];
	@Input() selected = '';
	@Input() worldState: EntityWorldState = defaultWorldState;
	@Output() selectedChange = new EventEmitter<string>();
	@Output() close = new EventEmitter<void>();
	@ViewChild('list', { static: true }) list!: ElementRef<HTMLElement>;
	@ViewChild('searchInput', { static: true }) searchInput!: ElementRef<HTMLInputElement>;
	search = '';
	filtered: string[] = [];
	observer?: IntersectionObserver;
	private observed = new Map<Element, EntityPreviewCanvas>();
	constructor(private zone: NgZone, private cd: ChangeDetectorRef) {
	}
	ngOnChanges() {
		this.updateFiltered();
	}
	ngAfterViewInit() {
		this.zone.runOutsideAngular(() => {
			this.observer = new IntersectionObserver(entries => {
				for (const entry of entries) {
					const canvas = this.observed.get(entry.target);

					if (canvas) {
						canvas.setVisible(entry.isIntersecting);
					}
				}
			}, { root: this.list.nativeElement, rootMargin: '150px 0px' });

			this.observed.forEach((_, element) => this.observer!.observe(element));
		});

		setTimeout(() => this.searchInput.nativeElement.focus());
	}
	ngOnDestroy() {
		if (this.observer) {
			this.observer.disconnect();
		}
	}
	setSearch(value: string) {
		this.search = value || '';
		this.updateFiltered();
		this.cd.detectChanges();
	}
	select(name: string) {
		this.selected = name;
		this.zone.run(() => this.selectedChange.emit(name));
		this.cd.detectChanges();
	}
	private updateFiltered() {
		const words = this.search.toLowerCase().split(/\s+/).filter(x => !!x);
		this.filtered = (this.names || []).filter(name => {
			const lower = name.toLowerCase();
			return words.every(w => lower.indexOf(w) !== -1);
		});
	}
	closePicker() {
		this.zone.run(() => this.close.emit());
	}
	keydown(e: KeyboardEvent) {
		e.stopPropagation();

		if (e.key === 'Escape') {
			this.closePicker();
		}
		else if (e.key === 'Enter' && this.filtered.length) {
			this.select(this.filtered[0]);
		}
	}
	trackByName(_: number, name: string) {
		return name;
	}
	observe(canvas: EntityPreviewCanvas) {
		const element = canvas.element.nativeElement;
		this.observed.set(element, canvas);

		if (this.observer) {
			this.observer.observe(element);
		}
	}
	unobserve(canvas: EntityPreviewCanvas) {
		const element = canvas.element.nativeElement;
		this.observed.delete(element);

		if (this.observer) {
			this.observer.unobserve(element);
		}
	}
}

@Directive({
	standalone: false,
	selector: 'canvas[entityPreview]',
})
export class EntityPreviewCanvas implements DoCheck, OnDestroy {
	@Input() entityPreview = '';
	@Input() worldState: EntityWorldState = defaultWorldState;
	private visible: boolean;
	private drawn = '';
	private scheduler: PreviewScheduler;
	readonly element: ElementRef<HTMLCanvasElement> = inject(ElementRef);
	private picker = inject(EntityPicker, { optional: true });
	constructor() {
		this.scheduler = getScheduler(inject(NgZone));
		this.visible = !this.picker;

		if (this.picker) {
			this.picker.observe(this);
		}
	}
	ngDoCheck() {
		this.update();
	}
	ngOnDestroy() {
		this.scheduler.remove(this);

		if (this.picker) {
			this.picker.unobserve(this);
		}
	}
	setVisible(visible: boolean) {
		this.visible = visible;
		this.update();
	}
	draw() {
		const key = this.key;

		if (this.visible && this.drawn !== key) {
			this.drawn = key;
			const preview = getEntityPreview(this.entityPreview, this.worldState);
			drawPreviewToCanvas(this.element.nativeElement, preview);
			this.element.nativeElement.classList.toggle('entity-preview-empty', !preview);
		}
	}
	private get key() {
		return `${this.entityPreview}:${this.worldState.season}`;
	}
	private update() {
		if (!this.visible) {
			this.scheduler.remove(this);
		}
		else if (this.drawn !== this.key) {
			if (this.scheduler.ready && hasEntityPreview(this.entityPreview, this.worldState)) {
				this.draw();
			}
			else {
				this.scheduler.add(this);
			}
		}
	}
}

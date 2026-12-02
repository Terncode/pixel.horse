import { Directive, DoCheck, ElementRef, Input, inject } from '@angular/core';
import { TileType } from '../../../common/interfaces';
import { Season, MapType } from '../../../common/commonInterfaces';
import { getTilePreview } from '../../../client/tilePreview';
import { drawPreviewToCanvas } from '../../../client/entityPreview';
import { loadAndInitSpriteSheets } from '../../../client/loadSprites';

let spritesReady = false;

@Directive({
	standalone: false,
	selector: 'canvas[tilePreview]',
})
export class TilePreviewCanvas implements DoCheck {
	@Input() tilePreview: TileType = TileType.None;
	@Input() season: Season = Season.Summer;
	@Input() mapType: MapType = MapType.None;
	private readonly element: ElementRef<HTMLCanvasElement> = inject(ElementRef);
	private drawn = '';
	constructor() {
		if (!spritesReady) {
			loadAndInitSpriteSheets().then(() => {
				spritesReady = true;
				this.ngDoCheck();
			});
		}
	}
	ngDoCheck() {
		const key = `${this.tilePreview}:${this.season}:${this.mapType}`;

		if (spritesReady && this.drawn !== key) {
			this.drawn = key;
			drawPreviewToCanvas(this.element.nativeElement, getTilePreview(this.tilePreview, this.season, this.mapType));
		}
	}
}

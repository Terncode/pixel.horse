import './bootstrap-common';
import { platformBrowser } from '@angular/platform-browser';
import { AppModule } from './components/app/app.module';
import { host, local } from './client/data';

if (DEVELOPMENT || local || host === `${location.protocol}//${location.host}/`) {
	platformBrowser().bootstrapModule(AppModule, { preserveWhitespaces: true });
}

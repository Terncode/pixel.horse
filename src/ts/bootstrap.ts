import './bootstrap-common';
import { platformBrowser } from '@angular/platform-browser';
import { AppModule } from './components/app/app.module';
import { host, local } from './client/data';

if (DEVELOPMENT || local || host === `${location.protocol}//${location.host}/`) {
	if (window.opener && window.opener.postMessage && window.URL) {
		const path = location.href.replace(host, '');
		window.opener.postMessage({ type: 'loaded-page', path }, '*');
	}

	platformBrowser().bootstrapModule(AppModule, { preserveWhitespaces: true });
}

import { Router } from 'express';
import fs from 'fs';
import * as path from 'path';
import { times } from 'lodash';
import { randomString } from '../../common/stringUtils';
import { execFileAsync } from '../serverUtils';
import { offline as createOffline, handleJSON, handleError, auth, limit } from '../requestUtils';
import * as paths from '../paths';
import { findAllCharacters, IAccount } from '../db';
import { createGetAccountCharacters } from '../api/account';
import { Settings, ServerConfig } from '../../common/adminInterfaces';
import { World } from '../world';
import { ToolsMapInfo } from '../../components/tools/tools-map/tools-map';
import { flatten } from '../../common/utils';
import { serializeMap } from '../serverMap';

function isValidAnimationFileName(name: unknown): name is string {
	return typeof name === 'string' && /^[a-z0-9]{10}(\.png|\.gif)?$/.test(name);
}

function toIntInRange(value: unknown, defaultValue: number, min: number, max: number) {
	const number = typeof value === 'number' ? value : (typeof value === 'string' ? parseInt(value, 10) : NaN);
	return isFinite(number) ? Math.min(Math.max(Math.floor(number), min), max) : defaultValue;
}

export default function (server: ServerConfig, settings: Settings, world: World | undefined) {
	const offline = createOffline(settings);
	const app = Router();

	app.use(auth);

	app.get('/ponies', offline, (req, res) => {
		handleJSON(server, req, res, createGetAccountCharacters(findAllCharacters)(req.user as IAccount));
	});

	app.get<{ id: string }>('/animation/:id', offline, (req, res) => {
		const id = req.params.id;

		if (!isValidAnimationFileName(id)) {
			res.sendStatus(404);
			return;
		}

		res.sendFile(id, { root: paths.store }, error => {
			if (error && !res.headersSent) {
				res.sendStatus(404);
			}
		});
	});

	app.post('/animation', offline, limit(30, 60), (req, res) => {
		const animation = req.body.animation;

		if (!animation || typeof animation !== 'object') {
			res.sendStatus(400);
			return;
		}

		const name = randomString(10);
		const filePath = path.join(paths.store, name);

		fs.writeFileAsync(filePath, JSON.stringify(animation), 'utf8')
			.then(() => res.send({ name }))
			.catch(handleError(server, req, res));
	});

	app.post('/animation-gif', offline, limit(30, 60), (req, res) => {
		const image = req.body.image;
		const width = toIntInRange(req.body.width, 80, 1, 4096);
		const height = toIntInRange(req.body.height, 80, 1, 4096);
		const fps = toIntInRange(req.body.fps, 24, 1, 100);
		const remove = toIntInRange(req.body.remove, 0, 0, 1000);

		if (typeof image !== 'string' || !/^data:image\/(png|gif);base64,/.test(image)) {
			res.sendStatus(400);
			return;
		}

		const name = randomString(10);
		const filePath = path.join(paths.store, name + '.png');
		const buffer = Buffer.from(image.substr(image.indexOf(',') + 1), 'base64');
		const magick = /^win/.test(process.platform) ? 'magick' : 'convert';
		const args = [
			'-dispose', 'Background', '-delay', `${100 / fps}`, '-loop', '0', filePath,
			'-crop', `${width}x${height}`, '+repage', ...times(remove, () => '+delete'),
			filePath.replace(/png$/, 'gif'),
		];

		fs.writeFileAsync(filePath, buffer)
			.then(() => execFileAsync(magick, args))
			.then(() => res.send({ name }))
			.catch(handleError(server, req, res));
	});

	app.get('/maps', offline, (_, res) => {
		if (world) {
			res.json(world.maps.map(m => m.id));
		}
		else {
			res.sendStatus(400);
		}
	});

	app.get('/map', offline, (req, res) => {
		if (world) {
			const id = req.query.map || '';
			const map = world.maps.find(m => m.id === id);

			if (map) {
				const mapInfo: ToolsMapInfo = {
					...serializeMap(map),
					defaultTile: map.defaultTile,
					type: map.type,
					info: {
						season: world.season,
						entities: flatten(map.regions.map(r => r.entities))
							.map(({ type, x, y, order, id }) => ({ type, x, y, order, id })),
					},
				};

				res.json(mapInfo);
				return;
			}
		}

		res.sendStatus(400);
	});

	return app;
}

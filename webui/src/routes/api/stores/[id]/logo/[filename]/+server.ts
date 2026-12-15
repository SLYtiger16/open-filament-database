import type { RequestHandler } from './$types';
import { PUBLIC_APP_MODE } from '$app/env/public';
import { readLogo } from '#lib/server/logoHandler.ts';
import { proxyLogoToCloud } from '#lib/server/cloudProxy.ts';
import { STORES_DIR, normalizeStoreId } from '#lib/server/entityConfig.ts';

export const GET: RequestHandler = async ({ params }) => {
	if (PUBLIC_APP_MODE === 'cloud') {
		return proxyLogoToCloud('store', params.filename);
	}

	try {
		const normalizedId = await normalizeStoreId(STORES_DIR, params.id);
		return readLogo(normalizedId, params.filename, 'store');
	} catch (error) {
		console.error(`Error reading logo for store ${params.id}:`, error);
		return new Response('Not found', { status: 404 });
	}
};

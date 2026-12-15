import { json, error, type RequestEvent } from '@sveltejs/kit';
import { PUBLIC_DEBUG } from '$app/env/public';
import { getServerLogs } from '#lib/server/debugLog.ts';

export function GET({ url }: RequestEvent) {
	if (PUBLIC_DEBUG !== 'true') {
		throw error(404, 'Not found');
	}

	const since = url.searchParams.get('since');
	const entries = getServerLogs(since ? Number(since) : undefined);
	return json(entries);
}

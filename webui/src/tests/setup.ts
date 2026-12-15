import '@testing-library/jest-dom/vitest';
import { vi, beforeEach } from 'vitest';

// Mock localStorage
const localStorageMock = (() => {
	let store: Record<string, string> = {};

	return {
		getItem: vi.fn((key: string) => store[key] || null),
		setItem: vi.fn((key: string, value: string) => {
			store[key] = value;
		}),
		removeItem: vi.fn((key: string) => {
			delete store[key];
		}),
		clear: vi.fn(() => {
			store = {};
		}),
		get length() {
			return Object.keys(store).length;
		},
		key: vi.fn((index: number) => Object.keys(store)[index] || null),
		// Test helpers
		_getStore: () => ({ ...store }),
		_setStore: (newStore: Record<string, string>) => {
			store = { ...newStore };
		},
		_reset: () => {
			store = {};
			localStorageMock.getItem.mockClear();
			localStorageMock.setItem.mockClear();
			localStorageMock.removeItem.mockClear();
			localStorageMock.clear.mockClear();
		}
	};
})();

Object.defineProperty(globalThis, 'localStorage', {
	value: localStorageMock,
	writable: true
});

// Mock fetch
const mockFetch = vi.fn();
globalThis.fetch = mockFetch;

// Reset mocks before each test
beforeEach(() => {
	localStorageMock._reset();
	mockFetch.mockReset();
});

// Export for use in tests
export { localStorageMock, mockFetch };

// Keep environment overrides live when tests mutate configuration between requests.
vi.mock('$app/env', async () => await import('$app/environment'));
vi.mock('$app/env/public', async () => {
	const { env } = await import('$env/dynamic/public');
	return Object.defineProperties({}, Object.fromEntries(
		["PUBLIC_APP_MODE", "PUBLIC_API_BASE_URL", "PUBLIC_DEBUG", "PUBLIC_SIMPLYPRINT_CLIENT_ID", "PUBLIC_GITHUB_CLIENT_ID", "PUBLIC_CACHE_ENABLED", "PUBLIC_CACHE_TTL_DEFAULT", "PUBLIC_CACHE_TTL_SCHEMAS", "PUBLIC_CACHE_TTL_INDEX", "PUBLIC_CACHE_TTL_ENTITY", "PUBLIC_WRAPPER_NAME"].map((key) => [key, { enumerable: true, get: () => (env as Record<string, string | undefined>)[key] }])
	));
});
vi.mock('$app/env/private', async () => {
	const { env } = await import('$env/dynamic/private');
	return Object.defineProperties({}, Object.fromEntries(
		["GITHUB_UPSTREAM_OWNER", "GITHUB_UPSTREAM_REPO", "SIMPLYPRINT_API_URL", "SIMPLYPRINT_BASE_URL", "SIMPLYPRINT_REDIRECT_URI", "SIMPLYPRINT_CLIENT_SECRET", "GITHUB_REDIRECT_URI", "GITHUB_CLIENT_SECRET", "ANON_BOT_ENABLED", "DATABASE_URL", "DATABASE_SSL", "ZEPTOMAIL_TOKEN", "ZEPTOMAIL_API_URL", "ZEPTOMAIL_FROM_ADDRESS", "ZEPTOMAIL_FROM_NAME", "GITHUB_APP_ID", "GITHUB_APP_PRIVATE_KEY", "GITHUB_APP_INSTALLATION_ID", "ANON_RATE_LIMIT_PER_HOUR", "WEBHOOK_URL_SUBMITTED", "WEBHOOK_URL_MERGED", "WEBHOOK_URL_CLOSED", "WEBHOOK_URL_CHANGES_REQUESTED", "WEBHOOK_SECRET", "GITHUB_WEBHOOK_SECRET"].map((key) => [key, { enumerable: true, get: () => (env as Record<string, string | undefined>)[key] }])
	));
});

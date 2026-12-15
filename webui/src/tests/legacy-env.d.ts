declare module '$app/environment' { export const browser: boolean; export const dev: boolean; export const building: boolean; export const version: string; }
declare module '$env/dynamic/public' { export const env: Record<string, string | undefined>; }
declare module '$env/dynamic/private' { export const env: Record<string, string | undefined>; }

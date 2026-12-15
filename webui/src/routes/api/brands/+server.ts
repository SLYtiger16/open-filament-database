import { createListHandler } from '#lib/server/entityCrud.ts';
import { ENTITY_CONFIGS } from '#lib/server/entityConfig.ts';

export const GET = createListHandler(ENTITY_CONFIGS.brand);

import { createListHandler, createPostHandler } from '#lib/server/entityCrud.ts';
import { ENTITY_CONFIGS } from '#lib/server/entityConfig.ts';

const config = ENTITY_CONFIGS.material;

export const GET = createListHandler(config);
export const POST = createPostHandler(config);

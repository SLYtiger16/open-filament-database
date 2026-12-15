<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import type { Variant, Store, Filament } from '#lib/types/database.ts';
	import {
		Modal,
		MessageBanner,
		DeleteEntityModal,
		Button,
		EntityActionDropdown,
		CloudCompareModal
	} from '#lib/components/ui/index.ts';
	import { SubmittedBanner, SustainabilityDisplay } from '#lib/components/entity/index.ts';
	import { VariantForm } from '#lib/components/forms/index.ts';
	import { BackButton } from '#lib/components/actions/index.ts';
	import { DataDisplay } from '#lib/components/layout/index.ts';
	import { createMessageHandler } from '#lib/utils/messageHandler.svelte.ts';
	import { createEntityState } from '#lib/utils/entityState.svelte.ts';
	import { createDeleteFlow } from '#lib/utils/useDeleteFlow.svelte.ts';
	import { generateSlug } from '#lib/services/entityService.ts';
	import { db } from '#lib/services/database.ts';
	import { untrack } from 'svelte';
	import { useChangeTracking } from '#lib/stores/environment.ts';
	import { changes } from '#lib/stores/changes.ts';
	import { getTraitLabel } from '#lib/config/traitConfig.ts';
	import { prepareDuplicateData } from '#lib/services/clipboardService.ts';
	import { formDrafts } from '#lib/stores/formDrafts.ts';
	import {
		collectSiblingFibers,
		checkFiberConflict,
		fibersFromTraits
	} from '#lib/utils/fiberConflict.ts';
	import { trueTraitKeys } from '#lib/utils/traitSuggestions.ts';
	import { findSharedPurchaseLinks, containerMaterialOf } from '#lib/utils/dataQuality.ts';
	import { colorHexList, colorSwatchStyle, formatColorHex } from '#lib/utils/colorHex.ts';

	let brandId: string = $derived(page.params.brand!);
	let materialType: string = $derived(page.params.material!);
	let filamentId: string = $derived(page.params.filament!);
	let variantSlug: string = $derived(page.params.variant!);
	let variantEditDraftKey = $derived(
		`edit:variant:${brandId}:${materialType}:${filamentId}:${variantSlug}`
	);
	let variantCreateDraftKey = $derived(`create:variant:${brandId}:${materialType}:${filamentId}`);
	let loadGeneration = 0;
	let variant: Variant | null = $state(null);
	let originalVariant: Variant | null = $state(null);
	let siblingVariants: Variant[] = $state([]);
	/** Parent filament, for the sustainability data a variant inherits or overrides. */
	let parentFilament: Filament | null = $state(null);
	let stores: Store[] = $state([]);
	let loading: boolean = $state(true);
	let error: string | null = $state(null);

	// Duplicate variant state
	let duplicateVariantError: string | null = $state(null);

	// Fibers (carbon / glass) established by the OTHER variants of this filament — used
	// to stop the filament mixing CF and GF. Editing excludes this variant itself; a
	// new (duplicate/paste) variant counts every existing sibling. Siblings are loaded
	// lazily (only when a create/edit modal opens), not on every page view.
	let editSiblingFibers = $derived(collectSiblingFibers(siblingVariants, variantSlug));
	let newVariantSiblingFibers = $derived(collectSiblingFibers(siblingVariants));

	// Sibling display names, for the Title Case nudge. Same split as the fiber sets: an
	// edit compares against every OTHER variant, a new one against all of them.
	let editSiblingNames = $derived(
		siblingVariants.filter((v) => (v.slug ?? v.id) !== variantSlug).map((v) => v.name)
	);
	let newVariantSiblingNames = $derived(siblingVariants.map((v) => v.name));

	// Traits carried by each sibling, for the "every other colour has this" suggestion.
	// Same edit/new split again.
	let editSiblingTraits = $derived(
		siblingVariants.filter((v) => (v.slug ?? v.id) !== variantSlug).map(trueTraitKeys)
	);
	let newVariantSiblingTraits = $derived(siblingVariants.map(trueTraitKeys));

	// Purchase links this filament reuses across three or more colours, mapped to the
	// OTHER colours using each one. Same detector the filament page's banner uses, so
	// the in-form hint never disagrees with the list it was reached from.
	function ownersExcluding(exclude?: string): Record<string, string[]> {
		const owners: Record<string, string[]> = {};
		for (const link of findSharedPurchaseLinks(siblingVariants)) {
			const others = link.variantIds
				.map((id, i) => ({ id, name: link.variantNames[i] }))
				.filter((v) => v.id !== exclude)
				.map((v) => v.name);
			if (others.length > 0) owners[link.url] = others;
		}
		return owners;
	}

	let editSharedLinkOwners = $derived(ownersExcluding(variantSlug));
	let newVariantSharedLinkOwners = $derived(ownersExcluding());

	// Which filament's siblings are currently loaded, so we fetch at most once per page.
	let siblingsLoadedFor: string | null = null;

	async function ensureSiblingsLoaded() {
		const key = `${brandId}/${materialType}/${filamentId}`;
		if (siblingsLoadedFor === key) return;
		siblingsLoadedFor = key;
		try {
			siblingVariants = (await db.loadVariants(brandId, materialType, filamentId)) || [];
		} catch {
			siblingVariants = [];
		}
	}

	// Fetch sibling variants the first time any variant-editing modal opens.
	$effect(() => {
		if (entityState.showEditModal || entityState.showDuplicateModal || entityState.showPasteModal) {
			ensureSiblingsLoaded();
		}
	});

	function getStoreName(storeId: string): string {
		const store = stores.find((s) => s.id === storeId);
		return store?.name || storeId;
	}

	const messageHandler = createMessageHandler();

	const entityState = createEntityState({
		getEntityPath: () =>
			variant
				? `brands/${brandId}/materials/${materialType}/filaments/${filamentId}/variants/${variant.slug}`
				: null,
		getEntity: () => variant
	});

	const deleteFlow = createDeleteFlow(messageHandler);

	// Load data when route parameters change
	$effect(() => {
		const params = { brandId, materialType, filamentId, variantSlug };
		const gen = ++loadGeneration;

		loading = true;
		error = null;
		entityState.showEditModal = false;
		// New filament context — force sibling reload the next time a modal opens.
		siblingsLoadedFor = null;
		siblingVariants = [];

		(async () => {
			try {
				const [variantData, storesData] = await Promise.all([
					db.getVariant(params.brandId, params.materialType, params.filamentId, params.variantSlug),
					db.loadStores()
				]);

				if (gen !== loadGeneration) return;

				if (!variantData) {
					// Check if this was locally deleted
					const variantPath = `brands/${params.brandId}/materials/${params.materialType}/filaments/${params.filamentId}/variants/${params.variantSlug}`;
					const change = untrack(() => $changes.get(variantPath));
					if (untrack(() => $useChangeTracking) && change?.operation === 'delete') {
						error =
							'This variant has been deleted in your local changes. Export your changes to finalize the deletion.';
					} else {
						error = 'Variant not found';
					}
					loading = false;
					return;
				}

				variant = variantData;
				originalVariant = structuredClone(variantData);
				stores = storesData;

				// Non-fatal: without it the page shows only the variant's own data.
				db.getFilament(params.brandId, params.materialType, params.filamentId)
					.then((f) => {
						if (gen === loadGeneration) parentFilament = f;
					})
					.catch(() => {});
			} catch (e) {
				if (gen !== loadGeneration) return;
				error = e instanceof Error ? e.message : 'Failed to load variant';
			} finally {
				if (gen === loadGeneration) {
					loading = false;
				}
			}
		})();
	});

	async function handleSubmit(data: any) {
		if (!variant) return;

		entityState.saving = true;
		messageHandler.clear();

		try {
			const existingSlug = variant.slug || variant.id;

			// A filament can't mix carbon fiber and glass fiber across its variants.
			// Ensure siblings are loaded first (they load lazily on modal open).
			await ensureSiblingsLoaded();
			const fiberConflict = checkFiberConflict(
				fibersFromTraits(data.traits),
				collectSiblingFibers(siblingVariants, existingSlug)
			);
			if (fiberConflict) {
				messageHandler.showError(fiberConflict.message);
				entityState.saving = false;
				return;
			}

			const updatedVariant = {
				...variant,
				...data,
				id: existingSlug,
				slug: existingSlug
			} as Variant;
			const success = await db.saveVariant(
				brandId,
				materialType,
				filamentId,
				existingSlug,
				updatedVariant,
				originalVariant ?? variant
			);

			if (success) {
				variant = updatedVariant;
				messageHandler.showSuccess('Variant saved successfully!');
				formDrafts.clear(variantEditDraftKey);
				entityState.closeEdit();
			} else {
				messageHandler.showError('Failed to save variant');
			}
		} catch (e) {
			messageHandler.showError(e instanceof Error ? e.message : 'Failed to save variant');
		} finally {
			entityState.saving = false;
		}
	}

	function openDeleteVariant() {
		if (!variant) return;
		deleteFlow.open({
			type: 'variant',
			path: `brands/${brandId}/materials/${materialType}/filaments/${filamentId}/variants/${variantSlug}`,
			label: 'Variant',
			name: variant.name,
			uuid: variant.uuid,
			movedFrom: variant.moved_from,
			deleteFn: () => db.deleteVariant(brandId, materialType, filamentId, variantSlug, variant!),
			navigateOnDelete: `/brands/${brandId}/${materialType}/${filamentId}`
		});
	}

	// Duplicate variant handler
	async function handleDuplicateVariantSubmit(data: any) {
		entityState.creating = true;
		duplicateVariantError = null;

		try {
			const newSlug = generateSlug(data.name);
			const siblingVariants = await db.loadVariants(brandId, materialType, filamentId);
			const dup = siblingVariants.find(
				(v) =>
					(v.slug ?? v.id).toLowerCase() === newSlug ||
					v.name.toLowerCase() === data.name.trim().toLowerCase()
			);
			if (dup) {
				duplicateVariantError = `Variant "${data.name}" already exists`;
				entityState.creating = false;
				return;
			}
			// A filament can't mix carbon fiber and glass fiber across its variants.
			await ensureSiblingsLoaded();
			const fiberConflict = checkFiberConflict(
				fibersFromTraits(data.traits),
				collectSiblingFibers(siblingVariants)
			);
			if (fiberConflict) {
				duplicateVariantError = fiberConflict.message;
				entityState.creating = false;
				return;
			}

			const result = await db.createVariant(brandId, materialType, filamentId, data);

			if (result.success && result.variantSlug) {
				messageHandler.showSuccess('Variant duplicated successfully!');
				formDrafts.clear(variantCreateDraftKey);
				entityState.closeDuplicate();
				goto(`/brands/${brandId}/${materialType}/${filamentId}/${result.variantSlug}`);
			} else {
				duplicateVariantError = 'Failed to create variant';
			}
		} catch (e) {
			duplicateVariantError = e instanceof Error ? e.message : 'Failed to duplicate variant';
		} finally {
			entityState.creating = false;
		}
	}

	function getActiveTraits(traits: Record<string, boolean> | undefined): string[] {
		if (!traits) return [];
		return Object.entries(traits)
			.filter(([_, value]) => value === true)
			.map(([key]) => key);
	}
</script>

<svelte:head>
	<title>{variant ? `${variant.name}` : 'Variant Not Found'}</title>
</svelte:head>

<div class="container mx-auto max-w-4xl px-4 py-8">
	<div class="mb-6">
		<BackButton href="/brands/{brandId}/{materialType}/{filamentId}" label="Filament" />
	</div>

	<DataDisplay {loading} {error} data={variant}>
		{#snippet children(variantData)}
			<header class="mb-6">
				<div class="mb-2 flex items-center gap-3">
					<div
						class="h-12 w-12 rounded-full border-2 border-border"
						style={colorSwatchStyle(variantData.color_hex)}
						title={formatColorHex(variantData.color_hex)}
					></div>
					<div>
						<h1 class="text-3xl font-bold">{variantData.name}</h1>
						{#if variantData.discontinued}
							<span class="rounded-full bg-destructive/10 px-3 py-1 text-sm text-destructive"
								>Discontinued</span
							>
						{/if}
					</div>
				</div>
				<p class="text-muted-foreground">ID: {variantData.slug || variantData.id}</p>
			</header>

			{#if entityState.hasLocalChanges}
				<MessageBanner type="info" message="Local changes - export to save" />
			{:else if entityState.submittedEntry}
				<SubmittedBanner entry={entityState.submittedEntry} />
			{/if}

			{#if messageHandler.message}
				<MessageBanner type={messageHandler.type} message={messageHandler.message} />
			{/if}

			<div class="rounded-lg border border-border bg-card p-6">
				<div class="mb-4 flex items-center justify-between">
					<h2 class="text-xl font-semibold">Variant Details</h2>
					<div class="flex gap-2">
						<Button onclick={entityState.openEdit} variant="primary">Edit</Button>
						<EntityActionDropdown
							entityType="variant"
							entityData={variantData}
							entityPath="brands/{brandId}/materials/{materialType}/filaments/{filamentId}/variants/{variantSlug}"
							isLocalCreate={entityState.isLocalCreate}
							onDuplicate={(data) => {
								formDrafts.clear(variantCreateDraftKey);
								entityState.openDuplicate(data);
							}}
							onPaste={(data) => {
								formDrafts.clear(variantCreateDraftKey);
								entityState.openPaste(data);
							}}
							onDelete={openDeleteVariant}
							onViewDiff={entityState.openCloudCompare}
							parentNames={{ brand: '', material: '', filament: '' }}
						/>
					</div>
				</div>

				<dl class="space-y-4">
					<div>
						<dt class="text-sm font-medium text-muted-foreground">Color Name</dt>
						<dd class="mt-1 text-lg">{variantData.name}</dd>
					</div>
					<div>
						<dt class="text-sm font-medium text-muted-foreground">Slug</dt>
						<dd class="mt-1">{variantData.slug}</dd>
					</div>
					<div>
						<dt class="text-sm font-medium text-muted-foreground">
							{colorHexList(variantData.color_hex).length > 1 ? 'Colors' : 'Color'}
						</dt>
						<dd class="mt-1 flex flex-wrap items-center gap-2">
							{#each colorHexList(variantData.color_hex) as hex, i (i)}
								<div class="flex items-center gap-2">
									<div
										class="h-8 w-8 rounded border-2 border-border"
										style="background-color: {hex}"
									></div>
									<span class="font-mono">{hex}</span>
								</div>
							{/each}
						</dd>
					</div>
					{#if variantData.transmission_distance !== undefined && variantData.transmission_distance !== null}
						<div>
							<dt class="text-sm font-medium text-muted-foreground">Transmission Distance</dt>
							<dd class="mt-1">{variantData.transmission_distance} mm</dd>
						</div>
					{/if}
					<div>
						<dt class="text-sm font-medium text-muted-foreground">Status</dt>
						<dd class="mt-1">
							{variantData.discontinued ? 'Discontinued' : 'Active'}
						</dd>
					</div>
					{#if getActiveTraits(variantData.traits).length > 0}
						{@const activeTraits = getActiveTraits(variantData.traits)}
						<div>
							<dt class="mb-2 text-sm font-medium text-muted-foreground">Traits</dt>
							<dd class="flex flex-wrap gap-1.5">
								{#each activeTraits as trait}
									<span class="rounded-full bg-primary/10 px-2 py-1 text-sm text-primary">
										{getTraitLabel(trait)}
									</span>
								{/each}
							</dd>
						</div>
					{/if}
					{#if (variantData as any).color_standards && Object.values((variantData as any).color_standards as Record<string, string>).some((v) => v)}
						{@const colorStandardsEntries = Object.entries(
							(variantData as any).color_standards as Record<string, string>
						).filter(([, v]) => v)}
						<div>
							<dt class="mb-2 text-sm font-medium text-muted-foreground">Color Standards</dt>
							<dd class="flex flex-wrap gap-1.5">
								{#each colorStandardsEntries as [key, value]}
									<span class="rounded bg-muted px-2 py-1 text-sm text-foreground">
										<span class="font-medium uppercase">{key}</span>
										<span class="ml-1 font-mono">{value}</span>
									</span>
								{/each}
							</dd>
						</div>
					{/if}
					{#if Object.keys(variantData.sustainability ?? {}).length > 0 || Object.keys(parentFilament?.sustainability ?? {}).length > 0}
						<div>
							<dt class="mb-2 text-sm font-medium text-muted-foreground">Sustainability</dt>
							<dd>
								<SustainabilityDisplay
									sustainability={variantData.sustainability}
									filament={parentFilament?.sustainability}
								/>
							</dd>
						</div>
					{/if}
				</dl>

				{#if variantData.sizes && variantData.sizes.length > 0}
					<div class="mt-6 border-t border-border pt-6">
						<h3 class="mb-4 text-lg font-semibold">Available Sizes ({variantData.sizes.length})</h3>
						<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
							{#each variantData.sizes as size, index}
								<div class="rounded-lg bg-muted/50 p-4">
									<div class="mb-2 flex items-center justify-between">
										<span class="font-medium">{size.filament_weight}g / {size.diameter}mm</span>
										{#if size.discontinued}
											<span class="rounded bg-destructive/10 px-2 py-0.5 text-xs text-destructive"
												>Discontinued</span
											>
										{/if}
										{#if containerMaterialOf(size) === 'refill'}
											<span class="rounded bg-primary/10 px-2 py-0.5 text-xs text-primary"
												>Refill</span
											>
										{/if}
									</div>
									<dl class="space-y-1 text-sm text-muted-foreground">
										{#if size.empty_spool_weight}
											<div>Empty spool: {size.empty_spool_weight}g</div>
										{/if}
										{#if size.spool_core_diameter}
											<div>Core diameter: {size.spool_core_diameter}mm</div>
										{/if}
										{#if size.gtin}
											<div>GTIN: {size.gtin}</div>
										{/if}
										{#if size.article_number}
											<div>Article #: {size.article_number}</div>
										{/if}
										{#if size.container_material && size.container_material !== 'refill'}
											<div>Container: {size.container_material}</div>
										{/if}
										{#if size.container_details}
											{@const cd = size.container_details}
											<div>
												Container details:
												{[
													cd.recycled_pct != null
														? `${cd.pct_qualifier === 'at_least' ? 'at least ' : cd.pct_qualifier === 'up_to' ? 'up to ' : ''}${cd.recycled_pct}% recycled`
														: null,
													...(cd.certifications ?? [])
												]
													.filter(Boolean)
													.join(' · ')}

												<a
													href={cd.source_url}
													target="_blank"
													rel="noopener noreferrer"
													class="text-primary hover:underline"
													title={cd.source_quote}>source</a
												>
											</div>
										{/if}
										{#if size.purchase_links && size.purchase_links.length > 0}
											<div class="mt-2">
												<span class="text-foreground">Purchase links:</span>
												<ul class="mt-1 list-inside list-disc">
													{#each size.purchase_links as link}
														<li>
															<a
																href={link.url}
																target="_blank"
																rel="noopener noreferrer"
																class="text-primary hover:underline"
															>
																{getStoreName(link.store_id)}
															</a>
														</li>
													{/each}
												</ul>
											</div>
										{/if}
									</dl>
								</div>
							{/each}
						</div>
					</div>
				{/if}
			</div>
		{/snippet}
	</DataDisplay>
</div>

<Modal
	show={entityState.showEditModal}
	title="Edit Variant"
	onClose={entityState.closeEdit}
	maxWidth="5xl"
>
	{#if variant}
		<div class="h-[70vh]">
			<VariantForm
				{variant}
				draftKey={variantEditDraftKey}
				filamentName={filamentId}
				{materialType}
				siblingFibers={[...editSiblingFibers]}
				siblingNames={editSiblingNames}
				siblingTraits={editSiblingTraits}
				sharedLinkOwners={editSharedLinkOwners}
				filamentSustainability={parentFilament?.sustainability}
				onSubmit={handleSubmit}
				saving={entityState.saving}
			/>
		</div>
	{/if}
</Modal>

<DeleteEntityModal
	show={deleteFlow.show}
	source={deleteFlow.source}
	isLocalCreate={deleteFlow.isLocalCreate}
	cascadeWarning={deleteFlow.cascadeWarning}
	busy={deleteFlow.busy}
	resolving={deleteFlow.resolving}
	error={deleteFlow.error}
	onClose={deleteFlow.close}
	onConfirm={deleteFlow.confirm}
/>

<!-- Duplicate Variant Modal -->
<Modal
	show={entityState.showDuplicateModal}
	title="Duplicate Variant"
	onClose={entityState.closeDuplicate}
	maxWidth="5xl"
>
	{#if duplicateVariantError}
		<MessageBanner type="error" message={duplicateVariantError} />
	{/if}
	{#if entityState.duplicateData}
		<div class="h-[70vh]">
			<VariantForm
				variant={entityState.duplicateData}
				draftKey={variantCreateDraftKey}
				filamentName={filamentId}
				{materialType}
				siblingFibers={[...newVariantSiblingFibers]}
				siblingNames={newVariantSiblingNames}
				siblingTraits={newVariantSiblingTraits}
				sharedLinkOwners={newVariantSharedLinkOwners}
				filamentSustainability={parentFilament?.sustainability}
				onSubmit={handleDuplicateVariantSubmit}
				saving={entityState.creating}
			/>
		</div>
	{/if}
</Modal>

<!-- Paste Variant Modal -->
<Modal
	show={entityState.showPasteModal}
	title="Paste Variant"
	onClose={entityState.closePaste}
	maxWidth="5xl"
>
	{#if duplicateVariantError}
		<MessageBanner type="error" message={duplicateVariantError} />
	{/if}
	{#if entityState.pasteData}
		<div class="h-[70vh]">
			<VariantForm
				variant={entityState.pasteData}
				draftKey={variantCreateDraftKey}
				filamentName={filamentId}
				{materialType}
				siblingFibers={[...newVariantSiblingFibers]}
				siblingNames={newVariantSiblingNames}
				siblingTraits={newVariantSiblingTraits}
				sharedLinkOwners={newVariantSharedLinkOwners}
				filamentSustainability={parentFilament?.sustainability}
				onSubmit={handleDuplicateVariantSubmit}
				saving={entityState.creating}
			/>
		</div>
	{/if}
</Modal>

<!-- Cloud Compare Modal -->
<CloudCompareModal
	show={entityState.showCloudCompareModal}
	onClose={entityState.closeCloudCompare}
	title="Compare Variant with Cloud"
	currentData={variant}
	apiPath="/api/brands/{brandId}/materials/{materialType}/filaments/{filamentId}/variants/{variantSlug}"
/>

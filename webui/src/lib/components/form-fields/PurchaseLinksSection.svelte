<script lang="ts">
	import type { Store } from '#lib/types/database.ts';
	import { Button } from '#lib/components/ui/index.ts';
	import PurchaseLinkCard from './PurchaseLinkCard.svelte';

	interface PurchaseLinkWithId {
		id: number;
		value: {
			store_id: string;
			url: string;
		};
	}

	interface Props {
		links: PurchaseLinkWithId[];
		stores: Store[];
		sizeId: number;
		sizeIndex: number;
		onAddLink: () => void;
		onRemoveLink: (linkIndex: number) => void;
		/** Other colours of this filament already using a given URL. */
		sharedWith?: (url: string) => string[];
	}

	let {
		links = $bindable([]),
		stores,
		sizeId,
		sizeIndex,
		onAddLink,
		onRemoveLink,
		sharedWith
	}: Props = $props();
</script>

<div class="mt-2 border-t pt-2">
	<div class="mb-2 flex items-center justify-between">
		<span class="text-xs font-medium text-muted-foreground">Purchase Links</span>
		<Button
			type="button"
			onclick={onAddLink}
			title="Add purchase link to size {sizeIndex + 1}"
			variant="secondary"
			size="sm"
		>
			+ Add Link
		</Button>
	</div>

	{#if links.length > 0}
		{#each links as link, linkIndex (link.id)}
			<PurchaseLinkCard
				bind:storeId={link.value.store_id}
				bind:url={link.value.url}
				{stores}
				index={linkIndex}
				{sizeId}
				linkId={link.id}
				onRemove={() => onRemoveLink(linkIndex)}
				sharedWithVariants={sharedWith?.(link.value.url) ?? []}
			/>
		{/each}
	{:else}
		<p class="py-2 text-center text-xs text-muted-foreground">No purchase links added.</p>
	{/if}
</div>

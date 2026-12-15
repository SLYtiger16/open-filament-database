<script lang="ts">
	import Tooltip from './Tooltip.svelte';
	import { Button } from '#lib/components/ui/index.ts';
	import CloseIcon from '#lib/components/icons/CloseIcon.svelte';
	import { INPUT_CLASSES, LABEL_CLASSES } from '#lib/styles/formStyles.ts';

	interface Props {
		tags: string[];
		label?: string;
		tooltip?: string;
		placeholder?: string;
	}

	let { tags = $bindable([]), label = '', tooltip = '', placeholder = 'Add...' }: Props = $props();
	let newTag = $state('');

	function handleAdd() {
		if (newTag.trim() && !tags.includes(newTag.trim())) {
			tags = [...tags, newTag.trim()];
			newTag = '';
		}
	}

	function handleRemove(tag: string) {
		tags = tags.filter((t: string) => t !== tag);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			handleAdd();
		}
	}
</script>

<div>
	{#if label}
		<label class={LABEL_CLASSES}>
			{label}
			{#if tooltip}<Tooltip text={tooltip} />{/if}
		</label>
	{/if}
	<div class="mb-2 flex gap-2">
		<input
			type="text"
			bind:value={newTag}
			onkeydown={handleKeydown}
			class={INPUT_CLASSES}
			{placeholder}
		/>
		<Button type="button" onclick={handleAdd} variant="secondary">Add</Button>
	</div>
	{#if tags.length > 0}
		<div class="flex flex-wrap gap-2">
			{#each tags as tag}
				<span
					class="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-1 text-sm text-primary"
				>
					{tag}
					<Button
						type="button"
						onclick={() => handleRemove(tag)}
						variant="ghost"
						size="icon"
						class="h-5 w-5 hover:text-destructive"
					>
						<CloseIcon />
					</Button>
				</span>
			{/each}
		</div>
	{/if}
</div>

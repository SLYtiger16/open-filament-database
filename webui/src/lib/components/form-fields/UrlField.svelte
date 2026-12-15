<script lang="ts">
	import { untrack } from 'svelte';
	import Tooltip from './Tooltip.svelte';
	import { FixHint } from '#lib/components/ui/index.ts';
	import { LABEL_CLASSES, REQUIRED_INDICATOR } from '#lib/styles/formStyles.ts';
	import { stripTrackingParams, hasTrackingParams } from '#lib/utils/urlSanitizer.ts';

	const DEFAULT_PROTOCOL: string = 'https://';

	interface Props {
		value: string;
		id?: string;
		label?: string;
		required?: boolean;
		placeholder?: string;
		tooltip?: string;
		/** Use compact sizing (matches INPUT_XS_CLASSES height) */
		compact?: boolean;
	}

	let {
		value = $bindable(''),
		id = 'url-field',
		label = '',
		required = false,
		placeholder = 'example.com/...',
		tooltip = '',
		compact = false
	}: Props = $props();

	let protocol = $state(DEFAULT_PROTOCOL);
	let urlBody = $state('');

	// Whether the current value still carries tracking parameters (drives the "Remove
	// tracking" fix button — e.g. for a dirty value loaded from existing data).
	let hasTracker = $derived(hasTrackingParams(value));
	// Transient confirmation shown right after auto-stripping on paste/blur.
	let cleanedNotice = $state(false);
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;

	function flashCleaned() {
		cleanedNotice = true;
		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => (cleanedNotice = false), 2500);
	}

	/** Strip tracking params from the current value and sync the protocol/body inputs. */
	function cleanTracking() {
		const cleaned = stripTrackingParams(value);
		if (cleaned === value) return;
		const parsed = splitUrl(cleaned);
		protocol = parsed.protocol;
		urlBody = parsed.body;
		updateValue();
		flashCleaned();
	}

	// Parse the initial value when it changes externally
	$effect(() => {
		const parsed = splitUrl(value);
		const currentProtocol = untrack(() => protocol);
		const currentBody = untrack(() => urlBody);
		// Only sync protocol from external value when it actually contains one;
		// otherwise an empty value would reset the user's dropdown selection
		if (value && parsed.protocol !== currentProtocol) protocol = parsed.protocol;
		if (parsed.body !== currentBody) urlBody = parsed.body;
	});

	function splitUrl(url: string): { protocol: string; body: string } {
		if (!url) return { protocol: DEFAULT_PROTOCOL, body: '' };
		const match = url.match(/^(https?:\/\/)(.*)/i);
		if (match) {
			return { protocol: match[1].toLowerCase(), body: match[2] };
		}
		// No protocol present - treat as body only
		return { protocol: DEFAULT_PROTOCOL, body: url };
	}

	function updateValue() {
		value = urlBody ? protocol + urlBody : '';
	}

	function handlePaste(e: ClipboardEvent) {
		const pasted = e.clipboardData?.getData('text')?.trim();
		if (!pasted) return;

		const match = pasted.match(/^(https?:\/\/)(.*)/i);
		if (match) {
			e.preventDefault();
			protocol = match[1].toLowerCase();
			urlBody = match[2];
			updateValue();
		}
	}

	function handleInput() {
		// Strip protocol if user typed it into the text field
		const match = urlBody.match(/^(https?:\/\/)(.*)/i);
		if (match) {
			protocol = match[1].toLowerCase();
			urlBody = match[2];
		}
		updateValue();
	}

	function handleProtocolChange() {
		updateValue();
	}
</script>

<div class="flex flex-col">
	{#if label}
		<label for={id} class={LABEL_CLASSES}>
			{label}
			{#if required}<span class={REQUIRED_INDICATOR}>*</span>{/if}
			{#if tooltip}<Tooltip text={tooltip} />{/if}
		</label>
	{/if}
	<div
		class="flex items-center rounded-lg border border-border bg-background transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring"
	>
		<select
			bind:value={protocol}
			onchange={handleProtocolChange}
			class="border-0 bg-transparent {compact
				? 'pr-6 pl-1.5 text-xs'
				: 'py-2 pr-6 pl-3 text-sm'} cursor-pointer text-muted-foreground outline-none"
			aria-label="URL protocol"
		>
			<option value="https://">https://</option>
			<option value="http://">http://</option>
		</select>
		<input
			{id}
			type="text"
			bind:value={urlBody}
			oninput={handleInput}
			onpaste={handlePaste}
			class="flex-1 {compact
				? 'py-1 pr-2 text-xs'
				: 'py-2 pr-3 text-sm'} border-0 border-l border-border bg-transparent text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
			{required}
			placeholder={placeholder.replace(/^https?:\/\//i, '')}
		/>
	</div>
	{#if cleanedNotice}
		<p class="mt-1 text-xs text-green-600 dark:text-green-500">Tracking parameters removed.</p>
	{:else if hasTracker}
		<FixHint
			compact
			message="This link carries tracking parameters."
			fixLabel="Remove trackers"
			onFix={cleanTracking}
			fixTitle="Strip tracking/affiliate parameters from this link"
			class="mt-1"
		/>
	{/if}
</div>

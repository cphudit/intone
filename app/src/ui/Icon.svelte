<script lang="ts">
  // Hand-drawn 20-unit stroke icons, matching the brand mark.
  let { name }: { name: 'play' | 'pause' | 'drone' | 'settings' | 'record' | 'close' } = $props();
</script>

<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
  {#if name === 'play'}
    <path d="M6 3.5v13l10-6.5z" />
  {:else if name === 'pause'}
    <path d="M6.5 3.5v13M13.5 3.5v13" />
  {:else if name === 'drone'}
    <path d="M3 10h2.5M8 5v10M11 3v14M14 6v8M17 8.5v3" />
  {:else if name === 'settings'}
    <path d="M3 5.5h8M15 5.5h2M3 14.5h2M9 14.5h8" />
    <circle cx="13" cy="5.5" r="2" />
    <circle cx="7" cy="14.5" r="2" />
  {:else if name === 'record'}
    <circle cx="10" cy="10" r="5.5" />
  {:else}
    <path d="M5 5l10 10M15 5L5 15" />
  {/if}
</svg>

<style>
  svg {
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>

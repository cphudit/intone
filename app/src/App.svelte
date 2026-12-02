<script lang="ts">
  // Phase 0 shell. The tuner replaces this screen in Phase 3, after the
  // design brief (docs/design-brief.md) is approved.
  import BrandMark from './ui/BrandMark.svelte';
</script>

<main>
  <BrandMark size={40} />
  <h1>Intone</h1>
  <p>A private, in-browser pitch trainer for singers.</p>
  <p class="status">Under construction: the tuner arrives in Phase 3.</p>
</main>

<style>
  main {
    display: grid;
    place-content: center;
    justify-items: start;
    gap: var(--space-2);
    min-height: 100dvh;
    padding: var(--space-4);
  }

  h1 {
    margin: var(--space-2) 0 0;
    font-family: var(--font-display);
    font-size: var(--text-3xl);
    font-weight: 500;
    line-height: 1;
  }

  p {
    margin: 0;
    max-width: 36ch;
  }

  .status {
    color: var(--ink-2);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
  }
</style>

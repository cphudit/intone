<script lang="ts">
  import { t } from '../../i18n/index.ts';

  let { clarity }: { clarity: number } = $props();

  // Five segments; the third is the display gate (0.80), so "why is it blank?" always has an answer.
  const STEPS = [0.5, 0.65, 0.8, 0.9, 0.95];
  const lit = $derived(STEPS.filter((step) => clarity >= step).length);
</script>

<div class="meter" role="img" aria-label="{t('tuner.clarityLabel')} {clarity.toFixed(2)}">
  <span class="segments" aria-hidden="true">
    {#each STEPS as step, i (step)}
      <span class="segment" class:on={i < lit}></span>
    {/each}
  </span>
  <span class="mono value">{clarity > 0 ? clarity.toFixed(2) : '—'}</span>
</div>

<style>
  .meter {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-xs);
    color: var(--ink-2);
  }

  .segments {
    display: inline-flex;
    gap: 2px;
  }

  .segment {
    width: 8px;
    height: 12px;
    border: 1px solid var(--ink-2);
    border-radius: 1px;
  }

  .segment.on {
    background: var(--ink);
    border-color: var(--ink);
  }
</style>

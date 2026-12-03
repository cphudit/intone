<script lang="ts">
  import { noteName } from '@intone/pitch-core';
  import type { ExercisePlan } from '@intone/pitch-core';
  import { t } from '../../i18n/index.ts';
  import { settings } from '../settings/settings.svelte.ts';

  interface Props {
    plan: ExercisePlan;
    /** Seconds already played, for the moving cursor. 0 hides it. */
    played?: number;
  }
  let { plan, played = 0 }: Props = $props();

  const WIDTH = 600;
  const HEIGHT = 140;
  const PAD = 14;
  const naming = $derived({ naming: settings.value.naming, accidental: settings.value.accidental });
  const low = $derived(plan.lowest - 1);
  const high = $derived(plan.highest + 1);
  const x = (seconds: number): number => PAD + (seconds / plan.duration) * (WIDTH - 2 * PAD);
  const y = (midi: number): number => HEIGHT - PAD - ((midi - low) / (high - low)) * (HEIGHT - 2 * PAD);
  const label = $derived(
    t('exercise.preview', {
      count: plan.segments.length,
      seconds: Math.round(plan.duration),
      low: noteName(plan.lowest, naming),
      high: noteName(plan.highest, naming),
    }),
  );
</script>

<svg class="preview" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
  {#each plan.segments as segment (segment.start)}
    <line class="segment" x1={x(segment.start) + 3} y1={y(segment.fromMidi)} x2={x(segment.end) - 3} y2={y(segment.toMidi)} />
  {/each}
  {#each plan.segments as segment (segment.start)}
    {#if segment.fromMidi === segment.toMidi}
      <text class="name" x={x(segment.start) + 4} y={y(segment.fromMidi) - 10}>{noteName(segment.fromMidi, naming)}</text>
    {/if}
  {/each}
  {#if played > 0}
    <line class="cursor" x1={x(played)} y1={PAD / 2} x2={x(played)} y2={HEIGHT - PAD / 2} />
  {/if}
</svg>

<style>
  .preview {
    display: block;
    width: 100%;
    max-width: 40rem;
    height: auto;
    border: var(--hairline);
    border-radius: var(--radius-sm);
    background: var(--paper);
  }

  .segment {
    stroke: var(--ink-2);
    stroke-width: 8;
    stroke-linecap: round;
  }

  .name {
    fill: var(--ink-2);
    font-family: var(--font-mono);
    font-size: 11px;
  }

  .cursor {
    stroke: var(--voice);
    stroke-width: 2;
  }
</style>

<script lang="ts">
  import { t } from '../../i18n/index.ts';
  import { advise } from './advice.ts';

  let {
    needle,
    cents,
    live,
    tolerance,
  }: {
    /** Spring-smoothed position of the needle, -50..50. */
    needle: number;
    /** The real, unsmoothed reading, or null when nothing is shown. */
    cents: number | null;
    live: boolean;
    tolerance: number;
  } = $props();

  const WIDTH = 400;
  const CENTRE = WIDTH / 2;
  const PER_CENT = 3.6; // ±50 ¢ spans ±180
  const x = (value: number) => CENTRE + value * PER_CENT;
  const ticks = Array.from({ length: 21 }, (_, i) => (i - 10) * 5);
  const tickHeight = (value: number) => (value === 0 ? 26 : value % 10 === 0 || Math.abs(value) === 25 ? 18 : 10);

  const advice = $derived(advise(live ? cents : null, tolerance));
  // A true minus sign, so "−12" is not mistaken for a hyphen.
  const readout = $derived(live && cents !== null ? `${cents < 0 ? '−' : cents > 0 ? '+' : ''}${Math.abs(Math.round(cents))} ¢` : '—');
</script>

<div class="ruler">
  <svg viewBox="0 0 {WIDTH} 56" role="img" aria-label={t('tuner.rulerLabel')}>
    <rect class="band" x={x(-tolerance)} y="6" width={tolerance * 2 * PER_CENT} height="30" />
    {#each ticks as tick (tick)}
      <line class="tick" x1={x(tick)} x2={x(tick)} y1="36" y2={36 - tickHeight(tick)} />
    {/each}
    <text class="end" x={x(-50)} y="54" text-anchor="start">{t('tuner.flat')}</text>
    <text class="end" x={x(50)} y="54" text-anchor="end">{t('tuner.sharp')}</text>
    <g class="needle" class:faded={!live} transform="translate({x(needle)} 0)">
      <line x1="0" x2="0" y1="4" y2="38" />
      <polygon points="-5,0 5,0 0,7" />
    </g>
  </svg>

  <p class="line">
    <span class="mono readout" data-testid="cents">{readout}</span>
    <span class="advice" data-testid="advice">
      <svg class="arrow" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        {#if advice.direction === 'flat'}
          <path d="M6 10.5 1.5 3h9z" />
        {:else if advice.direction === 'sharp'}
          <path d="M6 1.5 10.5 9h-9z" />
        {:else if advice.direction === 'in-tune'}
          <path d="M1.5 6h9" />
        {/if}
      </svg>
      {advice.text}
    </span>
  </p>
</div>

<style>
  .ruler {
    display: grid;
    gap: var(--space-1);
    width: 100%;
    max-width: 28rem;
  }

  svg {
    width: 100%;
    height: auto;
    display: block;
  }

  .band {
    fill: var(--band);
  }

  .tick {
    stroke: var(--ink-2);
    stroke-width: 1;
  }

  .end {
    fill: var(--ink-2);
    font-family: var(--font-mono);
    font-size: 11px;
  }

  .needle line {
    stroke: var(--ink);
    stroke-width: 2.25;
  }

  .needle polygon {
    fill: var(--ink);
  }

  .needle.faded {
    opacity: 0.3;
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
    margin: 0;
  }

  .readout {
    min-width: 5.5ch;
    font-size: var(--text-lg);
  }

  .advice {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
    color: var(--ink);
  }

  .arrow {
    width: 12px;
    flex: none;
    fill: var(--ink);
    stroke: var(--ink);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
</style>

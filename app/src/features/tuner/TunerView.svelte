<script lang="ts">
  import { t } from '../../i18n/index.ts';
  import { settings } from '../settings/settings.svelte.ts';
  import CentsRuler from './CentsRuler.svelte';
  import ClarityMeter from './ClarityMeter.svelte';
  import { tuner } from './controller.svelte.ts';
  import TraceCanvas from './TraceCanvas.svelte';

  const reading = $derived(tuner.reading);
  const idle = $derived(tuner.audio.status === 'idle');
</script>

<div class="tuner">
  <section class="readout" aria-label={t('tuner.noteLabel')}>
    <p class="note" class:faded={!reading.live} data-testid="note">
      <span class="name">{reading.name}</span>{#if reading.octave !== null}<sub class="octave">{reading.octave}</sub>{/if}
    </p>

    <div class="numbers">
      <p class="mono hz" data-testid="hz">
        {reading.hz === null ? '—' : reading.hz.toFixed(1)}<span class="unit"> Hz</span>
      </p>
      <ClarityMeter clarity={reading.clarity} />
    </div>

    <CentsRuler needle={tuner.needleCents} cents={reading.cents} live={reading.live} tolerance={settings.value.tolerance} />
  </section>

  <div class="trace">
    <TraceCanvas />
    {#if idle}
      <div class="first-run">
        <h1>{t('firstRun.title')}</h1>
        <p>{t('firstRun.body')}</p>
        <button type="button" class="btn btn-primary" onclick={() => tuner.start()}>{t('bar.start')}</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .tuner {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    min-height: 0;
    height: 100%;
  }

  .readout {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: end;
    gap: var(--space-2) var(--space-6);
    padding: var(--space-3) var(--space-4);
  }

  .note {
    grid-row: span 2;
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-note);
    font-weight: 400;
    line-height: 0.9;
    letter-spacing: -0.01em;
    min-width: 2ch;
  }

  .note.faded {
    opacity: 0.3;
  }

  .octave {
    font-size: 0.32em;
    vertical-align: baseline;
    position: relative;
    top: 0.12em;
    margin-left: 0.04em;
    letter-spacing: 0;
  }

  .numbers {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-4);
    max-width: 28rem;
  }

  .hz {
    margin: 0;
    font-size: var(--text-lg);
  }

  .unit {
    color: var(--ink-2);
    font-size: var(--text-sm);
  }

  .trace {
    position: relative;
    min-height: 0;
  }

  .first-run {
    position: absolute;
    inset: 0;
    display: grid;
    align-content: center;
    justify-items: start;
    gap: var(--space-3);
    padding: var(--space-6);
    background: color-mix(in srgb, var(--paper) 92%, transparent);
  }

  .first-run h1 {
    margin: 0;
    max-width: 22ch;
    font-family: var(--font-display);
    font-size: var(--text-xl);
    font-weight: 500;
    line-height: 1.15;
  }

  .first-run p {
    margin: 0;
    max-width: 44ch;
    color: var(--ink-2);
  }

  @media (max-width: 600px) {
    .readout {
      grid-template-columns: 1fr;
    }
    .note {
      grid-row: auto;
    }
  }
</style>

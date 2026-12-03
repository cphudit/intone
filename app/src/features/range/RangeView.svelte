<script lang="ts">
  import { midiToHz, noteName } from '@intone/pitch-core';
  import { t } from '../../i18n/index.ts';
  import { settings } from '../settings/settings.svelte.ts';
  import { tuner } from '../tuner/controller.svelte.ts';

  const naming = $derived({ naming: settings.value.naming, accidental: settings.value.accidental });
  const name = (midi: number | null) => (midi === null ? t('range.none') : noteName(midi, naming));
  const hz = (midi: number | null) => (midi === null ? '' : `${midiToHz(midi, settings.value.a4).toFixed(1)} Hz`);

  const running = $derived(tuner.audio.status === 'running');
  const result = $derived(tuner.rangeResult);
  const finished = $derived(!tuner.rangeRunning && result.lowest !== null && result.highest !== null);
  const attempted = $derived(!tuner.rangeRunning && result.lowest === null && tuner.rangeAttempted);
  const saved = $derived(tuner.savedRange);
  const savedDate = $derived(saved ? new Date(saved.savedAt).toLocaleDateString() : '');
</script>

<section class="range" aria-labelledby="range-title">
  <h1 id="range-title">{t('range.title')}</h1>
  <p class="intro">{t('range.intro')}</p>

  {#if !running}
    <p class="note-line">{t('range.needMic')}</p>
    <button type="button" class="btn btn-primary" onclick={() => tuner.start()}>{t('bar.start')}</button>
  {:else}
    <p class="now mono" aria-live="off">
      {tuner.reading.name}{tuner.reading.octave ?? ''}
    </p>

    {#if tuner.rangeRunning}
      <p class="note-line" role="status">{t('range.listening')}</p>
      <button type="button" class="btn btn-primary" onclick={() => tuner.stopRange()}>{t('range.stop')}</button>
    {:else}
      <button type="button" class="btn btn-primary" onclick={() => tuner.startRange()}>{t('range.start')}</button>
    {/if}

    <dl class="result" data-testid="range-result">
      <div>
        <dt>{t('range.lowest')}</dt>
        <dd data-testid="range-lowest">{name(result.lowest)}</dd>
        <dd class="mono small">{hz(result.lowest)}</dd>
      </div>
      <div>
        <dt>{t('range.highest')}</dt>
        <dd data-testid="range-highest">{name(result.highest)}</dd>
        <dd class="mono small">{hz(result.highest)}</dd>
      </div>
    </dl>

    {#if finished}
      <p class="note-line">{t('range.span', { semitones: (result.highest ?? 0) - (result.lowest ?? 0) })}</p>
      <button type="button" class="btn" onclick={() => tuner.keepRange()}>{t('range.save')}</button>
    {:else if attempted}
      <p class="note-line" role="status">{t('range.nothingHeld')}</p>
    {/if}
  {/if}

  <h2>{t('range.saved')}</h2>
  {#if saved}
    <p class="saved" data-testid="range-saved">
      <span class="name">{name(saved.lowest)}–{name(saved.highest)}</span>
      <span class="mono small">{t('range.span', { semitones: saved.highest - saved.lowest })} · {t('range.savedAt', { date: savedDate })}</span>
    </p>
  {:else}
    <p class="note-line">{t('range.empty')}</p>
  {/if}
</section>

<style>
  .range {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: var(--space-3);
    max-width: 36rem;
    padding: var(--space-6) var(--space-4);
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-2xl);
    font-weight: 500;
    line-height: 1.1;
  }

  h2 {
    margin: var(--space-6) 0 0;
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  p {
    margin: 0;
  }

  .intro,
  .note-line {
    max-width: 52ch;
    color: var(--ink-2);
  }

  .now {
    min-height: 1.5em;
    font-size: var(--text-xl);
  }

  .result {
    display: flex;
    gap: var(--space-8);
    margin: var(--space-2) 0;
  }

  .result div {
    display: grid;
    gap: var(--space-1);
  }

  dt {
    font-size: var(--text-xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  dd {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-2xl);
    line-height: 1;
  }

  dd.small,
  .small {
    font-size: var(--text-sm);
    color: var(--ink-2);
  }

  .saved {
    display: grid;
    gap: var(--space-1);
  }

  .saved .name {
    font-family: var(--font-display);
    font-size: var(--text-xl);
  }
</style>

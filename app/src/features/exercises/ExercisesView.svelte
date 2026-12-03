<script lang="ts">
  import { EXERCISE_KINDS, INTERVAL_SIZES, MAX_BPM, MAX_ROOT, MIN_BPM, MIN_ROOT, noteName } from '@intone/pitch-core';
  import type { ExerciseKind } from '@intone/pitch-core';
  import { t } from '../../i18n/index.ts';
  import type { MessageKey } from '../../i18n/index.ts';
  import { settings } from '../settings/settings.svelte.ts';
  import CentsRuler from '../tuner/CentsRuler.svelte';
  import { tuner } from '../tuner/controller.svelte.ts';
  import TraceCanvas from '../tuner/TraceCanvas.svelte';
  import PlanPreview from './PlanPreview.svelte';
  import ReportView from './ReportView.svelte';
  import { exercise } from './runner.svelte.ts';

  const naming = $derived({ naming: settings.value.naming, accidental: settings.value.accidental });
  const prefs = $derived(exercise.prefs);
  const plan = $derived(exercise.plan);
  const phase = $derived(exercise.phase);
  const reading = $derived(tuner.reading);
  const active = $derived(phase === 'waiting' || phase === 'countIn' || phase === 'singing');
  const roots = Array.from({ length: MAX_ROOT - MIN_ROOT + 1 }, (_, i) => MIN_ROOT + i).filter((m) => m >= 36 && m <= 84);
  const kindKey = (kind: ExerciseKind, about = false): MessageKey => `exercise.kind.${kind}${about ? '.about' : ''}` as MessageKey;
  const intervalKey = (semitones: number): MessageKey => `exercise.interval.${semitones}` as MessageKey;

  // A saved range is only useful if there is one.
  const canFit = $derived(tuner.savedRange !== null);
</script>

{#if phase === 'report'}
  <ReportView />
{:else if active}
  <div class="live">
    <section class="readout" aria-label={t('tuner.noteLabel')}>
      <p class="note" class:faded={!reading.live} data-testid="note">
        <span class="name">{reading.name}</span>{#if reading.octave !== null}<sub class="octave">{reading.octave}</sub>{/if}
      </p>
      <CentsRuler needle={tuner.needleCents} cents={reading.cents} live={reading.live} tolerance={settings.value.tolerance} />
    </section>

    <div class="trace">
      <TraceCanvas />
      <p class="status" role="status" data-testid="exercise-status">
        {#if phase === 'waiting'}
          {t('exercise.waitingMic')}
        {:else if phase === 'countIn'}
          <span data-testid="count-in">{t('exercise.countIn', { beats: exercise.countdown })}</span>
        {:else}
          <span data-testid="singing">{t('exercise.sing')}</span>
          <span class="mono">{t('exercise.progress', { done: Math.floor(exercise.elapsed), total: Math.ceil(plan.duration) })}</span>
        {/if}
      </p>
    </div>

    <div class="stop">
      <button type="button" class="btn" onclick={() => exercise.cancel()}>{t('exercise.stop')}</button>
    </div>
  </div>
{:else}
  <section class="setup" aria-labelledby="exercises-title">
    <h1 id="exercises-title">{t('exercise.title')}</h1>
    <p class="intro">{t('exercise.intro')}</p>

    {#if exercise.notice}
      <p class="notice" role="status" data-testid="exercise-notice">{t(exercise.notice)}</p>
    {/if}

    <fieldset class="kinds">
      <legend>{t('exercise.kinds')}</legend>
      {#each EXERCISE_KINDS as kind (kind)}
        <label class="kind">
          <input type="radio" name="kind" value={kind} checked={prefs.kind === kind} onchange={() => exercise.choose({ kind })} data-testid={`kind-${kind}`} />
          <span class="kind-name">{t(kindKey(kind))}</span>
          <span class="kind-about">{t(kindKey(kind, true))}</span>
        </label>
      {/each}
    </fieldset>

    <div class="controls">
      <label class="field">
        <span>{t('exercise.root')}</span>
        <span class="row">
          <button type="button" class="btn small" aria-label={t('exercise.transposeDown')} onclick={() => exercise.transpose(-1)}>−</button>
          <select value={prefs.rootMidi} onchange={(e) => exercise.choose({ rootMidi: Number(e.currentTarget.value) })} data-testid="root">
            {#each roots as midi (midi)}
              <option value={midi}>{noteName(midi, naming)}</option>
            {/each}
          </select>
          <button type="button" class="btn small" aria-label={t('exercise.transposeUp')} onclick={() => exercise.transpose(1)}>+</button>
          <button type="button" class="btn small" disabled={!canFit} onclick={() => exercise.fitRange()}>{t('exercise.fitRange')}</button>
        </span>
      </label>

      {#if prefs.kind === 'interval'}
        <label class="field">
          <span>{t('exercise.interval')}</span>
          <select value={prefs.semitones} onchange={(e) => exercise.choose({ semitones: Number(e.currentTarget.value) })}>
            {#each INTERVAL_SIZES as size (size)}
              <option value={size}>{t(intervalKey(size))}</option>
            {/each}
          </select>
        </label>
      {/if}

      <label class="field">
        <span>{t('exercise.tempo', { bpm: prefs.bpm })}</span>
        <input type="range" min={MIN_BPM} max={MAX_BPM} step="2" value={prefs.bpm} oninput={(e) => exercise.choose({ bpm: Number(e.currentTarget.value) })} data-testid="tempo" />
      </label>
    </div>

    <PlanPreview {plan} played={phase === 'listening' ? exercise.heard : 0} />

    {#if phase === 'listening'}
      <p class="notice" role="status">{t('exercise.hearing')}</p>
    {/if}

    <div class="actions">
      <button type="button" class="btn btn-primary" onclick={() => exercise.begin()} disabled={phase === 'listening'} data-testid="exercise-start">{t('exercise.start')}</button>
      {#if phase === 'listening'}
        <button type="button" class="btn" onclick={() => exercise.stopHearing()}>{t('exercise.stopHearing')}</button>
      {:else}
        <button type="button" class="btn" onclick={() => exercise.hear()}>{t('exercise.hear')}</button>
      {/if}
    </div>
  </section>
{/if}

<style>
  .setup {
    display: grid;
    align-content: start;
    gap: var(--space-4);
    max-width: 42rem;
    padding: var(--space-6) var(--space-4);
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-2xl);
    font-weight: 500;
    line-height: 1.1;
  }

  .intro {
    margin: 0;
    max-width: 52ch;
    color: var(--ink-2);
  }

  .notice {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border: var(--hairline);
    border-radius: var(--radius-sm);
    background: var(--band);
  }

  .kinds {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
  }

  .kinds legend {
    padding: 0;
    margin-bottom: var(--space-2);
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .kind {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: var(--space-3);
    align-items: baseline;
    padding: var(--space-2) var(--space-3);
    border: var(--hairline);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .kind:has(input:checked) {
    background: var(--band);
    border-color: var(--ink);
  }

  .kind input {
    grid-row: span 2;
    accent-color: var(--ink);
  }

  .kind-name {
    font-weight: 500;
  }

  .kind-about {
    grid-column: 2;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }

  .controls {
    display: grid;
    gap: var(--space-3);
  }

  .field {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
    color: var(--ink-2);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .small {
    min-height: 40px;
    padding: 0 var(--space-3);
  }

  .field input[type='range'] {
    width: 100%;
    max-width: 24rem;
    accent-color: var(--ink);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .live {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    height: 100%;
    min-height: 0;
  }

  .readout {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4);
  }

  .note {
    margin: 0;
    font-family: var(--font-display);
    font-size: 4rem;
    line-height: 0.9;
    min-width: 2ch;
  }

  .note.faded {
    opacity: 0.3;
  }

  .octave {
    font-size: 0.32em;
    margin-left: 0.04em;
  }

  .trace {
    position: relative;
    min-height: 0;
  }

  .status {
    position: absolute;
    top: var(--space-3);
    left: calc(48px + var(--space-4));
    display: flex;
    gap: var(--space-3);
    align-items: baseline;
    margin: 0;
    padding: var(--space-1) var(--space-3);
    border: var(--hairline);
    border-radius: var(--radius-sm);
    background: var(--paper);
    font-family: var(--font-display);
    font-size: var(--text-lg);
  }

  .stop {
    padding: var(--space-2) var(--space-4);
  }
</style>

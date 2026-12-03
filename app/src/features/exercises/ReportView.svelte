<script lang="ts">
  import { noteName, skillBand } from '@intone/pitch-core';
  import { t } from '../../i18n/index.ts';
  import type { MessageKey } from '../../i18n/index.ts';
  import { settings } from '../settings/settings.svelte.ts';
  import { feedbackText } from './feedback-text.ts';
  import { exercise } from './runner.svelte.ts';

  const score = $derived(exercise.score);
  const feedback = $derived(exercise.feedback);
  const naming = $derived({ naming: settings.value.naming, accidental: settings.value.accidental });
  const tolerance = $derived(settings.value.tolerance);
  const none = t('report.none');

  const bias = $derived.by(() => {
    if (!score) return none;
    const cents = Math.round(score.biasCents);
    if (cents === 0) return t('report.bias.centred');
    return t(cents < 0 ? 'report.bias.flat' : 'report.bias.sharp', { cents: Math.abs(cents) });
  });

  /** Heat colour: 0 ¢ off is the quiet band, 40 ¢ or more is full amber. The number is always printed too. */
  const heat = (cents: number): number => Math.round(Math.min(100, (cents / 40) * 100));
</script>

{#if score}
  <section class="report" aria-labelledby="report-title" data-testid="report">
    <h1 id="report-title">{t('report.title')}</h1>

    <p class="headline">
      <span class="big mono" data-testid="report-average">{t('report.average', { cents: Math.round(score.meanAbsCents) })}</span>
      <span class="band">{t(`report.band.${skillBand(score.meanAbsCents)}` as MessageKey)}</span>
    </p>

    {#if feedback}
      <p class="feedback" data-testid="report-feedback">{feedbackText(feedback, naming)}</p>
    {/if}

    <dl class="metrics">
      <div>
        <dt>{t('report.error')}</dt>
        <dd class="mono" data-testid="report-error">{t('report.error.value', { cents: Math.round(score.meanAbsCents) })}</dd>
      </div>
      <div>
        <dt>{t('report.bias')}</dt>
        <dd class="mono" data-testid="report-bias">{bias}</dd>
      </div>
      <div>
        <dt>{t('report.inTune', { tolerance })}</dt>
        <dd class="mono" data-testid="report-in-tune">{t('report.inTune.value', { percent: Math.round(score.timeInTune * 100) })}</dd>
      </div>
      <div>
        <dt>{t('report.jitter')}</dt>
        <dd class="mono" data-testid="report-jitter">{score.jitterCents === null ? none : t('report.jitter.value', { cents: Math.round(score.jitterCents) })}</dd>
      </div>
      <div>
        <dt>{t('report.longTone')}</dt>
        <dd class="mono" data-testid="report-long-tone">{t('report.longTone.value', { seconds: score.longestInTuneSeconds.toFixed(1) })}</dd>
      </div>
      <div>
        <dt>{t('report.vibrato')}</dt>
        <dd class="mono" data-testid="report-vibrato">
          {score.vibrato
            ? t('report.vibrato.value', { rate: score.vibrato.rateHz.toFixed(1), extent: Math.round(score.vibrato.extentCents) })
            : t('report.vibrato.none')}
        </dd>
      </div>
      <div>
        <dt>{t('report.coverage')}</dt>
        <dd class="mono" data-testid="report-coverage">{t('report.coverage.value', { percent: Math.round(score.coverage * 100) })}</dd>
      </div>
    </dl>

    {#if score.heat.length > 0}
      <h2>{t('report.heat')}</h2>
      <ul class="heat" data-testid="report-heat">
        {#each score.heat as cell (cell.midi)}
          <li style:--err={heat(cell.meanAbsCents)}>
            <span class="note">{noteName(cell.midi, naming)}</span>
            <span class="mono cents">{t('report.heat.value', { cents: Math.round(cell.meanAbsCents) })}</span>
          </li>
        {/each}
      </ul>
    {/if}

    <p class="small">{t('report.bandNote')}</p>
    {#if exercise.saved === 'saved'}
      <p class="small" role="status">{t('report.saved')}</p>
    {:else if exercise.saved === 'failed'}
      <p class="small" role="status">{t('report.notSaved')}</p>
    {/if}

    <div class="actions">
      <button type="button" class="btn btn-primary" onclick={() => { exercise.close(); exercise.begin(); }}>{t('report.again')}</button>
      <button type="button" class="btn" onclick={() => exercise.close()}>{t('report.back')}</button>
    </div>
  </section>
{/if}

<style>
  .report {
    display: grid;
    align-content: start;
    gap: var(--space-3);
    max-width: 40rem;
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
    margin: var(--space-4) 0 0;
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .headline {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-3);
    margin: 0;
  }

  .big {
    font-size: var(--text-xl);
  }

  .band {
    color: var(--ink-2);
  }

  .feedback {
    margin: 0;
    max-width: 52ch;
    font-size: var(--text-lg);
    line-height: 1.35;
  }

  .metrics {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: var(--space-3) var(--space-6);
    margin: var(--space-3) 0 0;
  }

  .metrics dt {
    color: var(--ink-2);
    font-size: var(--text-sm);
  }

  .metrics dd {
    margin: 0;
    font-size: var(--text-md);
  }

  .heat {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .heat li {
    display: grid;
    gap: 2px;
    min-width: 3.5rem;
    padding: var(--space-2);
    border: var(--hairline);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--voice) calc(var(--err) * 0.45%), var(--band));
    text-align: center;
  }

  .heat .cents {
    font-size: var(--text-xs);
  }

  .small {
    margin: 0;
    color: var(--ink-2);
    font-size: var(--text-sm);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }
</style>

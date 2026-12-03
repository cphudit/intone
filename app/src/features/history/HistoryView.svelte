<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../i18n/index.ts';
  import type { MessageKey } from '../../i18n/index.ts';
  import { clock } from '../takes/format.ts';
  import TakeReview from '../takes/TakeReview.svelte';
  import { deleteTake, isTake, listTakes } from '../takes/takes-store.ts';
  import type { StoredTake } from '../takes/takes-store.ts';
  import { tuner } from '../tuner/controller.svelte.ts';
  import { addSessions, clearAllData, deleteSession, listSessions } from './history-store.ts';
  import { MAX_IMPORT_BYTES, parseHistory, serializeHistory } from './session-record.ts';
  import type { StoredSession } from './session-record.ts';

  let sessions = $state.raw<StoredSession[]>([]);
  let loaded = $state(false);
  let unavailable = $state(false);
  let message = $state<string | null>(null);
  let confirming = $state(false);
  let takes = $state.raw<StoredTake[]>([]);
  let reviewing = $state.raw<StoredTake | null>(null);

  async function refresh(): Promise<void> {
    try {
      sessions = await listSessions();
      takes = (await listTakes()).filter(isTake);
      unavailable = false;
    } catch {
      sessions = [];
      takes = [];
      unavailable = true;
    }
    loaded = true;
  }

  function review(take: StoredTake): void {
    // Playback does not need the microphone, and the speakers must not feed it.
    if (tuner.audio.status === 'running' || tuner.audio.status === 'starting') tuner.stop();
    reviewing = take;
  }

  async function removeTake(id: number): Promise<void> {
    await deleteTake(id);
    await refresh();
  }

  onMount(() => void refresh());

  async function remove(id: number): Promise<void> {
    await deleteSession(id);
    await refresh();
  }

  function exportJson(): void {
    const blob = new Blob([serializeHistory(sessions)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `intone-history-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importJson(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      message = t('history.importTooLarge');
      return;
    }
    const result = parseHistory(await file.text());
    if (!result.ok) {
      message = t(result.reason === 'too-large' ? 'history.importTooLarge' : 'history.importInvalid');
      return;
    }
    try {
      await addSessions(result.sessions);
      message = t('history.imported', { count: result.sessions.length });
      await refresh();
    } catch {
      message = t('history.unavailable');
    }
  }

  async function deleteEverything(): Promise<void> {
    await clearAllData();
    location.reload();
  }

  // The chart: one point per session, oldest at the left; error 0 at the bottom.
  const WIDTH = 600;
  const HEIGHT = 180;
  const PAD_LEFT = 36;
  const PAD = 16;
  const top = $derived(Math.max(20, Math.ceil(Math.max(0, ...sessions.map((s) => s.meanAbsCents)) / 10) * 10));
  const px = (i: number): number => (sessions.length < 2 ? (WIDTH + PAD_LEFT) / 2 : PAD_LEFT + (i / (sessions.length - 1)) * (WIDTH - PAD_LEFT - PAD));
  const py = (cents: number): number => HEIGHT - PAD - (cents / top) * (HEIGHT - 2 * PAD);
  const line = $derived(sessions.map((s, i) => `${px(i).toFixed(1)},${py(s.meanAbsCents).toFixed(1)}`).join(' '));
  const kindName = (kind: string): string => t(`exercise.kind.${kind}` as MessageKey);
  const day = (iso: string): string => new Date(iso).toLocaleDateString();
</script>

<section class="history" aria-labelledby="history-title">
  <h1 id="history-title">{t('history.title')}</h1>
  <p class="intro">{t('history.intro')}</p>

  {#if unavailable}
    <p class="notice" role="status">{t('history.unavailable')}</p>
  {:else if loaded && sessions.length === 0}
    <p class="notice" data-testid="history-empty">{t('history.empty')}</p>
  {:else if sessions.length > 0}
    <svg class="chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t('history.chart')} data-testid="history-chart">
      <line class="axis" x1={PAD_LEFT} y1={py(0)} x2={WIDTH - PAD} y2={py(0)} />
      <line class="grid" x1={PAD_LEFT} y1={py(top / 2)} x2={WIDTH - PAD} y2={py(top / 2)} />
      <text class="tick" x={PAD_LEFT - 6} y={py(0) + 4} text-anchor="end">0</text>
      <text class="tick" x={PAD_LEFT - 6} y={py(top / 2) + 4} text-anchor="end">{top / 2}</text>
      <text class="tick" x={PAD_LEFT - 6} y={py(top) + 4} text-anchor="end">{top} ¢</text>
      {#if sessions.length > 1}
        <polyline class="trend" points={line} />
      {/if}
      {#each sessions as s, i (s.id)}
        <circle class="point" cx={px(i)} cy={py(s.meanAbsCents)} r="4" />
      {/each}
    </svg>

    <ul class="list" data-testid="history-list">
      {#each [...sessions].reverse() as s (s.id)}
        <li>
          <span>
            {t('history.row', { date: day(s.savedAt), exercise: kindName(s.kind), cents: Math.round(s.meanAbsCents), percent: Math.round(s.timeInTune * 100) })}
          </span>
          <button type="button" class="btn small" onclick={() => remove(s.id)}>{t('history.delete')}</button>
        </li>
      {/each}
    </ul>
  {/if}

  <h2>{t('takes.title')}</h2>
  <p class="intro">{t('takes.intro')}</p>
  {#if reviewing}
    {#key reviewing.id}
      <TakeReview take={reviewing} onclose={() => (reviewing = null)} />
    {/key}
  {:else if loaded && takes.length === 0}
    <p class="notice" data-testid="takes-empty">{t('takes.empty')}</p>
  {:else}
    <ul class="list" data-testid="takes-list">
      {#each takes as take (take.id)}
        <li>
          <span>{t('takes.row', { date: new Date(take.savedAt).toLocaleString(), length: clock(take.durationMs / 1000) })}</span>
          <span class="row-actions">
            <button type="button" class="btn small" onclick={() => review(take)} data-testid="take-review">{t('takes.review')}</button>
            <button type="button" class="btn small" onclick={() => removeTake(take.id)}>{t('takes.delete')}</button>
          </span>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="actions">
    <button type="button" class="btn" disabled={sessions.length === 0} onclick={exportJson}>{t('history.export')}</button>
    <label class="btn file">
      {t('history.import')}
      <input type="file" accept="application/json,.json" onchange={importJson} data-testid="history-import" />
    </label>
  </div>

  {#if message}
    <p class="notice" role="status" data-testid="history-message">{message}</p>
  {/if}

  <div class="danger">
    {#if confirming}
      <p>{t('history.deleteAll.confirm')}</p>
      <div class="actions">
        <button type="button" class="btn" onclick={deleteEverything} data-testid="delete-all-confirm">{t('history.deleteAll.yes')}</button>
        <button type="button" class="btn" onclick={() => (confirming = false)}>{t('history.deleteAll.no')}</button>
      </div>
    {:else}
      <button type="button" class="btn" onclick={() => (confirming = true)} data-testid="delete-all">{t('history.deleteAll')}</button>
    {/if}
  </div>
</section>

<style>
  .history {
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
    color: var(--ink-2);
  }

  h2 {
    margin: var(--space-4) 0 0;
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .notice {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border: var(--hairline);
    border-radius: var(--radius-sm);
    background: var(--band);
  }

  .chart {
    display: block;
    width: 100%;
    height: auto;
    border: var(--hairline);
    border-radius: var(--radius-sm);
    background: var(--paper);
  }

  .axis {
    stroke: var(--ink-2);
    stroke-width: 1;
  }

  .grid {
    stroke: var(--staff);
    stroke-width: 1;
    stroke-dasharray: 3 4;
  }

  .tick {
    fill: var(--ink-2);
    font-family: var(--font-mono);
    font-size: 11px;
  }

  .trend {
    fill: none;
    stroke: var(--voice);
    stroke-width: 2;
    stroke-linejoin: round;
  }

  .point {
    fill: var(--voice);
    stroke: var(--paper);
    stroke-width: 2;
  }

  .list {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-2) 0;
    border-bottom: var(--hairline);
  }

  .small {
    min-height: 36px;
    padding: 0 var(--space-3);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .file {
    position: relative;
    cursor: pointer;
  }

  .file input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .danger {
    margin-top: var(--space-6);
    padding-top: var(--space-4);
    border-top: var(--hairline);
  }

  .danger p {
    margin: 0 0 var(--space-3);
  }
</style>

<script lang="ts">
  import { stopMessage } from './audio/audio-session.ts';
  import { t } from './i18n/index.ts';
  import ExercisesView from './features/exercises/ExercisesView.svelte';
  import { exercise } from './features/exercises/runner.svelte.ts';
  import HistoryView from './features/history/HistoryView.svelte';
  import { clock } from './features/takes/format.ts';
  import { recorder } from './features/takes/recorder.svelte.ts';
  import RangeView from './features/range/RangeView.svelte';
  import SettingsPanel from './features/settings/SettingsPanel.svelte';
  import { settings } from './features/settings/settings.svelte.ts';
  import { tuner } from './features/tuner/controller.svelte.ts';
  import TunerView from './features/tuner/TunerView.svelte';
  import BrandMark from './ui/BrandMark.svelte';
  import Icon from './ui/Icon.svelte';

  type View = 'tuner' | 'exercises' | 'range' | 'history';
  let view = $state<View>('tuner');
  let settingsOpen = $state(false);
  let settingsButton: HTMLButtonElement;
  let reminding = $state(false);

  // Theme: "auto" leaves the choice to the system.
  $effect(() => {
    const root = document.documentElement;
    if (settings.value.theme === 'auto') delete root.dataset['theme'];
    else root.dataset['theme'] = settings.value.theme;
  });

  const audio = $derived(tuner.audio);
  const micOn = $derived(audio.status === 'running');
  const busy = $derived(audio.status === 'starting' || audio.status === 'running');

  function toggleMic(): void {
    if (busy) tuner.stop();
    else tuner.start();
  }

  async function toggleDrone(): Promise<void> {
    if (tuner.tonePlaying) {
      tuner.stopTone();
      return;
    }
    if (!tuner.toneReminded && !settings.value.headphones) {
      reminding = true;
      return;
    }
    await tuner.playTone();
  }

  async function continueWithTone(): Promise<void> {
    tuner.toneReminded = true;
    reminding = false;
    await tuner.playTone();
  }

  function closeSettings(): void {
    settingsOpen = false;
    settingsButton?.focus();
  }

  function onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(target.tagName)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (view === 'exercises' && exercise.phase === 'setup' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      exercise.transpose(event.key === 'ArrowUp' ? 1 : -1);
    } else if (event.key === ' ') {
      event.preventDefault();
      // On the exercises screen Space starts or stops the exercise, which opens and closes the microphone with it.
      if (view === 'exercises' && exercise.phase === 'setup') exercise.begin();
      else if (view === 'exercises' && ['waiting', 'countIn', 'singing'].includes(exercise.phase)) exercise.cancel();
      else toggleMic();
    } else if (event.key === 'd' || event.key === 'D') {
      void toggleDrone();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="app" class:with-panel={settingsOpen}>
  <header class="top">
    <div class="brand">
      <BrandMark size={24} />
      <span class="wordmark">{t('app.name')}</span>
    </div>
    <nav aria-label={t('nav.label')}>
      <button type="button" class="tab" aria-current={view === 'tuner' ? 'page' : undefined} onclick={() => (view = 'tuner')}>{t('nav.tuner')}</button>
      <button type="button" class="tab" aria-current={view === 'exercises' ? 'page' : undefined} onclick={() => (view = 'exercises')}>{t('nav.exercises')}</button>
      <button type="button" class="tab" aria-current={view === 'range' ? 'page' : undefined} onclick={() => (view = 'range')}>{t('nav.range')}</button>
      <button type="button" class="tab" aria-current={view === 'history' ? 'page' : undefined} onclick={() => (view = 'history')}>{t('nav.history')}</button>
    </nav>
    <p class="mic-chip" class:on={micOn} data-testid="mic-chip">
      <span class="dot" aria-hidden="true"></span>{micOn ? (recorder.recording ? t('mic.recording') : t('mic.on')) : t('mic.off')}
    </p>
  </header>

  <main>
    {#if view === 'tuner'}
      <TunerView />
    {:else if view === 'exercises'}
      <ExercisesView />
    {:else if view === 'history'}
      <HistoryView />
    {:else}
      <RangeView />
    {/if}
  </main>

  <div class="messages">
    {#if audio.error}
      <p role="alert" class="problem" data-testid="problem">{audio.error.message}</p>
    {/if}
    {#if audio.status === 'stopped' && audio.stopCause}
      <p role="status" class="info" data-testid="stop-message">{stopMessage(audio.stopCause)}</p>
    {/if}
    {#each audio.warnings as warning (warning.code)}
      <p role="status" class="info" data-testid="warning">{warning.message}</p>
    {/each}
    {#if recorder.notice}
      <p role="status" class="info" data-testid="take-notice">{t(recorder.notice)}</p>
    {/if}
    {#if recorder.lastSaved === true}
      <p role="status" class="info" data-testid="take-saved">{t('takes.saved')}</p>
    {:else if recorder.lastSaved === false}
      <p role="status" class="info">{t('takes.notSaved')}</p>
    {/if}
    {#if tuner.tonePlaying && !settings.value.headphones}
      <p role="status" class="info">{t('tuner.toneHolds')}</p>
    {/if}
    {#if reminding}
      <div class="reminder" role="alertdialog" aria-label={t('tone.headphonesFirst')}>
        <p>{t('tone.headphonesFirst')}</p>
        <button type="button" class="btn" onclick={continueWithTone}>{t('settings.tone.play')}</button>
        <button type="button" class="btn" onclick={() => (reminding = false)}>{t('settings.close')}</button>
      </div>
    {/if}
  </div>

  <footer class="bar">
    <button type="button" class="btn btn-primary" onclick={toggleMic} disabled={audio.status === 'starting'}>
      <Icon name={busy ? 'pause' : 'play'} />
      {audio.status === 'starting' ? t('bar.starting') : busy ? t('bar.pause') : audio.status === 'error' ? t('bar.retry') : t('bar.start')}
    </button>
    <button type="button" class="btn" aria-pressed={tuner.tonePlaying} onclick={toggleDrone}>
      <Icon name="drone" />{t('bar.drone')}
    </button>
    <button
      type="button"
      class="btn"
      aria-pressed={recorder.recording}
      disabled={!micOn}
      onclick={() => (recorder.recording ? recorder.stop() : recorder.start())}
      data-testid="record"
    >
      <Icon name="record" />{recorder.recording ? t('bar.recording', { time: clock(recorder.seconds) }) : t('bar.record')}
    </button>
    <button
      type="button"
      class="btn"
      aria-expanded={settingsOpen}
      aria-controls="settings"
      bind:this={settingsButton}
      onclick={() => (settingsOpen = !settingsOpen)}
    >
      <Icon name="settings" />{t('bar.settings')}
    </button>
  </footer>

  {#if settingsOpen}
    <div id="settings" class="settings"><SettingsPanel onclose={closeSettings} /></div>
  {/if}

  <p class="sr-only" aria-live="polite" data-testid="announcement">{tuner.announcement}</p>
</div>

<style>
  .app {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    height: 100dvh;
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4);
    border-bottom: var(--hairline);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .wordmark {
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 500;
  }

  nav {
    display: flex;
    gap: var(--space-1);
    margin-right: auto;
  }

  .tab {
    min-height: 44px;
    padding: 0 var(--space-3);
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .tab[aria-current='page'] {
    color: var(--ink);
    border-bottom-color: var(--ink);
  }

  .mic-chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    color: var(--ink-2);
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1px solid var(--ink-2);
  }

  .mic-chip.on {
    color: var(--voice-text);
  }

  .mic-chip.on .dot {
    background: var(--voice);
    border-color: var(--voice);
  }

  main {
    min-height: 0;
    overflow-y: auto;
  }

  .messages {
    display: grid;
    gap: var(--space-1);
    padding: 0 var(--space-4);
  }

  .messages p {
    margin: 0;
    padding-top: var(--space-2);
    font-size: var(--text-sm);
  }

  .problem {
    color: var(--voice-text);
  }

  .info {
    color: var(--ink-2);
  }

  .reminder {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) 0;
  }

  .bar {
    display: flex;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4) calc(var(--space-3) + env(safe-area-inset-bottom));
    border-top: var(--hairline);
  }

  .bar .btn-primary {
    margin-right: auto;
  }

  /* Settings: a side panel on wide screens, a full-screen sheet on phones. */
  .settings {
    position: fixed;
    inset: 0;
    z-index: 10;
    background: var(--paper);
  }

  /* Phones: the four tabs get a row of their own, and the bar drops its icons so four buttons fit. */
  @media (max-width: 560px) {
    .top {
      justify-content: space-between;
      row-gap: 0;
    }

    nav {
      order: 3;
      width: 100%;
      margin-right: 0;
      overflow-x: auto;
    }

    .bar {
      gap: var(--space-1);
    }

    .bar .btn,
    .bar .btn-primary {
      min-width: 0;
      padding: 0 var(--space-3);
      font-size: var(--text-sm);
    }
  }

  @media (max-width: 420px) {
    .bar .btn :global(svg) {
      display: none;
    }
  }

  @media (min-width: 900px) {
    .app.with-panel {
      grid-template-columns: minmax(0, 1fr) 22rem;
    }

    .app.with-panel .top,
    .app.with-panel main,
    .app.with-panel .messages,
    .app.with-panel .bar {
      grid-column: 1;
    }

    .settings {
      position: static;
      grid-column: 2;
      grid-row: 1 / -1;
      z-index: auto;
      min-height: 0;
    }
  }
</style>

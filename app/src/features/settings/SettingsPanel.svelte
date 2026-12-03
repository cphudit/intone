<script lang="ts">
  import { noteName } from '@intone/pitch-core';
  import { onMount } from 'svelte';
  import { t } from '../../i18n/index.ts';
  import Icon from '../../ui/Icon.svelte';
  import { tuner } from '../tuner/controller.svelte.ts';
  import { A4_MAX, A4_MIN, ACCIDENTALS, NAMINGS, THEMES, TOLERANCES } from './settings-schema.ts';
  import { settings } from './settings.svelte.ts';

  let { onclose }: { onclose: () => void } = $props();

  let heading: HTMLHeadingElement;
  onMount(() => heading.focus());

  // Microphone names are only available once the browser has granted access.
  let inputs = $state.raw<MediaDeviceInfo[]>([]);
  let chosenInput = $state('');
  async function listInputs(): Promise<void> {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      inputs = all.filter((device) => device.kind === 'audioinput' && device.deviceId !== '');
    } catch {
      inputs = [];
    }
  }
  $effect(() => {
    if (tuner.audio.status === 'running') void listInputs();
  });

  const toneNotes = Array.from({ length: 49 }, (_, i) => 36 + i); // C2 to C6
  const label = (midi: number) => noteName(midi, { naming: settings.value.naming, accidental: settings.value.accidental });

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') onclose();
  }

  const audio = $derived(tuner.audio);
</script>

<svelte:window onkeydown={onKeydown} />

<aside class="panel" aria-labelledby="settings-title">
  <header>
    <h2 id="settings-title" tabindex="-1" bind:this={heading}>{t('settings.title')}</h2>
    <button type="button" class="btn icon" aria-label={t('settings.close')} onclick={onclose}><Icon name="close" /></button>
  </header>

  <section>
    <h3>{t('settings.tuning')}</h3>
    <label class="field">
      <span>{t('settings.a4')}</span>
      <input
        type="number"
        min={A4_MIN}
        max={A4_MAX}
        step="1"
        value={settings.value.a4}
        onchange={(event) => {
          settings.update({ a4: Number(event.currentTarget.value) });
          event.currentTarget.value = String(settings.value.a4);
          tuner.applyA4(settings.value.a4);
        }}
      />
    </label>
    <label class="field">
      <span>{t('settings.naming')}</span>
      <select value={settings.value.naming} onchange={(e) => settings.update({ naming: e.currentTarget.value as never })}>
        {#each NAMINGS as naming (naming)}
          <option value={naming}>{t(`settings.naming.${naming}`)}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span>{t('settings.accidental')}</span>
      <select value={settings.value.accidental} onchange={(e) => settings.update({ accidental: e.currentTarget.value as never })}>
        {#each ACCIDENTALS as accidental (accidental)}
          <option value={accidental}>{t(`settings.accidental.${accidental}`)}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span>{t('settings.tolerance')}</span>
      <select value={String(settings.value.tolerance)} onchange={(e) => settings.update({ tolerance: Number(e.currentTarget.value) as never })}>
        {#each TOLERANCES as tolerance (tolerance)}
          <option value={String(tolerance)}>{t('settings.tolerance.value', { cents: tolerance })}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span>{t('settings.theme')}</span>
      <select value={settings.value.theme} onchange={(e) => settings.update({ theme: e.currentTarget.value as never })}>
        {#each THEMES as theme (theme)}
          <option value={theme}>{t(`settings.theme.${theme}`)}</option>
        {/each}
      </select>
    </label>
  </section>

  <section>
    <h3>{t('settings.input')}</h3>
    <label class="field">
      <span>{t('settings.input')}</span>
      <select
        bind:value={chosenInput}
        disabled={inputs.length === 0}
        onchange={() => tuner.chooseInput(chosenInput === '' ? null : chosenInput)}
      >
        <option value="">{t('settings.input.default')}</option>
        {#each inputs as input (input.deviceId)}
          <option value={input.deviceId}>{input.label || input.deviceId.slice(0, 8)}</option>
        {/each}
      </select>
    </label>
    <p class="hint">{t('settings.input.hint')}</p>
  </section>

  <section>
    <h3>{t('settings.tone')}</h3>
    <label class="field">
      <span>{t('settings.tone.note')}</span>
      <select value={String(tuner.toneMidi)} onchange={(e) => tuner.setToneNote(Number(e.currentTarget.value))}>
        {#each toneNotes as midi (midi)}
          <option value={String(midi)}>{label(midi)}</option>
        {/each}
      </select>
    </label>
    <label class="check">
      <input
        type="checkbox"
        checked={settings.value.headphones}
        onchange={(e) => {
          settings.update({ headphones: e.currentTarget.checked });
          tuner.headphonesChanged();
        }}
      />
      <span>{t('settings.tone.headphones')}</span>
    </label>
    <p class="hint">{t('settings.tone.headphonesHint')}</p>
  </section>

  <details>
    <summary>{t('settings.audio')}</summary>
    <dl class="mono">
      <dt>{t('audio.state')}</dt>
      <dd data-testid="status">{audio.status}</dd>
      <dt>{t('audio.input')}</dt>
      <dd>{audio.deviceLabel ?? '—'}</dd>
      <dt>{t('audio.sampleRate')}</dt>
      <dd data-testid="sample-rate">{audio.sampleRate ? `${audio.sampleRate} Hz` : '—'}</dd>
      <dt>{t('audio.window')}</dt>
      <dd>{audio.windowSize ?? '—'}</dd>
      <dt>{t('audio.latency')}</dt>
      <dd>{audio.latencyMs === null ? '—' : `${audio.latencyMs.toFixed(1)} ms`}</dd>
      <dt>{t('audio.transport')}</dt>
      <dd data-testid="transport">{audio.sampleRate ? t(audio.sharedTransport ? 'audio.transport.shared' : 'audio.transport.messages') : '—'}</dd>
      <dt>{t('audio.detector')}</dt>
      <dd data-testid="detector-cost">
        {audio.detector ? t('audio.detectorValue', { mean: audio.detector.meanMs.toFixed(3), max: audio.detector.maxMs.toFixed(2) }) : '—'}
      </dd>
      <dt>{t('audio.overruns')}</dt>
      <dd data-testid="overruns">{audio.detector ? audio.detector.overruns : '—'}</dd>
    </dl>
  </details>
</aside>

<style>
  .panel {
    display: grid;
    align-content: start;
    gap: var(--space-4);
    height: 100%;
    padding: var(--space-4);
    overflow-y: auto;
    background: var(--paper);
    border-left: var(--hairline);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-xl);
    font-weight: 500;
  }

  h2:focus-visible {
    outline-offset: 4px;
  }

  h3 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  section {
    display: grid;
    gap: var(--space-3);
  }

  .icon {
    min-width: 44px;
    padding: 0;
    border-color: transparent;
  }

  .hint {
    margin: 0;
    max-width: 34ch;
    font-size: var(--text-xs);
    color: var(--ink-2);
  }

  .check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
    font-size: var(--text-sm);
  }

  .check input {
    width: 20px;
    height: 20px;
    accent-color: var(--ink);
  }

  summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;
    font-size: var(--text-sm);
    color: var(--ink-2);
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-1) var(--space-4);
    margin: 0;
    font-size: var(--text-xs);
    color: var(--ink-2);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>

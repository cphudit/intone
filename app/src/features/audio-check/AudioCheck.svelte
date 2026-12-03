<script lang="ts">
  // Phase 2 harness: just enough UI to see the audio pipeline work end to
  // end. The tuner (Phase 3) replaces this component.
  import { noteName } from '@intone/pitch-core';
  import { onDestroy } from 'svelte';
  import { AudioSession, stopMessage } from '../../audio/audio-session.ts';
  import { Field, Flag } from '../../audio/frame-ring.ts';

  const session = new AudioSession();
  let snapshot = $state.raw(session.getState());
  const unsubscribe = session.subscribe(() => (snapshot = session.getState()));

  let note = $state('—');
  let cents = $state('—');
  let frameRequest = 0;

  function paint(): void {
    session.drainFrames((record) => {
      const voiced = (record[Field.Flags]! & Flag.Voiced) !== 0;
      if (voiced) {
        note = noteName(record[Field.Note]!);
        const value = Math.round(record[Field.Cents]!);
        cents = `${value > 0 ? '+' : ''}${value} ¢`;
      } else {
        note = '—';
        cents = '—';
      }
    });
    frameRequest = requestAnimationFrame(paint);
  }

  // The render loop runs only while the microphone is open.
  $effect(() => {
    if (snapshot.status !== 'running') {
      note = '—';
      cents = '—';
      return undefined;
    }
    frameRequest = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frameRequest);
  });

  onDestroy(() => {
    unsubscribe();
    session.stop();
  });

  const running = $derived(snapshot.status === 'running' || snapshot.status === 'starting');
  const detector = $derived(snapshot.detector);
</script>

<section aria-label="Audio pipeline check">
  <button type="button" onclick={() => (running ? session.stop('user') : void session.start())}>
    {snapshot.status === 'starting' ? 'Starting…' : running ? 'Pause' : snapshot.status === 'error' ? 'Try again' : 'Start'}
  </button>

  <p class="note" data-testid="note" aria-label="Detected note">{note}</p>
  <p class="cents" data-testid="cents" aria-label="Cents from the note">{cents}</p>

  <p class="status" data-testid="status">
    {#if snapshot.status === 'stopped' && snapshot.stopCause}
      {stopMessage(snapshot.stopCause)}
    {:else}
      {snapshot.status}
    {/if}
  </p>

  {#if snapshot.error}
    <p role="alert" class="problem">{snapshot.error.message}</p>
  {/if}

  {#each snapshot.warnings as warning (warning.code)}
    <p role="status" class="warning">{warning.message}</p>
  {/each}

  {#if snapshot.sampleRate}
    <dl>
      <dt>Input</dt>
      <dd>{snapshot.deviceLabel ?? 'unnamed device'}</dd>
      <dt>Sample rate</dt>
      <dd data-testid="sample-rate">{snapshot.sampleRate} Hz</dd>
      <dt>Window</dt>
      <dd>{snapshot.windowSize} samples</dd>
      <dt>Latency</dt>
      <dd>{snapshot.latencyMs === null ? '—' : `${snapshot.latencyMs.toFixed(1)} ms`}</dd>
      <dt>Transport</dt>
      <dd data-testid="transport">{snapshot.sharedTransport ? 'shared memory' : 'messages'}</dd>
      <dt>Detector</dt>
      <dd data-testid="detector-cost">
        {#if detector}
          {detector.meanMs.toFixed(3)} ms mean, {detector.maxMs.toFixed(2)} ms worst per hop
        {:else}
          —
        {/if}
      </dd>
      <dt>Overruns</dt>
      <dd data-testid="overruns">{detector ? detector.overruns : '—'}</dd>
    </dl>
  {/if}
</section>

<style>
  section {
    display: grid;
    justify-items: start;
    gap: var(--space-2);
  }

  button {
    padding: var(--space-2) var(--space-6);
    border: 1px solid var(--ink);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 3px;
  }

  p {
    margin: 0;
  }

  .note {
    font-family: var(--font-display);
    font-size: var(--text-3xl);
    line-height: 1;
  }

  .cents,
  .status,
  dl {
    font-family: var(--font-mono);
    font-size: var(--text-sm);
  }

  .problem,
  .warning {
    max-width: 48ch;
    color: var(--voice-text);
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-1) var(--space-4);
    margin: var(--space-2) 0 0;
    color: var(--ink-2);
  }

  dd {
    margin: 0;
  }
</style>

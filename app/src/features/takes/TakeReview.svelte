<script lang="ts">
  import { noteName } from '@intone/pitch-core';
  import { onMount } from 'svelte';
  import { t } from '../../i18n/index.ts';
  import { settings } from '../settings/settings.svelte.ts';
  import { TraceHistory } from '../tuner/history.ts';
  import { FREE_NOW_FRACTION, TraceRenderer } from '../tuner/trace-renderer.ts';
  import { clock } from './format.ts';
  import { TakePlayer } from './player.ts';
  import type { StoredTake } from './takes-store.ts';

  interface Props {
    take: StoredTake;
    onclose: () => void;
  }
  let { take, onclose }: Props = $props();

  let canvas: HTMLCanvasElement;
  let renderer: TraceRenderer | null = null;
  const player = new TakePlayer();
  let position = $state(0);
  let playing = $state(false);
  let failed = $state(false);
  let ready = $state(false);
  let frame = 0;
  /** The whole pitch line, so scrubbing can show any part of it. */
  let history: TraceHistory;

  const duration = $derived(ready ? player.duration : take.durationMs / 1000);

  /** Keep the view on the part of the line near the playhead. */
  function focusNear(seconds: number): number {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < take.pitch.length; i += 2) {
      const midi = take.pitch[i + 1]!;
      if (!Number.isNaN(midi) && Math.abs(take.pitch[i]! - seconds) < 3) {
        sum += midi;
        n++;
      }
    }
    return n > 0 ? sum / n : Number.NaN;
  }

  function draw(): void {
    const near = focusNear(position);
    renderer?.draw({
      now: position,
      heldNote: Number.NaN,
      tolerance: settings.value.tolerance,
      reducedMotion: false,
      targets: null,
      focusMidi: Number.isNaN(near) ? 60 : near,
      nowFraction: FREE_NOW_FRACTION / 2,
    });
  }

  function loop(): void {
    position = player.position;
    playing = player.playing;
    draw();
    frame = playing ? requestAnimationFrame(loop) : 0;
  }

  function startLoop(): void {
    if (!frame) frame = requestAnimationFrame(loop);
  }

  async function toggle(): Promise<void> {
    if (!ready) return;
    if (player.playing) player.pause();
    else await player.play();
    playing = player.playing;
    startLoop();
  }

  async function scrub(event: Event): Promise<void> {
    await player.seek(Number((event.currentTarget as HTMLInputElement).value));
    position = player.position;
    playing = player.playing;
    draw();
    startLoop();
  }

  onMount(() => {
    history = new TraceHistory(Math.max(1, take.pitch.length / 2));
    for (let i = 0; i < take.pitch.length; i += 2) {
      const midi = take.pitch[i + 1]!;
      history.push(take.pitch[i]!, midi, Number.NaN, !Number.isNaN(midi), false);
    }
    renderer = new TraceRenderer(canvas, history, (midi) => noteName(midi, { naming: settings.value.naming, accidental: settings.value.accidental }));
    renderer.readPalette();
    renderer.resize();
    draw();
    const observer = new ResizeObserver(() => {
      renderer?.resize();
      draw();
    });
    observer.observe(canvas);
    player
      .load(take.audio)
      .then(() => {
        ready = true;
        draw();
      })
      .catch(() => {
        failed = true;
      });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      player.dispose();
    };
  });
</script>

<section class="review" aria-labelledby="review-title">
  <h2 id="review-title">{t('takes.reviewing')}</h2>

  {#if failed}
    <p class="notice" role="alert">{t('takes.loadError')}</p>
  {/if}

  <div class="trace" role="img" aria-label={t('tuner.traceLabel', { seconds: 12 })}>
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
  </div>

  <div class="transport">
    <button type="button" class="btn" onclick={toggle} disabled={!ready} data-testid="take-play">{playing ? t('takes.pause') : t('takes.play')}</button>
    <input
      type="range"
      min="0"
      max={duration}
      step="0.05"
      value={position}
      oninput={scrub}
      disabled={!ready}
      aria-label={t('takes.scrub')}
      data-testid="take-scrub"
    />
    <span class="mono" data-testid="take-position">{t('takes.position', { now: clock(position), total: clock(duration) })}</span>
  </div>

  <button type="button" class="btn" onclick={onclose}>{t('takes.close')}</button>
</section>

<style>
  .review {
    display: grid;
    gap: var(--space-3);
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-xl);
    font-weight: 500;
  }

  .notice {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border: var(--hairline);
    border-radius: var(--radius-sm);
    background: var(--band);
  }

  .trace {
    height: 14rem;
    border: var(--hairline);
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }

  .transport {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .transport input[type='range'] {
    flex: 1 1 12rem;
    accent-color: var(--ink);
  }

</style>

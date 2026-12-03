<script lang="ts">
  import { noteName } from '@intone/pitch-core';
  import { onMount } from 'svelte';
  import { t } from '../../i18n/index.ts';
  import { settings } from '../settings/settings.svelte.ts';
  import { tuner } from './controller.svelte.ts';
  import { FREE_NOW_FRACTION, TraceRenderer } from './trace-renderer.ts';

  let canvas: HTMLCanvasElement;
  let renderer: TraceRenderer | null = null;

  const labeler = () => (midi: number) =>
    noteName(midi, { naming: settings.value.naming, accidental: settings.value.accidental });

  function drawIdle(): void {
    renderer?.draw({ now: 0, heldNote: Number.NaN, tolerance: settings.value.tolerance, reducedMotion: false, targets: null, focusMidi: Number.NaN, nowFraction: FREE_NOW_FRACTION });
  }

  onMount(() => {
    renderer = new TraceRenderer(canvas, tuner.history, labeler());
    renderer.readPalette();
    renderer.resize();
    tuner.attachRenderer(renderer);
    drawIdle();

    const observer = new ResizeObserver(() => {
      renderer?.resize();
      if (tuner.audio.status !== 'running') drawIdle();
    });
    observer.observe(canvas);
    const scheme = matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => {
      renderer?.readPalette();
      if (tuner.audio.status !== 'running') drawIdle();
    };
    scheme.addEventListener('change', onScheme);
    return () => {
      observer.disconnect();
      scheme.removeEventListener('change', onScheme);
      tuner.attachRenderer(null);
    };
  });

  // Names and theme follow the settings.
  $effect(() => {
    void settings.value.naming;
    void settings.value.accidental;
    void settings.value.theme;
    if (!renderer) return;
    renderer.setLabeler(labeler());
    renderer.readPalette();
    if (tuner.audio.status !== 'running') drawIdle();
  });
</script>

<div class="trace" role="img" aria-label={t('tuner.traceLabel', { seconds: 12 })}>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
</div>

<style>
  .trace {
    min-height: 12rem;
    height: 100%;
    border-top: var(--hairline);
    border-bottom: var(--hairline);
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>

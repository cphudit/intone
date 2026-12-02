<script lang="ts">
  // Tuning fork with one cycle of a waveform leaving it: the instrument and
  // the signal. Drawn on a 24-unit grid so it stays crisp at 16 px.
  let { size = 24 }: { size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path class="fork" d="M5 2.5v8.5a4 4 0 0 0 8 0V2.5M9 15v6.5" />
  <path class="wave" d="M15.5 8c1.25-2.5 2.5-2.5 3.75 0s2.5 2.5 3.75 0" />
</svg>

<style>
  path {
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .fork {
    stroke: var(--ink);
  }

  .wave {
    stroke: var(--voice);
  }
</style>

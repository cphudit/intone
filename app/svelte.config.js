/** @type {import('@sveltejs/vite-plugin-svelte').SvelteConfig} */
export default {
  compilerOptions: {
    runes: true,
    // By default Svelte builds DOM fragments by assigning a string to
    // <template>.innerHTML. Our CSP sets `require-trusted-types-for 'script'`
    // (app/public/_headers), which blocks that sink. 'tree' builds the same
    // nodes with createElement calls instead: slightly larger output, no
    // string-to-HTML anywhere.
    fragments: 'tree',
  },
};

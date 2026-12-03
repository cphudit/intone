/**
 * The page enforces `require-trusted-types-for 'script'`, which also covers
 * the URL given to a Worker or an AudioWorklet module. This policy turns a
 * string into a trusted script URL only when it points at our own origin, so
 * the pipeline can load its two files and nothing else can be loaded this way.
 */
let policy: TrustedTypePolicy | null | undefined;

export function trustedScriptUrl(url: string): string {
  if (policy === undefined) {
    policy =
      typeof trustedTypes === 'undefined'
        ? null
        : trustedTypes.createPolicy('intone-scripts', {
            createScriptURL(input: string): string {
              const resolved = new URL(input, location.href);
              if (resolved.origin !== location.origin) throw new TypeError(`Refusing to load a script from ${resolved.origin}`);
              return resolved.href;
            },
          });
  }
  // A TrustedScriptURL is accepted wherever a script URL string is, but the DOM typings do not say so.
  return policy ? (policy.createScriptURL(url) as unknown as string) : url;
}

// The Trusted Types API is not in the TypeScript DOM typings yet. Only the part
// trusted-url.ts uses is declared here.
interface TrustedScriptURL {
  toString(): string;
}

interface TrustedTypePolicy {
  createScriptURL(input: string): TrustedScriptURL;
}

interface TrustedTypePolicyFactory {
  createPolicy(name: string, rules: { createScriptURL?(input: string): string }): TrustedTypePolicy;
}

declare const trustedTypes: TrustedTypePolicyFactory | undefined;

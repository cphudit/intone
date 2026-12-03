import en from './en.json';

/** Every message the interface can show. English is the source; other languages add files of the same keys. */
export type MessageKey = keyof typeof en;

const messages: Record<MessageKey, string> = en;

/** Look up a message and fill its {placeholders}. */
export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  return messages[key].replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

const SHORT: Record<string, string> = { '\n': '\\n', '\r': '\\r', '\t': '\\t', '\\': '\\\\' };

/**
 * A name from the track as a Markdown code span. Names are data: a backtick or a line break would end the span, and what
 * follows would read as our own words. Those and invisible characters are written as in JSON, so the exact name can be read back.
 */
export function code(name: string): string {
  if (name === '') return '`(empty)`';
  if (!/[`\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) return `\`${name}\``;
  return `\`${name.replace(/[`\\\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (char) => SHORT[char]
    ?? Array.from({ length: char.length }, (_, i) => `\\u${char.charCodeAt(i).toString(16).padStart(4, '0')}`).join(''))}\``;
}

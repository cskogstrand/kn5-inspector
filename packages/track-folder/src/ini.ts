export type Ini = Map<string, Map<string, string>>;

/**
 * Reads an ini the way the game is reported to, quirks included: keys are not trimmed, the first non-empty value of a
 * repeated key wins and a repeated section starts over. Lines that fit nothing are ignored.
 * https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/data/ini.rs
 */
export function parseIni(text: string): Ini {
  const ini: Ini = new Map();
  let section: Map<string, string> | undefined;
  for (const line of text.split(/\r?\n/)) {
    const header = /\[(.*?)\]/.exec(line);
    if (header) {
      section = new Map();
      ini.set(header[1] ?? '', section);
      continue;
    }
    const content = line.split(';', 1)[0] ?? '';
    const equals = content.indexOf('=');
    if (!section || equals < 1) continue;
    const key = content.slice(0, equals);
    if (!section.get(key)) section.set(key, content.slice(equals + 1).trimEnd());
  }
  return ini;
}

/** `[PREFIX_0]`, `[PREFIX_1]` ... up to the first missing number, where the game stops too. */
export function numbered(ini: Ini, prefix: string): Map<string, string>[] {
  const sections = [];
  for (let n = 0; ; n++) {
    const section = ini.get(`${prefix}_${n}`);
    if (!section) return sections;
    sections.push(section);
  }
}

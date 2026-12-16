import { code } from './text.ts';
import type { Finding } from './types.ts';

/** Findings of one rule with the same cause, in the order of the report. What another object causes is one problem, even when the numbers in the messages differ. */
export function problemsOf(findings: readonly Finding[]): Finding[][] {
  const problems = new Map<string, Finding[]>();
  for (const finding of findings) {
    const { related, explanation } = finding;
    const key = JSON.stringify([explanation, related ? [related.file, related.nodeIndex] : withoutName(finding)]);
    const known = problems.get(key);
    if (known) known.push(finding);
    else problems.set(key, [finding]);
  }
  return [...problems.values()];
}

/** Whether all findings give the same for `pick`. */
export const isShared = (group: readonly Finding[], pick: (finding: Finding) => unknown) => new Set(group.map((finding) => JSON.stringify(pick(finding)))).size < 2;

/** The message for all of a problem. `isWhole` says that only the names of the objects are missing from it. */
export function headingOf(group: readonly Finding[]): { text: string; isWhole: boolean } {
  const [first] = group as [Finding];
  if (group.length === 1) return { text: first.message, isWhole: true };
  return isShared(group, withoutName) ? { text: withoutName(first).replace(/^each/, 'Each'), isWhole: true }
    : { text: `${code(first.related?.object.name ?? '')} causes all of these:`, isWhole: false };
}

/** The message with the object it is about taken out, so the same problem in other objects reads the same. */
const withoutName = ({ message, object }: Finding) => object ? message.replace(code(object.name), 'each object below') : message;

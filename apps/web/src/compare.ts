import { code, layoutName, type Checked, type Finding, type Report } from '@kn5-inspector/validator';

/** One check of a track. Text and numbers only, so it can be kept when the track is opened again. `stamps` is the state of every file on disk. */
export type Check = { report: Report; checked: Checked; stamps: ReadonlyMap<string, string> };

export type Comparison = {
  since: Date;
  /** No file has another size or time than it had then. */
  isUnchanged: boolean;
  fixed: Finding[];
  fresh: ReadonlySet<Finding>;
  unchanged: number;
  /** Were found before, and nothing can be said about them now. */
  unknown: Finding[];
  /** Found now by something that did not run before, so they may be old. */
  unseen: number;
  /** From a finding before to the same one now. */
  again: ReadonlyMap<Finding, Finding>;
};

export const stampsOf = (files: ReadonlyMap<string, File>) => new Map([...files].map(([path, { size, lastModified }]) => [path, `${size} ${lastModified}`]));

/**
 * The same finding is the same rule, file, object and layouts. `nodeIndex` changes with every export, and messages have
 * measurements in them. Two objects can share a name and a path, so findings are paired one to one and the rest is counted.
 */
export function compare(before: Check, now: Check): Comparison {
  // A layout that came or went, or could not be checked, would make every finding another one.
  const isChecked = ({ layouts, skipped }: Report, id: string) => layouts.includes(id) && !skipped.some(({ reason }) => reason.startsWith(`Layout ${code(layoutName(id))} `));
  const shared = new Set(before.report.layouts.filter((id) => isChecked(before.report, id) && isChecked(now.report, id)));
  const places = new Map([...before.report.findings, ...now.report.findings].map((finding) => {
    const { ruleId, file, layouts } = finding;
    return [finding, JSON.stringify([ruleId, file, layouts.length === 0 ? null : layouts.filter((id) => shared.has(id))])];
  }));
  const nodeOf = ({ object, related }: Finding) => JSON.stringify([object && [object.parents, object.name], related && [related.file, related.object.parents, related.object.name]]);

  const again = new Map<Finding, Finding>();
  let old = before.report.findings, left = now.report.findings;
  /** The closest match first, so that of several alike the right one is left over. */
  const pair = (isSame: (a: Finding, b: Finding) => boolean) => {
    const taken = new Set<Finding>();
    for (const a of old) {
      const b = left.find((candidate) => !taken.has(candidate) && places.get(a) === places.get(candidate) && isSame(a, candidate));
      if (!b) continue;
      again.set(a, b);
      taken.add(b);
    }
    old = old.filter((finding) => !again.has(finding));
    left = left.filter((finding) => !taken.has(finding));
  };
  pair((a, b) => nodeOf(a) === nodeOf(b) && a.message === b.message);
  pair((a, b) => a.object !== undefined && nodeOf(a) === nodeOf(b));
  pair((a, b) => a.object !== undefined && b.object !== undefined && a.object.name === b.object.name && `${a.object.parents}` === `${b.object.parents}`);
  // Moved to another parent. Only when the name leaves no doubt.
  const isAlone = (list: readonly Finding[], finding: Finding) =>
    list.filter((other) => places.get(other) === places.get(finding) && other.object?.name === finding.object?.name).length === 1;
  pair((a, b) => a.object !== undefined && a.object.name === b.object?.name && isAlone(old, a) && isAlone(left, b));
  pair((a, b) => !a.object && !b.object && isSameSubject(a.message, b.message));

  const files = (check: Check) => new Set(check.checked.files.map(({ path }) => path));
  const [filesBefore, filesNow] = [files(before), files(now)];
  const isKnown = (finding: Finding, { report }: Check, theirs: ReadonlySet<string>, ours: ReadonlySet<string>) =>
    !isSkipped(finding, report) && !(finding.file !== undefined && theirs.has(finding.file) && !ours.has(finding.file))
    && (finding.layouts.length === 0 || finding.layouts.some((id) => report.layouts.includes(id)));
  const fixed = old.filter((finding) => isKnown(finding, now, filesBefore, filesNow));
  const fresh = new Set(left.filter((finding) => isKnown(finding, before, filesNow, filesBefore)));
  return {
    since: before.checked.time,
    isUnchanged: before.stamps.size === now.stamps.size && [...before.stamps].every(([path, stamp]) => now.stamps.get(path) === stamp),
    fixed, fresh, again, unchanged: again.size,
    unknown: old.filter((finding) => !fixed.includes(finding)), unseen: left.length - fresh.size,
  };
}

/** Without an object the first name in the message says what it is about. In a list that name may be the one that is gone. */
function isSameSubject(a: string, b: string): boolean {
  const names = (message: string) => message.split('`').filter((_, i) => i % 2 === 1);
  const [inA, inB] = [names(a), names(b)];
  const [firstA, firstB] = [inA[0], inB[0]];
  return firstA === undefined || firstB === undefined ? firstA === firstB : inB.includes(firstA) || inA.includes(firstB);
}

/** Whether the rule did not run on what the finding is about. The reason names the file or the layout, or neither when it is about all. */
function isSkipped({ ruleId, file, layouts }: Finding, { skipped }: Report): boolean {
  const names = [...(file === undefined ? [] : [file]), ...layouts.map(layoutName)].map(code);
  return skipped.some(({ ruleIds, reason }) => ruleIds.includes(ruleId) && (!reason.includes('`') || names.some((name) => reason.includes(name))));
}

/** Whether `now` can stand in for `before` the next time. When less was checked, the older one still knows more. */
export function isAsComplete(before: Check | undefined, now: Check): boolean {
  const gaps = ({ report }: Check) => report.skipped.reduce((sum, { ruleIds }) => sum + ruleIds.length, 0);
  return !before || gaps(now) <= gaps(before);
}

export function describeChange({ since, isUnchanged, fixed, fresh, unchanged, unknown, unseen }: Comparison): string {
  const time = since.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (isUnchanged) return `The files have not changed since ${time}.`;
  return [
    `Since ${time}: ${fixed.length} fixed, ${fresh.size} new, ${unchanged} unchanged.`,
    ...(unknown.length > 0 ? [`${unknown.length} could not be checked again.`] : []),
    ...(unseen > 0 ? [`${unseen} from checks that did not run then.`] : []),
  ].join(' ');
}

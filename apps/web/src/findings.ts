import { code, headingOf, isShared, layoutName, problemsOf, RULES, type Advice, type Finding, type FoundObject, type Report, type Severity } from '@kn5-inspector/validator';
import type { Filter, Row } from './rows.ts';

/** `text` is the whole message, or only the object when the heading of the problem says the rest. */
export type Item = { finding: Finding; text: string; where: string };
/** Findings with one cause, as in the agent report. `heading` is there when it has several. What all share is said once, as far up as it can be. */
export type Problem = { heading: string | undefined; explanation: string | undefined; where: string; items: Item[] };
export type RuleGroup = { ruleId: string; title: string; source: string; advice: Advice; count: number; explanation: string | undefined; where: string; problems: Problem[] };
export type SeverityGroup = { severity: Severity; count: number; rules: RuleGroup[] };

/** Whether a report without findings means anything. A file that could not be read skips every rule when it was opened by itself. */
export function coverage({ skipped }: Pick<Report, 'skipped'>, fileCount: number): 'nothing' | 'part' | 'all' {
  const unchecked = skipped.filter(({ ruleIds }) => ruleIds.length === RULES.length).length;
  return skipped.length === 0 ? 'all' : unchecked > 0 && unchecked >= fileCount ? 'nothing' : 'part';
}

/** For the tab, which is what people see first. A plain 0 would read as a pass. */
export function tabLabel(findings: number, covered: ReturnType<typeof coverage>): string {
  return covered === 'nothing' ? 'Findings: not checked' : `Findings (${findings})${covered === 'part' ? ', incomplete' : ''}`;
}

/** Severity, then rule, then problem. Keeps the order of the report. */
export function groupFindings({ findings, layouts: all }: Pick<Report, 'findings' | 'layouts'>): SeverityGroup[] {
  return (['error', 'warning', 'info'] as const).flatMap((severity): SeverityGroup[] => {
    const own = findings.filter((finding) => finding.severity === severity);
    const rules = RULES.flatMap(({ id, title, source, advice }): RuleGroup[] => {
      const ofRule = own.filter(({ ruleId }) => ruleId === id);
      return ofRule.length === 0 ? [] : [{ ruleId: id, title, source, advice, count: ofRule.length, ...describeProblems(ofRule, all) }];
    });
    return own.length === 0 ? [] : [{ severity, count: own.length, rules }];
  });
}

function describeProblems(findings: readonly Finding[], all: readonly string[]): Pick<RuleGroup, 'explanation' | 'where' | 'problems'> {
  const place = (finding: Finding) => placeOf(finding, all);
  const [first] = findings as [Finding];
  const samePlace = isShared(findings, place), sameExplanation = isShared(findings, ({ explanation }) => explanation);
  const problems = problemsOf(findings).map((group): Problem => {
    const [head] = group as [Finding];
    const { text, isWhole } = headingOf(group);
    const inGroup = !samePlace && isShared(group, place);
    const names = group.map(({ object }) => object?.name);
    return {
      heading: group.length > 1 ? text : undefined,
      explanation: sameExplanation ? undefined : head.explanation,
      where: inGroup ? place(head) : '',
      items: group.map((finding) => ({
        finding, where: samePlace || inGroup ? '' : place(finding),
        text: group.length > 1 && isWhole && finding.object ? nameOf(finding.object, names.filter((name) => name === finding.object?.name).length > 1) : finding.message,
      })),
    };
  });
  return { explanation: sameExplanation ? first.explanation : undefined, where: samePlace ? place(first) : '', problems };
}

/** With the parents when the name alone does not tell which one it is. */
const nameOf = ({ name, parents }: FoundObject, isShared: boolean) => `${code(name)}${isShared && parents.length > 0 ? ` under ${code(parents.join('/'))}` : ''}`;

/** File and layouts. Layouts are left out when there is only one. */
function placeOf({ file, layouts }: Finding, all: readonly string[]): string {
  const names = layouts.length === all.length ? 'all layouts' : `${layouts.length === 1 ? 'layout' : 'layouts'} ${layouts.map(layoutName).join(', ')}`;
  return [...(file === undefined ? [] : [file]), ...(all.length < 2 || layouts.length === 0 ? [] : [names])].join(', ');
}

/** The layout to show for a finding: the current one when the finding applies to it. */
export const layoutFor = ({ layouts }: Finding, current: string) => layouts.includes(current) ? current : layouts[0] ?? current;

/** The node of a finding, and the other node it names. */
export function rowsFor({ file, nodeIndex, related }: Finding, rows: readonly Row[]): Row[] {
  const find = (inFile: string | undefined, index: number | undefined) => rows.find((row) => row.file === inFile && row.index === index);
  return [find(file, nodeIndex), related && find(related.file, related.nodeIndex)].filter((row) => row !== undefined);
}

/** Shows `rows` whatever else the filter hides. They lose that when something else is revealed. */
export function reveal(filter: Filter, rows: readonly Row[]): Filter {
  return { ...filter, revealed: new Set(rows) };
}

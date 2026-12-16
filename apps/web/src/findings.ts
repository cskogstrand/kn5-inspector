import { layoutName, RULES, type Finding, type Report, type Severity } from '@kn5-inspector/validator';
import type { Filter, Row } from './rows.ts';

/** Findings of a rule that differ in their message only. */
export type Block = { explanation: string | undefined; where: string; findings: Finding[] };
export type RuleGroup = { ruleId: string; title: string; source: string; count: number; blocks: Block[] };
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

/** Severity, then rule, then what is shared, so many alike take one heading. Keeps the order of the report. */
export function groupFindings({ findings, layouts: all }: Pick<Report, 'findings' | 'layouts'>): SeverityGroup[] {
  const groups: SeverityGroup[] = [];
  for (const finding of findings) {
    const { severity, ruleId, source, explanation } = finding;
    const where = placeOf(finding, all);
    const group = findOrAdd(groups, (item) => item.severity === severity, { severity, count: 0, rules: [] });
    const rule = findOrAdd(group.rules, (item) => item.ruleId === ruleId,
      { ruleId, source, title: RULES.find(({ id }) => id === ruleId)?.title ?? '', count: 0, blocks: [] });
    const block = findOrAdd(rule.blocks, (item) => item.explanation === explanation && item.where === where, { explanation, where, findings: [] });
    group.count++;
    rule.count++;
    block.findings.push(finding);
  }
  return groups;
}

function findOrAdd<T>(list: T[], matches: (item: T) => boolean, added: T): T {
  const known = list.find(matches);
  if (!known) list.push(added);
  return known ?? added;
}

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

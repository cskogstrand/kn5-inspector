import { code } from './text.ts';
import { layoutName, RULES } from './validate.ts';
import type { Finding, Report, Severity } from './types.ts';

const HEADINGS: Record<Severity, string> = { error: 'Error', warning: 'Warning', info: 'Info' };

export function countBySeverity(findings: readonly Finding[]): Record<Severity, number> {
  const counts = { error: 0, warning: 0, info: 0 };
  for (const { severity } of findings) counts[severity]++;
  return counts;
}

export function formatJson(report: Report): string {
  return JSON.stringify({ ...report, counts: countBySeverity(report.findings) }, null, 2);
}

/** Readable in a terminal too. */
export function formatMarkdown(report: Report): string {
  const counts = countBySeverity(report.findings);
  const lines = [`# ${report.target}`, ''];
  if (report.layouts.length > 1) lines.push(`Layouts: ${report.layouts.map(layoutName).join(', ')}`, '');
  lines.push(`${plural(counts.error, 'error')}, ${plural(counts.warning, 'warning')}, ${counts.info} info`);

  let severity: Severity | undefined;
  let group: string | undefined;
  let explanation: string | undefined;
  // Findings are sorted by severity and rule, so the same place comes together too.
  for (const finding of report.findings) {
    const { ruleId, source, file, layouts } = finding;
    if (finding.severity !== severity) {
      severity = finding.severity;
      lines.push('', `## ${HEADINGS[severity]}`);
      group = undefined;
    }
    if (ruleId !== group) {
      group = ruleId;
      explanation = undefined;
      lines.push('', `### ${ruleId} ${RULES.find((rule) => rule.id === ruleId)?.title ?? ''}`, '', `Source: ${source}`, '');
    }
    if (finding.explanation !== explanation) {
      explanation = finding.explanation;
      if (explanation !== undefined) lines.push(explanation, '');
    }
    const where = [
      ...(file === undefined ? [] : [code(file)]),
      ...(layouts.length === 0 || report.layouts.length < 2 ? []
        : [layouts.length === report.layouts.length ? 'all layouts' : layouts.map(layoutName).join(', ')]),
    ].join('; ');
    lines.push(`- ${finding.message}${where && ` [${where}]`}`);
  }
  for (const { ruleIds, reason } of report.skipped) lines.push('', `Not checked: ${ruleIds.join(', ')}. ${reason}`);
  // Names come from the file. Control characters could change the terminal or break the lines.
  return `${lines.map((line) => line.replace(/\p{Cc}/gu, '?')).join('\n')}\n`;
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

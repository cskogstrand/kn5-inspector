import { countBySeverity, formatAgent, formatJson, formatMarkdown, type Checked, type Finding, type Report, type Severity } from '@kn5-inspector/validator';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { coverage, groupFindings, type RuleGroup } from './findings.ts';

/** What validation is doing. `path` is the file it reads, or absent while the rules run. */
export type Validation = { state: 'waiting' } | { state: 'running'; path: string | undefined } | { state: 'failed'; message: string } | { state: 'done'; report: Report; checked: Checked };

const NAMES: Record<Severity, [string, string]> = { error: ['Error', 'Errors'], warning: ['Warning', 'Warnings'], info: ['Info', 'Info'] };
/** A rule with more findings than this starts closed. */
const MANY = 5;

export function Findings({ validation, current, onJump, hidden }: {
  validation: Validation; current: Finding | undefined; onJump: (finding: Finding) => void; hidden: boolean;
}) {
  const report = validation.state === 'done' ? validation.report : undefined;
  const groups = useMemo(() => report ? groupFindings(report) : [], [report]);
  const box = useRef<HTMLElement>(null);
  // The facts about the node take the lower part of the panel, and would cover what was clicked.
  useEffect(() => { box.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }); }, [current]);
  return (
    <section ref={box} class="findings" aria-label="Findings" hidden={hidden}>
      <div role="status">
        {validation.state === 'waiting' && <p>The track is checked as soon as it is shown.</p>}
        {validation.state === 'running' && <p>{validation.path === undefined ? 'Running the rules' : `Reading ${validation.path} to check every layout`}</p>}
        {validation.state === 'failed' && <p class="bad">The check stopped, so nothing is known about this track. {validation.message}</p>}
        {validation.state === 'done' && <p>{summarize(validation.report, coverage(validation.report, validation.checked.files.length))}</p>}
      </div>
      {validation.state === 'running' && <progress aria-label="Checking the track" />}
      {report && (
        <div class="export">
          <button type="button" onClick={() => { save(`${report.target}-findings.json`, 'application/json', `${formatJson(report)}\n`); }}>Export JSON</button>
          <button type="button" onClick={() => { save(`${report.target}-findings.md`, 'text/markdown', formatMarkdown(report)); }}>Export Markdown</button>
        </div>
      )}
      {/* Without a rule that ran it would say that there is nothing to fix. */}
      {validation.state === 'done' && coverage(validation.report, validation.checked.files.length) !== 'nothing' && <AgentReport key={validation.checked.time.getTime()} {...validation} />}
      {report && report.skipped.length > 0 && (
        <details class="skipped" open={report.skipped.some(({ reason }) => reason.includes('could not be read'))}>
          <summary>Some rules did not run</summary>
          <ul>{report.skipped.map(({ ruleIds, reason }) => <li key={reason}><Message text={reason} /> <span>{ruleIds.join(', ')}</span></li>)}</ul>
        </details>
      )}
      {groups.map(({ severity, count, rules }) => (
        <section key={severity} class={severity}>
          <h2>{NAMES[severity][count === 1 ? 0 : 1]} <span>{count}</span></h2>
          {rules.map((rule) => <Rule key={rule.ruleId} rule={rule} current={current} onJump={onJump} />)}
        </section>
      ))}
    </section>
  );
}

/** One click to what an AI agent needs to fix the track. */
function AgentReport({ report, checked }: { report: Report; checked: Checked }) {
  const [includeInfo, setIncludeInfo] = useState(true);
  const [result, setResult] = useState<'copied' | 'refused'>();
  const { info } = countBySeverity(report.findings);
  const text = () => formatAgent(report, checked, includeInfo);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setResult('copied');
    } catch {
      setResult('refused');
    }
  };
  return (
    <section class="agent" aria-labelledby="agent-title">
      <h3 id="agent-title">Report for an AI agent</h3>
      <p>Explains each finding and how to fix it in Blender. Paste it into the agent that works on the track.</p>
      <div class="actions">
        <button type="button" onClick={() => { void copy(); }}>Copy report</button>
        <button type="button" onClick={() => { save(`${report.target}-agent-report.md`, 'text/markdown', text()); }}>Download report</button>
        {info > 0 && <label><input type="checkbox" checked={includeInfo} onChange={() => { setIncludeInfo(!includeInfo); setResult(undefined); }} />Include info ({info})</label>}
      </div>
      <p role="status" class={result === 'refused' ? 'bad' : ''}>
        {result === 'copied' && 'Copied.'}
        {result === 'refused' && 'The browser did not allow copying. Download the report instead.'}
      </p>
    </section>
  );
}

function summarize({ findings, layouts }: Report, covered: ReturnType<typeof coverage>): string {
  if (covered === 'nothing') return 'Not checked: no rule could run.';
  const scope = layouts.length > 1 ? ` in ${layouts.length} layouts` : '';
  if (findings.length === 0) return covered === 'part' ? `No findings${scope} from the rules that ran. The check is incomplete.` : `No findings${scope}. Every rule ran.`;
  const { error, warning, info } = countBySeverity(findings);
  return `${error} ${error === 1 ? 'error' : 'errors'}, ${warning} ${warning === 1 ? 'warning' : 'warnings'} and ${info} info${scope}${covered === 'part' ? '. The check is incomplete.' : ''}`;
}

function Rule({ rule: { ruleId, title, source, count, blocks }, current, onJump }: { rule: RuleGroup; current: Finding | undefined; onJump: (finding: Finding) => void }) {
  return (
    <details class="rule" open={count <= MANY}>
      <summary><b>{ruleId}</b> <Message text={title} /> <span class="count">{count}</span></summary>
      {blocks.map(({ explanation, where, findings }) => (
        <div key={`${explanation ?? ''}\n${where}`}>
          {explanation !== undefined && <p><Message text={explanation} /></p>}
          {where !== '' && <p class="where">{where}</p>}
          <ul>
            {findings.map((finding, i) => (
              <li key={i}>
                {finding.nodeIndex === undefined
                  ? <Message text={finding.message} />
                  : <button type="button" aria-current={finding === current} title="Show it in the tree and the 3D view" onClick={() => { onJump(finding); }}><Message text={finding.message} /></button>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p class="where">Source: {/^https?:/.test(source) ? <a href={source} target="_blank" rel="noreferrer">{new URL(source).hostname}</a> : source}</p>
    </details>
  );
}

/** Names are between backticks in a message. */
const Message = ({ text }: { text: string }) => <>{text.split('`').map((part, i) => i % 2 === 1 ? <code key={i}>{part}</code> : part)}</>;

function save(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The browser may start reading after the click has returned.
  setTimeout(() => { URL.revokeObjectURL(url); }, 60_000);
}

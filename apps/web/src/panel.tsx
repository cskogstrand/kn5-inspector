import { countBySeverity, formatAgent, formatJson, formatMarkdown, type Checked, type Finding, type Report, type Severity } from '@kn5-inspector/validator';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Comparison } from './compare.ts';
import { coverage, groupFindings, type Problem, type RuleGroup } from './findings.ts';
import { useShortcuts } from './keys.ts';

/** What validation is doing. `path` is the file it reads, or absent while the rules run. */
export type Validation = { state: 'waiting' } | { state: 'running'; path: string | undefined } | { state: 'failed'; message: string } | { state: 'done'; report: Report; checked: Checked };

const NAMES: Record<Severity, [string, string]> = { error: ['Error', 'Errors'], warning: ['Warning', 'Warnings'], info: ['Info', 'Info'] };
/** A problem with more objects than this starts closed. */
const MANY = 5;

/** Stays in the page during a reload, so what was open and how far it was scrolled can be put back. */
export function Findings({ validation, comparison, current, isKept, isOnItsWay, onJump, hidden }: {
  validation: Validation; comparison: Comparison | undefined; current: Finding | undefined; /** From before a reload, so the list stays where it was. */ isKept: boolean; /** Its object is not selected yet, so the facts about it are still to come. */ isOnItsWay: boolean; onJump: (finding: Finding) => void; hidden: boolean;
}) {
  const report = validation.state === 'done' ? validation.report : undefined;
  const groups = useMemo(() => report ? groupFindings(report) : [], [report]);
  const box = useRef<HTMLElement>(null);
  /** What was opened or closed by hand. */
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const toggle = (key: string, open: boolean) => { setToggled((before) => new Map(before).set(key, open)); };
  const steps = useMemo(() => groups.flatMap(({ severity, rules }) => rules.flatMap((rule) => rule.problems.flatMap((problem) => problem.items
    .filter(({ finding }) => finding.nodeIndex !== undefined).map(({ finding }) => ({ finding, keys: [keyOf(severity, rule), keyOf(severity, rule, problem)] }))))), [groups]);
  const at = steps.findIndex(({ finding }) => finding === current);
  /** Where to go on from when the selection was cleared. */
  const lastAt = useRef(-1);
  if (at >= 0) lastAt.current = at;
  const step = (by: 1 | -1) => {
    const next = steps[at >= 0 ? at + by : Math.max(0, Math.min(steps.length - 1, lastAt.current))];
    if (!next) return;
    setToggled((before) => new Map([...before, ...next.keys.map((key) => [key, true] as const)]));
    onJump(next.finding);
  };
  useShortcuts({ n: () => { step(1); }, p: () => { step(-1); } });
  const scrolled = useRef(0);
  useLayoutEffect(() => { if (report && !hidden && box.current) box.current.scrollTop = scrolled.current; }, [report, hidden]);
  /** Where the current finding is in the list, and whether it can be seen. */
  const place = useRef<{ top: number; isSeen: boolean }>(undefined);
  const measure = () => {
    const row = box.current?.querySelector('[aria-current="true"]')?.getBoundingClientRect(), list = box.current?.getBoundingClientRect();
    return row && list && { top: row.top - list.top, isSeen: row.top >= list.top && row.bottom <= list.bottom + 1 };
  };
  // Before the next paint: scrolling is measured too, and would overwrite what is needed here.
  useLayoutEffect(() => {
    const before = place.current, now = measure();
    // After a reload there can be more or less above it.
    if (isKept && box.current && before && now) box.current.scrollTop += now.top - before.top;
    // The facts about the node take the lower part of the panel, and would cover what was clicked.
    if (!isKept || before?.isSeen) box.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
    if (current) place.current = measure();
  }, [current, isOnItsWay]);
  return (
    <section ref={box} class="findings" aria-label="Findings" hidden={hidden} onScroll={(event) => {
      if (!report) return;
      scrolled.current = event.currentTarget.scrollTop;
      if (current) place.current = measure();
    }}>
      <div role="status">
        {validation.state === 'waiting' && <p>The track is checked as soon as it is shown.</p>}
        {validation.state === 'running' && <p>{validation.path === undefined ? 'Running the rules' : `Reading ${validation.path} to check every layout`}</p>}
        {validation.state === 'failed' && <p class="bad">The check stopped, so nothing is known about this track. {validation.message}</p>}
        {validation.state === 'done' && <p>{summarize(validation.report, coverage(validation.report, validation.checked.files.length))}</p>}
      </div>
      {validation.state === 'running' && <progress aria-label="Checking the track" />}
      {report && report.skipped.length > 0 && (
        <details class="skipped" open={report.skipped.some(({ reason }) => reason.includes('could not be read'))}>
          <summary>Some rules did not run</summary>
          <ul>{report.skipped.map(({ ruleIds, reason }) => <li key={reason}><Message text={reason} /> <span>{ruleIds.join(', ')}</span></li>)}</ul>
        </details>
      )}
      {steps.length > 0 && (
        <div class="steps">
          <button type="button" disabled={at === 0} onClick={() => { step(-1); }}>Previous <kbd>P</kbd></button>
          <button type="button" disabled={at === steps.length - 1} onClick={() => { step(1); }}>Next <kbd>N</kbd></button>
          <span role="status">{at >= 0 ? `${at + 1} of ${steps.length}` : `${steps.length} with an object`}</span>
        </div>
      )}
      {comparison && comparison.fixed.length > 0 && <Gone title="Fixed" findings={comparison.fixed} />}
      {comparison && comparison.unknown.length > 0 && <Gone title="Not checked again" findings={comparison.unknown} />}
      {groups.map(({ severity, count, rules }) => (
        <section key={severity} class={severity}>
          <h2>{NAMES[severity][count === 1 ? 0 : 1]} <span>{count}</span></h2>
          {rules.map((rule) => (
            <Rule key={rule.ruleId} rule={rule} current={current} fresh={comparison?.fresh ?? NONE} onJump={onJump}
              isOpen={(problem) => toggled.get(keyOf(severity, rule, problem)) ?? (problem ? problem.items.length <= MANY : severity !== 'info')}
              onToggle={(open, problem) => { toggle(keyOf(severity, rule, problem), open); }} />
          ))}
        </section>
      ))}
      {report && (
        <div class="export">
          <button type="button" onClick={() => { save(`${report.target}-findings.json`, 'application/json', `${formatJson(report)}\n`); }}>Export JSON</button>
          <button type="button" onClick={() => { save(`${report.target}-findings.md`, 'text/markdown', formatMarkdown(report)); }}>Export Markdown</button>
        </div>
      )}
      {/* Without a rule that ran it would say that there is nothing to fix. */}
      {validation.state === 'done' && coverage(validation.report, validation.checked.files.length) !== 'nothing' && <AgentReport key={validation.checked.time.getTime()} {...validation} />}
    </section>
  );
}

const keyOf = (severity: Severity, { ruleId }: RuleGroup, problem?: Problem) => `${severity} ${ruleId} ${problem?.heading ?? ''}`;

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

/** Findings from the last check that are not in this one. Their objects may be gone, so there is nothing to jump to. */
function Gone({ title, findings }: { title: string; findings: readonly Finding[] }) {
  return (
    <details class="gone">
      <summary>{title} <span class="count">{findings.length}</span></summary>
      <ul>{findings.map((finding, i) => <li key={i}><b>{finding.ruleId}</b> <Message text={finding.message} /></li>)}</ul>
    </details>
  );
}

const NONE: ReadonlySet<Finding> = new Set();

type RuleProps = {
  rule: RuleGroup; current: Finding | undefined; fresh: ReadonlySet<Finding>; onJump: (finding: Finding) => void;
  /** Of the rule itself, or of one of its problems. */
  isOpen: (problem?: Problem) => boolean; onToggle: (open: boolean, problem?: Problem) => void;
};

function Rule({ rule, current, fresh, onJump, isOpen, onToggle }: RuleProps) {
  const { ruleId, title, source, advice, count, explanation, where, problems } = rule;
  const folding = (problem?: Problem) => ({
    open: isOpen(problem),
    onToggle: (event: { currentTarget: HTMLDetailsElement }) => { if (event.currentTarget.open !== isOpen(problem)) onToggle(event.currentTarget.open, problem); },
  });
  const added = (items: Problem['items']) => {
    const { length } = items.filter(({ finding }) => fresh.has(finding));
    return length > 0 && <span class="new">{length} new</span>;
  };
  const list = ({ items }: Problem) => (
    <ul>
      {items.map(({ finding, text, where: place }, i) => (
        <li key={i}>
          {fresh.has(finding) && <span class="new">New</span>}
          {finding.nodeIndex === undefined
            ? <Message text={text} />
            : <button type="button" aria-current={finding === current} title="Show it in the tree and the 3D view" onClick={() => { onJump(finding); }}><Message text={text} /></button>}
          {place !== '' && <p class="where">{place}</p>}
        </li>
      ))}
    </ul>
  );
  return (
    <details class="rule" {...folding()}>
      <summary><b>{ruleId}</b> <span><Message text={title} /></span> <span class="count">{count}{problems.length > 1 && problems.length < count && ` in ${problems.length} problems`}</span>{added(problems.flatMap(({ items }) => items))}</summary>
      {explanation !== undefined && <p><Message text={explanation} /></p>}
      {where !== '' && <p class="where">{where}</p>}
      <details class="fix">
        <summary>How to fix</summary>
        <dl>
          <dt>Likely consequence</dt><dd><Message text={advice.consequence} /></dd>
          <dt>Fix</dt><dd><Message text={advice.fix} /></dd>
          {advice.ask !== undefined && <><dt>Ask first</dt><dd><Message text={advice.ask} /></dd></>}
          <dt>Fixed when</dt><dd><Message text={advice.done} /></dd>
          <dt>Source</dt><dd>{/^https?:/.test(source) ? <a href={source} target="_blank" rel="noreferrer">{new URL(source).hostname}</a> : source}</dd>
        </dl>
      </details>
      {problems.map((problem, i) => (
        <div key={i} class="cause">
          {problem.explanation !== undefined && <p><Message text={problem.explanation} /></p>}
          {problem.where !== '' && <p class="where">{problem.where}</p>}
          {problem.heading === undefined ? list(problem) : (
            <details {...folding(problem)}>
              <summary><span><Message text={problem.heading} /></span> <span class="count">{problem.items.length}</span>{added(problem.items)}</summary>
              {list(problem)}
            </details>
          )}
        </div>
      ))}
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

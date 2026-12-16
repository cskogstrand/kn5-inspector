import type { Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { Surface, TrackFolder } from '@kn5-inspector/track-folder';
import { layoutName, type Finding } from '@kn5-inspector/validator';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { TrackSession, type Progress } from './client.ts';
import { Details } from './details.tsx';
import { layoutFor, reveal, rowsFor } from './findings.ts';
import { fromDrop, fromPicker, type TrackInput } from './input.ts';
import { Legend } from './legend.tsx';
import { Findings, type Validation } from './panel.tsx';
import { buildRows, listRows, type Filter, type Row } from './rows.ts';
import { textureSource } from './textures.ts';
import { describeOff, rowsOfKinds, toggleOnly, type SurfaceKind } from './surfaces.ts';
import { applyTheme, parseTheme, readTheme } from './theme.ts';
import { Tree } from './tree.tsx';
import { Viewer, type CameraMode, type Mode } from './viewer.ts';

type Opened = { session: TrackSession; track: TrackFolder; isFolder: boolean; scenes: Map<string, Kn5Scene> };

const MODES: [Mode, string][] = [['textured', 'Textured'], ['wireframe', 'Wireframe'], ['material', 'Materials'], ['surface', 'Surfaces']];
const CAMERAS: [CameraMode, string][] = [['orbit', 'Orbit'], ['fly', 'Fly']];
const SHOW: ['physical' | 'visual' | 'ac' | 'undrawn', string, string][] = [
  ['physical', 'Physical', 'Meshes with a surface number, such as 1ROAD'],
  ['visual', 'Visual', 'Meshes without physics'],
  ['ac', 'AC objects', 'Spawns, timing gates and other AC_ objects'],
  ['undrawn', 'Invisible in game', 'Meshes that are inactive, not visible or not renderable'],
];
const NO_SURFACES: readonly Surface[] = [];
const ALL: Filter = { physical: true, visual: true, ac: true, undrawn: false, physics: false, hidden: new Set(), surfaceOff: new Set(), revealed: new Set() };

export function App() {
  const stage = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer>(undefined);
  const session = useRef<TrackSession>(undefined);
  const [opened, setOpened] = useState<Opened>();
  const [layoutId, setLayoutId] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState<Progress | 'opening'>();
  const [problems, setProblems] = useState<string[]>([]);
  const [textureProblems, setTextureProblems] = useState<string[]>([]);
  const [selected, setSelected] = useState<Row>();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<Row>>(new Set());
  const [filter, setFilter] = useState(ALL);
  /** Switched off in the legend, in every mode. */
  const [kindsOff, setKindsOff] = useState<ReadonlySet<SurfaceKind>>(new Set());
  const [mode, setMode] = useState<Mode>('textured');
  const [camera, setCamera] = useState<CameraMode>('orbit');
  const [lod, setLod] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [theme, setTheme] = useState(() => readTheme());
  const isNarrow = useMedia('(max-width: 760px)');
  const isSystemDark = useMedia('(prefers-color-scheme: dark)');
  const [showPanel, setShowPanel] = useState(true);
  const [tab, setTab] = useState<'tree' | 'findings'>('tree');
  const [validation, setValidation] = useState<Validation>({ state: 'waiting' });
  /** The finding that was clicked last, and the nodes it is about. */
  const [jump, setJump] = useState<{ finding: Finding; rows: Row[] }>();
  const surfaces = opened?.track.layouts.find(({ id }) => id === layoutId)?.surfaces ?? NO_SURFACES;
  const surfaceOff = useMemo(() => rowsOfKinds(rows, surfaces, kindsOff), [rows, surfaces, kindsOff]);
  // Physics works where the game draws nothing, and that mode is about physics.
  const shownBy = useMemo(() => ({ ...filter, surfaceOff, physics: mode === 'surface' }), [filter, surfaceOff, mode]);

  useEffect(() => {
    const created = new Viewer(stage.current as HTMLDivElement);
    created.onSelect = (row) => {
      select(row);
      // A match elsewhere in the tree would stay out of sight.
      setQuery('');
      if (row) setOpen((before) => withAncestors(before, row));
    };
    created.onLost = () => { setProblems(['The browser ran out of graphics memory or reset it. Open the track again.']); };
    viewer.current = created;
  }, []);
  useEffect(() => { viewer.current?.show(rows, surfaces); }, [rows]);
  useEffect(() => { viewer.current?.setFilter(shownBy); }, [rows, shownBy]);
  useEffect(() => {
    applyTheme(theme);
    viewer.current?.updateTheme();
  }, [theme, isSystemDark]);
  useEffect(() => { viewer.current?.setMode(mode); }, [mode]);
  useEffect(() => { viewer.current?.setCamera(camera); }, [camera]);
  useEffect(() => { viewer.current?.setLod(lod); }, [lod]);
  useEffect(() => { viewer.current?.select(selected, jump?.rows.slice(1)); }, [rows, selected, jump]);
  // After `show`, which looks at the whole layout.
  useEffect(() => { if (jump) viewer.current?.focus(...jump.rows); }, [jump]);

  async function openTrack(input: TrackInput | undefined) {
    if (!input) {
      setProblems(['No .kn5 file in what you opened. Drop a track folder, or one or more .kn5 files.']);
      return;
    }
    session.current?.close();
    viewer.current?.clear();
    setOpened(undefined);
    setRows([]);
    select(undefined);
    setProblems([]);
    setTextureProblems([]);
    setValidation({ state: 'waiting' });
    setProgress('opening');
    const current = session.current = new TrackSession(input, (read) => { if (awaited.current === read.path) setProgress(read); });
    current.onValidating = (path) => { if (session.current === current) setValidation({ state: 'running', path }); };
    try {
      const track = await current.track;
      const scenes = new Map<string, Kn5Scene>();
      const next = { session: current, track, isFolder: input.isFolder, scenes };
      if (viewer.current) {
        viewer.current.loadTexture = textureSource(current.files, scenes, viewer.current.hasS3tc, (problem) => {
          if (session.current === current) setTextureProblems((before) => [...before, problem]);
        });
      }
      setOpened(next);
      await showLayout(next, track.layouts[0]?.id ?? '');
    } catch (error) {
      if (session.current !== current) return;
      setProgress(undefined);
      setProblems([messageOf(error)]);
      setValidation({ state: 'failed', message: messageOf(error) });
      return;
    }
    const result = await current.validate().then(
      (report): Validation => ({ state: 'done', report }), (error: unknown): Validation => ({ state: 'failed', message: messageOf(error) }));
    if (session.current === current) setValidation(result);
  }

  const wantedLayout = useRef('');
  /** The file the layout on its way in is waiting for. Others are read for validation, out of sight. */
  const awaited = useRef<string>(undefined);
  /** Returns the nodes, unless another layout or track was asked for meanwhile. */
  async function showLayout({ session: current, track, scenes }: Opened, id: string): Promise<Row[] | undefined> {
    const layout = track.layouts.find((candidate) => candidate.id === id);
    if (!layout) return;
    const isCurrent = () => session.current === current && wantedLayout.current === id;
    wantedLayout.current = id;
    setLayoutId(id);
    const found = [
      ...layout.models.flatMap(({ file, path }) => path === undefined ? [`Missing: ${file || 'a model without FILE='} (named in the models ini)`] : []),
      ...layout.missing.map((path) => `Missing: ${path}`),
      ...layout.uiError === undefined ? [] : [`ui_track.json: ${layout.uiError}`],
      ...layout.models.length === 0 ? ['This layout names no kn5 file, so there is nothing to show. Open the .kn5 files directly to see them.'] : [],
    ];
    for (const path of new Set(layout.models.flatMap((model) => model.path ?? []))) {
      awaited.current = path;
      if (!scenes.has(path)) setProgress({ path, read: 0, total: current.files.get(path)?.size ?? 0 });
      try {
        const scene = await current.load(path);
        scenes.set(path, scene);
      } catch (error) {
        found.unshift(`${path}: ${messageOf(error)}`);
      }
      if (!isCurrent()) return;
    }
    awaited.current = undefined;
    const next = buildRows(layout.models, scenes);
    setProblems(found);
    select(undefined);
    setFilter((before) => ({ ...before, hidden: new Set() }));
    // With many files the list of files is the useful start.
    setOpen(new Set(next.filter((row) => row.depth === 0 && layout.models.length === 1)));
    setRows(next);
    setProgress(undefined);
    return next;
  }

  /** Every selection goes through here, so what the last finding revealed is hidden again. */
  function select(row: Row | undefined): void {
    setSelected(row);
    setJump(undefined);
    setFilter((before) => before.revealed.size > 0 ? reveal(before, []) : before);
  }

  async function jumpTo(finding: Finding): Promise<void> {
    if (!opened) return;
    const id = layoutFor(finding, layoutId);
    const inLayout = id === layoutId && !progress ? rows : await showLayout(opened, id);
    const found = inLayout ? rowsFor(finding, inLayout) : [];
    const [first] = found;
    if (!first) return;
    select(first);
    setQuery('');
    setOpen((before) => withAncestors(before, first));
    setFilter((before) => reveal(before, found));
    setJump({ finding, rows: found });
  }

  const listed = useMemo(() => listRows(rows, open, query), [rows, open, query]);
  const warnings = [...problems, ...textureProblems];

  const choose = (row: Row) => {
    select(row);
    // So it is still in the list when the search is cleared.
    setOpen((before) => withAncestors(before, row));
    viewer.current?.focus(row);
  };
  const toggleHidden = (row: Row) => { setFilter((before) => ({ ...before, hidden: toggled(before.hidden, row), revealed: new Set() })); };
  const switchKinds = (kinds: ReadonlySet<SurfaceKind>) => {
    setKindsOff(kinds);
    setFilter((before) => ({ ...before, revealed: new Set() }));
  };
  const off = describeOff(kindsOff);
  const found = validation.state === 'done' ? validation.report.findings.length : undefined;

  const isEmpty = !opened && !progress;
  const Title = opened ? 'h1' : 'strong';

  return (
    <div
      class={`app ${isEmpty ? 'empty' : showPanel ? '' : 'no-panel'}`}
      onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={(event) => { if (!event.relatedTarget) setDragging(false); }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (event.dataTransfer) void fromDrop(event.dataTransfer).then(openTrack, (error: unknown) => { setProblems([messageOf(error)]); });
      }}
    >
      <header>
        <Title class="title" title={opened?.track.name}>{opened?.track.name ?? 'kn5-inspector'}</Title>
        {opened && opened.track.layouts.length > 1 && (
          <select aria-label="Layout" value={layoutId} onChange={(event) => { void showLayout(opened, event.currentTarget.value); }}>
            {opened.track.layouts.map(({ id }) => <option key={id} value={id}>{layoutName(id)}</option>)}
          </select>
        )}
        <button type="button" class="panel-toggle" aria-pressed={showPanel} onClick={() => { setShowPanel(!showPanel); }}>Panel</button>
      </header>

      <div class="bar">
        <Choice label="Colours" options={MODES} value={mode} onChange={setMode} />
        {isNarrow && <button type="button" popovertarget="view">View</button>}
        <div class="view" id="view" popover={isNarrow ? 'auto' : undefined}>
          <Choice label="Camera" options={CAMERAS} value={camera} onChange={setCamera} />
          <div class="checks" role="group" aria-label="Show">
            {SHOW.map(([key, label, title]) => (
              <label key={key} title={title}>
                <input type="checkbox" checked={filter[key]} onChange={() => { setFilter({ ...filter, [key]: !filter[key] }); }} />{label}
              </label>
            ))}
            <label title="On: meshes appear at the distances stored in the file. Off: everything, in full detail, at any distance">
              <input type="checkbox" checked={lod} onChange={() => { setLod(!lod); }} />LOD as in game
            </label>
          </div>
          <label class="theme">Theme
            <select value={theme} onChange={(event) => { setTheme(parseTheme(event.currentTarget.value)); }}>
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          {!isEmpty && <Pickers onPick={openTrack} folder="Open folder" files="Open files" />}
        </div>
      </div>

      <main>
        <div class="stage" ref={stage} data-state={progress ? 'loading' : rows.length > 0 ? 'ready' : 'empty'} />
        {isEmpty && (
          <div class="welcome">
            <h1>Open an Assetto Corsa track</h1>
            <p>Drop the track folder here to see every layout, or drop one or more .kn5 files.</p>
            <Pickers onPick={openTrack} folder="Open track folder" files="Open .kn5 files" />
            <p class="quiet">The files are read on this computer and not sent anywhere.</p>
          </div>
        )}
        {rows.length > 0 && !progress && (
          <div class="corner">
            {/* In every mode, or nobody would know why something is missing. */}
            <div role="status">
              {off && <div class="off-note"><span>{off}</span><button type="button" onClick={() => { switchKinds(new Set()); }}>Show all</button></div>}
            </div>
            {mode === 'surface' && (
              <Legend rows={rows} surfaces={surfaces} isFolder={opened?.isFolder ?? false} off={kindsOff}
                onToggle={(kind) => { switchKinds(toggled(kindsOff, kind)); }} onOnly={(kind) => { switchKinds(toggleOnly(kindsOff, kind)); }} />
            )}
          </div>
        )}
        {progress && <Loading progress={progress} />}
        {warnings.length > 0 && (
          <details class="problems" open={problems.some((problem) => !problem.startsWith('Missing'))}>
            <summary>{warnings.length === 1 ? '1 problem while loading' : `${warnings.length} problems while loading`}</summary>
            <ul>{warnings.map((problem) => <li key={problem}>{problem}</li>)}</ul>
          </details>
        )}
        {dragging && <div class="drop">Drop to open</div>}
      </main>

      <aside>
        <div class="choice tabs" role="group" aria-label="Panel">
          <button type="button" aria-pressed={tab === 'tree'} onClick={() => { setTab('tree'); }}>Tree</button>
          <button type="button" aria-pressed={tab === 'findings'} onClick={() => { setTab('findings'); }}>
            Findings{found !== undefined ? ` (${found})` : validation.state === 'running' ? ', checking' : ''}
          </button>
        </div>
        {tab === 'tree' && (
          <>
            <input type="search" placeholder="Search by name" aria-label="Search nodes by name" value={query}
              onInput={(event) => { setQuery(event.currentTarget.value); }} />
            <Tree rows={listed} open={open} searching={query.trim() !== ''} filter={shownBy} selected={selected}
              onSelect={choose} onToggle={(row) => { setOpen(toggled(open, row)); }} onToggleHidden={toggleHidden} />
          </>
        )}
        <Findings validation={validation} current={jump?.finding} onJump={(finding) => { void jumpTo(finding); }} hidden={tab !== 'findings'} />
        {selected && <Details row={selected} surfaces={surfaces} />}
      </aside>
    </div>
  );
}

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => { setMatches(media.matches); };
    media.addEventListener('change', update);
    return () => { media.removeEventListener('change', update); };
  }, [query]);
  return matches;
}

function Pickers({ onPick, folder, files }: { onPick: (input: TrackInput | undefined) => void; folder: string; files: string }) {
  const pick = (event: { currentTarget: HTMLInputElement }) => {
    const input = event.currentTarget;
    if (input.files?.length) onPick(fromPicker(input.files));
    // Lets the same folder be picked again after it was rebuilt.
    input.value = '';
  };
  return (
    <div class="pickers">
      <label class="button"><input type="file" {...{ webkitdirectory: true }} onChange={pick} />{folder}</label>
      <label class="button"><input type="file" multiple accept=".kn5" onChange={pick} />{files}</label>
    </div>
  );
}

function Choice<T extends string>({ label, options, value, onChange }: {
  label: string; options: [T, string][]; value: T; onChange: (value: T) => void;
}) {
  return (
    <div class="choice" role="group" aria-label={label}>
      {options.map(([id, text]) => <button type="button" key={id} aria-pressed={id === value} onClick={() => { onChange(id); }}>{text}</button>)}
    </div>
  );
}

function Loading({ progress }: { progress: Progress | 'opening' }) {
  if (progress === 'opening') return <div class="loading" role="status">Reading the track folder</div>;
  const { path, read, total } = progress;
  return (
    <div class="loading" role="status">
      <span>{read < total ? `Reading ${path}` : `Parsing ${path}`}</span>
      <progress value={read} max={total} aria-label={`Reading ${path}`} />
      <span>{megabytes(read)} of {megabytes(total)} MB</span>
    </div>
  );
}

const megabytes = (bytes: number) => Math.ceil(bytes / 1e6).toLocaleString('en');
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

function toggled<T>(set: ReadonlySet<T>, item: T): ReadonlySet<T> {
  const next = new Set(set);
  if (!next.delete(item)) next.add(item);
  return next;
}

function withAncestors(open: ReadonlySet<Row>, row: Row): ReadonlySet<Row> {
  const next = new Set(open);
  for (let at = row.parent; at; at = at.parent) next.add(at);
  return next;
}

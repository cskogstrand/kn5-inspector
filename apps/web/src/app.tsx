import type { Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { Surface, TrackFolder } from '@kn5-inspector/track-folder';
import { layoutName, type Finding } from '@kn5-inspector/validator';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DamagedFile, TrackSession, type Progress } from './client.ts';
import { compare, describeChange, isAsComplete, stampsOf, type Check, type Comparison } from './compare.ts';
import { Details } from './details.tsx';
import { coverage, layoutFor, reveal, rowsFor, tabLabel } from './findings.ts';
import { fromDrop, fromHandles, fromPicker, readError, type TrackInput } from './input.ts';
import { useShortcuts } from './keys.ts';
import { Legend } from './legend.tsx';
import { COMPACT, useMedia } from './media.ts';
import { Findings, type Validation } from './panel.tsx';
import { buildRows, listRows, type Filter, type Row } from './rows.ts';
import { textureSource } from './textures.ts';
import { describeOff, GROUP_KINDS, rowsOfKinds, toggleGroup, toggleOnly, type SurfaceKind } from './surfaces.ts';
import { applyTheme, parseTheme, readTheme } from './theme.ts';
import { Tree } from './tree.tsx';
import { findAgain, isSameTrack, remember, type KeptView } from './view.ts';
import { Viewer, type CameraMode, type Mode } from './viewer.ts';

type Opened = { session: TrackSession; track: TrackFolder; isFolder: boolean; scenes: Map<string, Kn5Scene> };

const MODES: [Mode, string][] = [['textured', 'Textured'], ['wireframe', 'Wireframe'], ['material', 'Materials'], ['surface', 'Surfaces']];
const CAMERAS: [CameraMode, string][] = [['orbit', 'Orbit'], ['fly', 'Fly']];
const GROUPS: [keyof typeof GROUP_KINDS, string, string][] = [
  ['physical', 'Physical', 'Meshes with a surface number, such as 1ROAD'],
  ['visual', 'Visual', 'Meshes without physics'],
];
const SHOW: ['ac' | 'undrawn', string, string][] = [
  ['ac', 'AC objects', 'Spawns, timing gates and other AC_ objects'],
  ['undrawn', 'Invisible in game', 'Meshes that are inactive, not visible or not renderable'],
];
const NO_SURFACES: readonly Surface[] = [];
const ALL: Filter = { ac: true, undrawn: false, physics: false, hidden: new Set(), surfaceOff: new Set(), revealed: new Set() };

export function App() {
  const stage = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer>(undefined);
  const session = useRef<TrackSession>(undefined);
  /** What was opened last, also when it could not be read. */
  const [source, setSource] = useState<TrackInput>();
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
  /** Switched off in the legend or with Physical and Visual, in every mode. */
  const [kindsOff, setKindsOff] = useState<ReadonlySet<SurfaceKind>>(new Set());
  const [mode, setMode] = useState<Mode>('textured');
  const [camera, setCamera] = useState<CameraMode>('orbit');
  const [lod, setLod] = useState(false);
  /** The browser cannot read the files again by itself, so they must be picked once more. */
  const [mustPick, setMustPick] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [theme, setTheme] = useState(() => readTheme());
  const isCompact = useMedia(COMPACT);
  const isSystemDark = useMedia('(prefers-color-scheme: dark)');
  const [showPanel, setShowPanel] = useState(true);
  const [tab, setTab] = useState<'tree' | 'findings'>('tree');
  const [validation, setValidation] = useState<Validation>({ state: 'waiting' });
  /** The finding that was clicked last, and the nodes it is about. */
  const [jump, setJump] = useState<{ finding: Finding; rows: Row[]; stay?: boolean }>();
  const [comparison, setComparison] = useState<Comparison>();
  /** What the next check of the same track is compared with. */
  const lastCheck = useRef<Check>(undefined);
  /** The finding from before a reload, until the new one is known or something else is selected. */
  const resumed = useRef<Finding>(undefined);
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
    created.onLost = () => { setProblems(['The browser ran out of graphics memory or reset it. Press Reload.']); };
    viewer.current = created;
  }, []);
  useEffect(() => {
    viewer.current?.show(rows, surfaces, keepCamera.current);
    if (rows.length > 0) keepCamera.current = false;
  }, [rows]);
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
  useEffect(() => { if (jump && !jump.stay) viewer.current?.focus(...jump.rows); }, [jump]);

  /** The view to put back when the same track is opened again. Text only, so the old track can be freed. */
  const kept = useRef<KeptView>(undefined);
  const keepCamera = useRef(false);

  function keepView(): void {
    // After a reload that failed there is nothing on screen, and what was kept before it still counts.
    if (rows.length === 0 && kept.current) return;
    kept.current = {
      layoutId, hasCamera: rows.length > 0,
      selected: remember(rows, new Set(selected ? [selected] : [])), hidden: remember(rows, filter.hidden),
      open: remember(rows, open), revealed: remember(rows, filter.revealed), finding: jump?.finding ?? resumed.current,
      readable: new Set(opened?.scenes.keys()), failed: new Map(),
    };
  }

  async function openTrack(input: TrackInput | undefined) {
    if (!input) {
      setProblems(['No .kn5 file in what you opened. Drop a track folder, or one or more .kn5 files.']);
      return;
    }
    if (source && isSameTrack(source, input)) keepView();
    else {
      kept.current = undefined;
      lastCheck.current = undefined;
      setKindsOff(new Set());
    }
    const view = kept.current;
    document.querySelector<HTMLElement>(':popover-open')?.hidePopover();
    // A closed session may never answer, and the next jump must not wait for it.
    aim.current = undefined;
    setAimed(undefined);
    setSource(input);
    setMustPick(false);
    session.current?.close();
    viewer.current?.clear();
    setOpened(undefined);
    setRows([]);
    // The old nodes would keep the old track in memory while the new one is read.
    select(undefined);
    setOpen(new Set());
    setFilter((before) => ({ ...before, hidden: new Set() }));
    setProblems([]);
    setTextureProblems([]);
    setValidation({ state: 'waiting' });
    setComparison(undefined);
    setProgress('opening');
    const current = startSession(input, session, awaited, setProgress, setValidation);
    try {
      const track = await current.track;
      const scenes = new Map<string, Kn5Scene>();
      const next = { session: current, track, isFolder: input.isFolder, scenes };
      if (viewer.current) {
        viewer.current.loadTexture = textureSource(current.files, scenes, viewer.current.hasS3tc, problemsOf(current, session, setTextureProblems));
      }
      setOpened(next);
      const isKept = view !== undefined && track.layouts.some(({ id }) => id === view.layoutId);
      await showLayout(next, isKept ? view.layoutId : track.layouts[0]?.id ?? '', view);
      if (session.current !== current) return;
      // It is on screen again. Until then another try can use it.
      kept.current = undefined;
      resumed.current = view?.finding;
      if (view && !isKept) setProblems((before) => [`Layout ${layoutName(view.layoutId)} is no longer in this track.`, ...before]);
    } catch (error) {
      if (session.current !== current) return;
      setProgress(undefined);
      setProblems([messageOf(error)]);
      setValidation({ state: 'failed', message: messageOf(error) });
      return;
    }
    const checked = checkedFiles(await current.track, current.files);
    const result = await current.validate().then(
      (report): Validation => ({ state: 'done', report, checked: { time: new Date(), files: checked } }), (error: unknown): Validation => ({ state: 'failed', message: messageOf(error) }));
    if (session.current !== current) return;
    setValidation(result);
    if (result.state !== 'done') return;
    const check = { ...result, stamps: stampsOf(current.files) };
    const change = lastCheck.current && compare(lastCheck.current, check);
    if (isAsComplete(lastCheck.current, check)) lastCheck.current = check;
    setComparison(change);
    const finding = resumed.current && change?.again.get(resumed.current);
    resumed.current = undefined;
    if (finding) setJump({ finding, rows: rowsFor(finding, shownRows.current), stay: true });
  }

  /** For what waits: the layout can change meanwhile. */
  const shownRows = useRef<Row[]>([]);
  shownRows.current = rows;
  const wantedLayout = useRef('');
  /** The file the layout on its way in is waiting for. Others are read for validation, out of sight. */
  const awaited = useRef<string>(undefined);
  /** Returns the nodes, unless another layout or track was asked for meanwhile. */
  async function showLayout({ session: current, track, scenes }: Opened, id: string, view?: KeptView): Promise<Row[] | undefined> {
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
    if (view) {
      const gone = layout.models.find(({ file, path }) => path === undefined && view.readable.has(file));
      if (gone) stopIfUnfinished(view, gone.file, undefined, 'It is missing.');
    }
    for (const path of new Set(layout.models.flatMap((model) => model.path ?? []))) {
      awaited.current = path;
      if (!scenes.has(path)) setProgress({ path, read: 0, total: current.files.get(path)?.size ?? 0 });
      try {
        const scene = await current.load(path);
        scenes.set(path, scene);
      } catch (error) {
        if (!isCurrent()) return;
        if (view?.readable.has(path)) stopIfUnfinished(view, path, current.files.get(path), messageOf(error));
        found.unshift(error instanceof DamagedFile
          ? `${path} ${error.code === 'bad-magic' ? 'is not a kn5 file, or it is damaged' : 'is damaged or cut short'}. It is not shown and not checked. Export it again.\n${error.message}`
          : `${path}: ${messageOf(error)}`);
      }
      if (!isCurrent()) return;
    }
    awaited.current = undefined;
    const next = buildRows(layout.models, scenes);
    setProblems(found);
    const isSameLayout = view?.layoutId === id;
    const [again] = isSameLayout ? findAgain(next, view.selected) : [];
    select(again);
    setFilter((before) => ({
      ...before, hidden: isSameLayout ? findAgain(next, view.hidden) : new Set(), revealed: isSameLayout ? findAgain(next, view.revealed) : new Set(),
    }));
    // With many files the list of files is the useful start.
    setOpen(isSameLayout && view.hasCamera ? findAgain(next, view.open) : new Set(next.filter((row) => row.depth === 0 && layout.models.length === 1)));
    keepCamera.current = isSameLayout && view.hasCamera;
    setRows(next);
    setProgress(undefined);
    return next;
  }

  async function reload(): Promise<void> {
    if (!source || progress) return;
    if (!source.reread) {
      setMustPick(true);
      return;
    }
    const before = session.current;
    setProgress('opening');
    let input: TrackInput | undefined;
    try {
      // The old scene stays until the files are found.
      input = await source.reread();
      if (!input) throw new Error('There is no .kn5 file any more.');
    } catch (error) {
      if (session.current !== before) return;
      setProgress(undefined);
      setProblems([`${source.name} could not be opened again, so this is still the old version. ${readError(error)}`]);
      return;
    }
    if (session.current === before) await latest.current.openTrack(input);
  }
  /** For what waits for files: the selection and camera may change meanwhile, and the newest must be kept. */
  const latest = useRef({ openTrack });
  latest.current = { openTrack };
  const openLatest = (input: TrackInput | undefined) => latest.current.openTrack(input);

  /** Every selection goes through here, so what the last finding revealed is hidden again. */
  function select(row: Row | undefined): void {
    setSelected(row);
    setJump(undefined);
    resumed.current = undefined;
    setFilter((before) => before.revealed.size > 0 ? reveal(before, []) : before);
  }

  /** The finding asked for last, until it is on screen. */
  const aim = useRef<Finding>(undefined);
  const [aimed, setAimed] = useState<Finding>();
  async function jumpTo(finding: Finding): Promise<void> {
    const isOnItsWay = aim.current !== undefined;
    if (!opened || (progress && !isOnItsWay)) return;
    setTab('findings');
    setAimed(finding);
    aim.current = finding;
    if (isOnItsWay) return;
    let id = layoutId;
    let inLayout: Row[] | undefined = rows;
    // Another finding can be asked for while a layout is on its way in. The last one counts.
    for (let next: Finding | undefined; inLayout && next !== aim.current;) {
      next = aim.current;
      const wanted = layoutFor(next, id);
      if (wanted !== id) inLayout = await showLayout(opened, wanted);
      id = wanted;
    }
    const target = aim.current;
    aim.current = undefined;
    setAimed(undefined);
    const found = inLayout ? rowsFor(target, inLayout) : [];
    const [first] = found;
    if (!first) return;
    select(first);
    setQuery('');
    setOpen((before) => withAncestors(before, first));
    setFilter((before) => reveal(before, found));
    setJump({ finding: target, rows: found });
  }

  const showAll = () => { if (rows.length > 0) viewer.current?.showAll(); };
  useShortcuts({ h: showAll, Escape: () => { select(undefined); } });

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
  const off = describeOff(kindsOff, filter.ac, filter.hidden.size);
  const isEmpty = !source && !progress;
  /** Opened, but there is nothing in the 3D view. The reason goes where people look. */
  const isBlank = !isEmpty && !progress && rows.length === 0;
  const Title = source ? 'h1' : 'strong';

  return (
    <div
      class={`app ${isEmpty ? 'empty' : showPanel ? '' : 'no-panel'}`}
      onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={(event) => { if (!event.relatedTarget) setDragging(false); }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (event.dataTransfer) void fromDrop(event.dataTransfer).then(openLatest, (error: unknown) => { setProblems([readError(error)]); });
      }}
    >
      <header>
        <Title class="title" title={source?.name}>{source?.name ?? 'kn5-inspector'}</Title>
        {opened && opened.track.layouts.length > 1 && (
          <select aria-label="Layout" value={layoutId} onChange={(event) => { void showLayout(opened, event.currentTarget.value); }}>
            {opened.track.layouts.map(({ id }) => <option key={id} value={id}>{layoutName(id)}</option>)}
          </select>
        )}
        {source && <button type="button" aria-disabled={progress !== undefined} title="Read the files again after an export and keep the view" onClick={() => { void reload(); }}>Reload</button>}
        <button type="button" class="panel-toggle" aria-pressed={showPanel} onClick={() => { setShowPanel(!showPanel); }}>Panel</button>
      </header>

      <div class="bar">
        <Choice label="Colours" options={MODES} value={mode} onChange={setMode} />
        {isCompact && <button type="button" popovertarget="view">View</button>}
        <div class="view" id="view" popover={isCompact ? 'auto' : undefined}>
          <Choice label="Camera" options={CAMERAS} value={camera} onChange={setCamera} />
          {!isEmpty && <button type="button" onClick={showAll}>Whole track <kbd>H</kbd></button>}
          <div class="checks" role="group" aria-label="Show">
            {GROUPS.map(([key, label, title]) => {
              const count = GROUP_KINDS[key].filter((kind) => kindsOff.has(kind)).length;
              return (
                <label key={key} title={title}>
                  <input type="checkbox" checked={count === 0} indeterminate={count > 0 && count < GROUP_KINDS[key].length} onChange={() => { switchKinds(toggleGroup(kindsOff, key)); }} />{label}
                </label>
              );
            })}
            {SHOW.map(([key, label, title]) => (
              <label key={key} title={title}>
                <input type="checkbox" checked={filter[key]} onChange={() => { setFilter({ ...filter, [key]: !filter[key] }); }} />{label}
              </label>
            ))}
          </div>
          {!isCompact && !isEmpty && <button type="button" popovertarget="more">More</button>}
          <div class="more" id="more" popover={isCompact || isEmpty ? undefined : 'auto'}>
            <div class="checks">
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
            {!isEmpty && <Pickers onPick={openLatest} onError={setProblems} folder="Open folder" files="Open files" />}
          </div>
        </div>
      </div>

      <main>
        <div class="stage" ref={stage} data-state={progress ? 'loading' : rows.length > 0 ? 'ready' : 'empty'} />
        {isEmpty && (
          <div class="welcome">
            <h1>Open an Assetto Corsa track</h1>
            <p>Drop the track folder here to see every layout, or drop one or more .kn5 files.</p>
            <Pickers onPick={openLatest} onError={setProblems} folder="Open track folder" files="Open .kn5 files" />
            <p class="quiet">The files are read on this computer and not sent anywhere.</p>
          </div>
        )}
        {rows.length > 0 && !progress && (
          <div class="corner">
            {/* In every mode, or nobody would know why something is missing. */}
            <div role="status">
              {off && <div class="off-note"><span>{off}</span><button type="button" onClick={() => { switchKinds(new Set()); setFilter((before) => ({ ...before, ac: true, hidden: new Set() })); }}>Show all</button></div>}
            </div>
            {mode === 'surface' && (
              <Legend rows={rows} surfaces={surfaces} isFolder={opened?.isFolder ?? false} off={kindsOff}
                onToggle={(kind) => { switchKinds(toggled(kindsOff, kind)); }} onOnly={(kind) => { switchKinds(toggleOnly(kindsOff, kind)); }} />
            )}
          </div>
        )}
        {progress && <Loading progress={progress} />}
        {mustPick && !progress && source && (
          <div class="loading again" role="alert">
            <p>This browser does not let the page read {source.isFolder ? 'a folder' : 'files'} chosen this way again. Choose <b>{source.name}</b> once more, or drop it here. The view is kept.</p>
            <div class="pickers">
              <Pickers onPick={openLatest} onError={setProblems} {...(source.isFolder ? { folder: 'Choose folder' } : { files: 'Choose files' })} />
              <button type="button" onClick={() => { setMustPick(false); }}>Cancel</button>
            </div>
          </div>
        )}
        {warnings.length > 0 && (
          <details class={`problems ${isBlank ? 'central' : ''}`} open={isBlank || problems.some((problem) => !problem.startsWith('Missing'))}>
            <summary>{isBlank ? 'Nothing to show' : warnings.length === 1 ? '1 problem while loading' : `${warnings.length} problems while loading`}</summary>
            <ul>{warnings.map((problem) => {
              const [text, ...detail] = problem.split('\n');
              return <li key={problem}>{text}{detail.length > 0 && <small>{detail.join(' ')}</small>}</li>;
            })}</ul>
          </details>
        )}
        {dragging && <div class="drop">Drop to open</div>}
      </main>

      <aside>
        <div class="choice tabs" role="group" aria-label="Panel">
          <button type="button" aria-pressed={tab === 'tree'} onClick={() => { setTab('tree'); }}>Tree</button>
          <button type="button" aria-pressed={tab === 'findings'} onClick={() => { setTab('findings'); }}>
            {validation.state === 'done' ? tabLabel(validation.report.findings.length, coverage(validation.report, validation.checked.files.length))
              : validation.state === 'failed' ? 'Findings: not checked' : validation.state === 'running' ? 'Findings, checking' : 'Findings'}
          </button>
        </div>
        <p class="since" role="status">{comparison && describeChange(comparison)}</p>
        {tab === 'tree' && (
          <>
            <input type="search" placeholder="Search by name" aria-label="Search nodes by name" value={query}
              onInput={(event) => { setQuery(event.currentTarget.value); }} />
            <Tree rows={listed} open={open} searching={query.trim() !== ''} filter={shownBy} selected={selected}
              onSelect={choose} onToggle={(row) => { setOpen(toggled(open, row)); }} onToggleHidden={toggleHidden} />
          </>
        )}
        <Findings key={source?.name} validation={validation} comparison={comparison} current={aimed ?? jump?.finding} isKept={jump?.stay ?? false} isOnItsWay={aimed !== undefined} onJump={(finding) => { void jumpTo(finding); }} hidden={tab !== 'findings'} />
        {selected && <Details key={String(isCompact)} row={selected} surfaces={surfaces} canFold={isCompact} onClose={() => { select(undefined); }} />}
      </aside>
    </div>
  );
}

type Ref<T> = { current: T | undefined };

/**
 * These two make what is called for as long as a track is open. A function made in App keeps everything App showed at that moment,
 * which is the track before this one, and through it the one before that: 290 MB for each reload of a large track.
 */
function startSession(
  input: TrackInput, session: Ref<TrackSession>, awaited: Ref<string>, setProgress: (progress: Progress) => void, setValidation: (validation: Validation) => void,
): TrackSession {
  const current = new TrackSession(input, (read) => { if (awaited.current === read.path) setProgress(read); });
  current.onValidating = (path) => { if (session.current === current) setValidation({ state: 'running', path }); };
  session.current = current;
  return current;
}
function problemsOf(current: TrackSession, session: Ref<TrackSession>, setProblems: (update: (before: string[]) => string[]) => void) {
  return (problem: string) => { if (session.current === current) setProblems((before) => before.includes(problem) ? before : [...before, problem]); };
}

type Handles = (FileSystemDirectoryHandle | FileSystemFileHandle)[];
/** Only in Chromium. What they return can be read again after an export, which the files of an `<input>` cannot. */
const pickers = window as unknown as {
  showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
  showOpenFilePicker?: (options: object) => Promise<FileSystemFileHandle[]>;
};
const pickFolder = pickers.showDirectoryPicker && (async (): Promise<Handles> => [await (pickers.showDirectoryPicker as () => Promise<FileSystemDirectoryHandle>)()]);
const pickFiles = pickers.showOpenFilePicker && ((): Promise<Handles> => (pickers.showOpenFilePicker as (options: object) => Promise<Handles>)(
  { multiple: true, types: [{ description: 'Assetto Corsa model', accept: { 'application/octet-stream': ['.kn5'] } }] }));

function Pickers({ onPick, onError, folder, files }: {
  onPick: (input: TrackInput | undefined) => void; onError: (problems: string[]) => void; folder?: string; files?: string;
}) {
  const ask = (picker: (() => Promise<Handles>) | undefined) => (event: Event) => {
    if (!picker) return;
    event.preventDefault();
    void picker().then(fromHandles).then(onPick).catch((error: unknown) => {
      // AbortError: the dialog was closed.
      if (!(error instanceof DOMException && error.name === 'AbortError')) onError([readError(error)]);
    });
  };
  const pick = (event: { currentTarget: HTMLInputElement }) => {
    const input = event.currentTarget;
    if (input.files?.length) onPick(fromPicker(input.files));
    // Lets the same folder be picked again after it was rebuilt.
    input.value = '';
  };
  return (
    <div class="pickers">
      {folder && <label class="button"><input type="file" {...{ webkitdirectory: true }} onClick={ask(pickFolder)} onChange={pick} />{folder}</label>}
      {files && <label class="button"><input type="file" multiple accept=".kn5" onClick={ask(pickFiles)} onChange={pick} />{files}</label>}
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

/**
 * A file that could be read before the reload and now cannot is most likely half written. Half a track would look like a broken
 * export, so nothing is shown. The second time the same bytes fail, nobody is writing them, and the rest of the track is shown.
 */
function stopIfUnfinished(view: KeptView, path: string, file: File | undefined, reason: string): void {
  const state = file ? `${file.size} ${file.lastModified}` : 'missing';
  if (view.failed.get(path) === state) return;
  view.failed.set(path, state);
  throw new Error(`${path} could be read before and cannot be read now. The export is probably still writing it. Press Reload when it is done.\n${reason}`);
}

/** The kn5 files the layouts use, in the order of the command line. */
const checkedFiles = ({ layouts }: TrackFolder, files: ReadonlyMap<string, File>) =>
  [...new Set(layouts.flatMap(({ models }) => models.flatMap(({ path }) => path ?? [])))].map((path) => ({ path, size: files.get(path)?.size ?? 0 }));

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

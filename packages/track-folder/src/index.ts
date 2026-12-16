// Where the files live and how layouts are found: docs/rules-research.md, "models.ini".
import { numbered, parseIni, type Ini } from './ini.ts';

/** All the shared code needs from a folder. Node and a browser with dropped files can both provide it. */
export type TrackFiles = {
  /** Name of the track folder itself. */
  name: string;
  /** Every file, relative to the track folder, with `/` between the parts. */
  paths: readonly string[];
  /** Called only with a string from `paths`. */
  read(path: string): Promise<Uint8Array>;
};

export type Vec3 = [number, number, number];
export type Surface = { key: string; isValidTrack: boolean; isPitlane: boolean };

export type Model = {
  /** As written in the ini. */
  file: string;
  /** The matching entry in `TrackFiles.paths`. Absent when the file is missing. */
  path?: string;
  /** Metres, and degrees as heading, pitch, roll. Absent without a models ini. */
  placement?: { position: Vec3; rotation: Vec3 };
};

export type Layout = {
  /** Folder name of the layout, or '' for the main one. */
  id: string;
  models: Model[];
  /** Built-in keys plus the layout's own surfaces.ini. */
  surfaces: Surface[];
  /** Absent when the value is missing or not a whole number. */
  pitboxes?: number;
  /** Why ui_track.json could not be used. Absent when it was read, or is missing. */
  uiError?: string;
  /** Expected files that are not there. */
  missing: string[];
};

export type TrackFolder = {
  name: string;
  layouts: Layout[];
  /** `NODE=` names in any layout's audio_sources.ini. */
  audioNodes: Set<string>;
  /** kn5 files directly in the track folder that no models ini uses. */
  unusedKn5: string[];
  /** Layouts with a models ini but no ui_track.json, so launchers do not list them. */
  unlistedLayouts: string[];
};

/** WALL is in the program, the rest in system/data/surfaces.ini of every install. PIT is not built in. */
export const BUILT_IN_SURFACES: readonly Surface[] = [
  { key: 'WALL', isValidTrack: false, isPitlane: false },
  { key: 'ROAD', isValidTrack: true, isPitlane: false },
  { key: 'GRASS', isValidTrack: false, isPitlane: false },
  { key: 'KERB', isValidTrack: true, isPitlane: false },
  { key: 'SAND', isValidTrack: false, isPitlane: false },
];

export async function readTrackFolder(files: TrackFiles): Promise<TrackFolder> {
  // Windows and a default Mac disk ignore case in file names.
  const byName = new Map(files.paths.map((path) => [path.toLowerCase(), path]));
  const find = (path: string) => byName.get(path.replaceAll('\\', '/').toLowerCase());
  const text = async (path: string) => {
    const found = find(path);
    return found === undefined ? undefined : new TextDecoder().decode(await files.read(found));
  };
  const ini = async (path: string) => parseIni(await text(path) ?? '');
  const names = (pattern: RegExp) => files.paths.flatMap((path) => pattern.exec(path)?.[1] ?? []).sort();

  // Content Manager's rule. Listing by models_*.ini instead would never notice a missing one.
  const ids = names(/^ui\/([^/]+)\/ui_track\.json$/i);
  if (ids.length === 0 || find('ui/ui_track.json')) ids.unshift('');

  const layouts: Layout[] = [];
  const audioNodes = new Set<string>();
  for (const id of ids) {
    layouts.push(await readLayout(id, files.name, find, text));
    for (const keys of (await ini(under(id, 'data/audio_sources.ini'))).values()) {
      const node = keys.get('NODE');
      if (node) audioNodes.add(node);
    }
  }

  const used = new Set(layouts.flatMap((layout) => layout.models.map((model) => model.path)));
  for (const path of files.paths.filter((name) => /^models(_[^/]+)?\.ini$/i.test(name))) {
    const parsed = await ini(path);
    for (const prefix of ['MODEL', 'DYNAMIC_OBJECT']) {
      for (const keys of numbered(parsed, prefix)) used.add(find(keys.get('FILE') ?? ''));
    }
  }
  const listed = new Set(ids.map((id) => id.toLowerCase()));
  return {
    name: files.name,
    layouts,
    audioNodes,
    unusedKn5: files.paths.filter((path) => /^[^/]+\.kn5$/i.test(path) && !used.has(path)).sort(),
    unlistedLayouts: names(/^models_([^/]+)\.ini$/i).filter((id) => !listed.has(id.toLowerCase())),
  };
}

const under = (folder: string, path: string) => folder === '' ? path : `${folder}/${path}`;

async function readLayout(
  id: string,
  folder: string,
  find: (path: string) => string | undefined,
  text: (path: string) => Promise<string | undefined>,
): Promise<Layout> {
  const modelsIni = id === '' ? 'models.ini' : `models_${id}.ini`;
  const ui = under('ui', under(id, 'ui_track.json'));
  const expected = [
    modelsIni, under(id, 'data/surfaces.ini'), under(id, 'map.png'),
    ui, under('ui', under(id, 'preview.png')), under('ui', under(id, 'outline.png')),
  ];
  const missing = expected.filter((path) => find(path) === undefined);

  const withPath = (file: string) => {
    const path = find(file);
    return path === undefined ? { file } : { file, path };
  };
  const modelsText = await text(modelsIni);
  let models: Model[] = modelsText === undefined ? [] : numbered(parseIni(modelsText), 'MODEL').map((keys) => ({
    ...withPath(keys.get('FILE') ?? ''),
    placement: { position: vec3(keys.get('POSITION')), rotation: vec3(keys.get('ROTATION')) },
  }));
  // Only the main layout falls back to <folder>.kn5.
  if (modelsText === undefined && id === '' && find(`${folder}.kn5`)) {
    models = [withPath(`${folder}.kn5`)];
    missing.splice(missing.indexOf(modelsIni), 1);
  }

  return {
    id, models, missing,
    surfaces: readSurfaces(parseIni(await text(under(id, 'data/surfaces.ini')) ?? '')),
    ...readUi(await text(ui)),
  };
}

function readSurfaces(ini: Ini): Surface[] {
  const surfaces = new Map(BUILT_IN_SURFACES.map((surface) => [surface.key, surface]));
  const flag = (value: string | undefined) => (parseInt(value ?? '', 10) || 0) !== 0;
  for (const keys of numbered(ini, 'SURFACE')) {
    const key = keys.get('KEY');
    if (key) surfaces.set(key, { key, isValidTrack: flag(keys.get('IS_VALID_TRACK')), isPitlane: flag(keys.get('IS_PITLANE')) });
  }
  return [...surfaces.values()];
}

function readUi(text: string | undefined): { pitboxes?: number; uiError?: string } {
  if (text === undefined) return {};
  let ui: unknown;
  try {
    ui = JSON.parse(text);
  } catch (error) {
    return { uiError: error instanceof Error ? error.message : String(error) };
  }
  if (typeof ui !== 'object' || ui === null || Array.isArray(ui)) return { uiError: 'not a JSON object' };
  const value = 'pitboxes' in ui ? ui.pitboxes : undefined;
  // Normally a string: "25".
  return (typeof value === 'string' || typeof value === 'number') && /^\s*\d+\s*$/.test(String(value))
    ? { pitboxes: Number(value) } : {};
}

function vec3(value = ''): Vec3 {
  const [x = NaN, y = NaN, z = NaN] = value.split(',').map(parseFloat);
  return [x || 0, y || 0, z || 0];
}

import type { Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { TrackFolder } from '@kn5-inspector/track-folder';
import * as files from './rules/files.ts';
import * as meshes from './rules/meshes.ts';
import * as objects from './rules/objects.ts';
import { flatten, placedRoot } from './scene.ts';
import type { Draft, FileScene, Finding, LayoutScene, Report, Rule, Severity } from './types.ts';

/** Every rule, by ID. Export one from a file in `rules/` to add it. */
export const RULES: readonly Rule[] = [objects, meshes, files].flatMap((group): Rule[] => Object.values(group))
  .sort((a, b) => a.id.localeCompare(b.id));

const SEVERITIES: readonly Severity[] = ['error', 'warning', 'info'];

const fileFindings = (file: FileScene, layouts: string[]) => RULES.flatMap((rule) =>
  rule.scope === 'file' ? rule.check(file).map((draft) => finding(rule, draft, layouts)) : []);

function finding(rule: Rule, { severity, message, explanation, at, file = at?.file, layouts }: Draft, defaultLayouts: string[]): Finding {
  return {
    ruleId: rule.id, severity, message, source: rule.source,
    ...(explanation !== undefined && { explanation }),
    ...(file !== undefined && { file }),
    ...(at && { nodePath: at.path, nodeIndex: at.index }),
    layouts: layouts ?? defaultLayouts,
  };
}

/** One finding per problem: the same one in several layouts is merged. Most severe first. */
function tidy(findings: readonly Finding[]): Finding[] {
  const unique = new Map<string, Finding>();
  for (const item of findings) {
    const key = JSON.stringify([item.ruleId, item.severity, item.file, item.nodeIndex, item.message, item.explanation]);
    const same = unique.get(key);
    unique.set(key, same ? { ...same, layouts: [...new Set([...same.layouts, ...item.layouts])] } : item);
  }
  return [...unique.values()].sort((a, b) =>
    SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.ruleId.localeCompare(b.ruleId));
}

/** Checks a single kn5. Rules about the track folder, or objects that may be in another kn5, are skipped. */
export function validateFile(file: string, scene: Kn5Scene): Report {
  return {
    target: file,
    layouts: [],
    findings: tidy(fileFindings({ file, scene, nodes: flatten(scene.root, file), audioNodes: new Set() }, [])),
    skipped: [{
      ruleIds: RULES.filter((rule) => rule.scope !== 'file').map((rule) => rule.id),
      reason: 'They need the track folder: its settings, and objects that may be in another kn5. Give the folder instead of the file to run them.',
    }],
  };
}

/** Checks every layout of a track. `scenes` must have every `path` in `track.layouts[].models`. */
export function validateTrack(track: TrackFolder, scenes: ReadonlyMap<string, Kn5Scene>): Report {
  const sceneOf = (path: string) => {
    const scene = scenes.get(path);
    if (!scene) throw new Error(`[kn5][validator] ${path} was not parsed`);
    return scene;
  };
  const findings: Finding[] = [];
  const skipped: Report['skipped'] = [];

  const users = new Map<string, string[]>();
  for (const { id, models } of track.layouts) {
    for (const path of new Set(models.flatMap((model) => model.path ?? []))) users.set(path, [...(users.get(path) ?? []), id]);
  }
  for (const [file, layouts] of users) {
    const scene = sceneOf(file);
    findings.push(...fileFindings({ file, scene, nodes: flatten(scene.root, file), audioNodes: track.audioNodes }, layouts));
  }

  for (const layout of track.layouts) {
    const nodes = layout.models.flatMap(({ path, placement }) => {
      if (path === undefined) return [];
      const { root } = sceneOf(path);
      return flatten(root, path, placedRoot(root, placement));
    });
    const merged: LayoutScene = { layout, nodes };
    const rules = RULES.filter((rule) => rule.scope === 'layout');
    if (nodes.length === 0) {
      skipped.push({ ruleIds: rules.map((rule) => rule.id), reason: `Layout ${layoutName(layout.id)} has no kn5 that can be loaded.` });
      continue;
    }
    for (const rule of rules) findings.push(...rule.check(merged).map((draft) => finding(rule, draft, [layout.id])));
  }

  for (const rule of RULES) if (rule.scope === 'folder') findings.push(...rule.check(track).map((draft) => finding(rule, draft, [])));
  return { target: track.name, layouts: track.layouts.map(({ id }) => id), findings: tidy(findings), skipped };
}

export const layoutName = (id: string) => id === '' ? '(main)' : id;

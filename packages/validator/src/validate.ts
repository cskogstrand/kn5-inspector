import type { Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { TrackFolder } from '@kn5-inspector/track-folder';
import * as files from './rules/files.ts';
import * as meshes from './rules/meshes.ts';
import * as objects from './rules/objects.ts';
import { flatten, objectsAt, placedRoot } from './scene.ts';
import { code } from './text.ts';
import type { Draft, FileScene, Finding, FoundObject, LayoutScene, Report, Rule, Severity } from './types.ts';

/** Every rule, by ID. Export one from a file in `rules/` to add it. */
export const RULES: readonly Rule[] = [objects, meshes, files].flatMap((group): Rule[] => Object.values(group))
  .sort((a, b) => a.id.localeCompare(b.id));

const SEVERITIES: readonly Severity[] = ['error', 'warning', 'info'];

const fileFindings = (file: FileScene, layouts: string[]) => RULES.flatMap((rule) =>
  rule.scope === 'file' ? rule.check(file).map((draft) => finding(rule, draft, layouts)) : []);

/** A finding before its objects are looked up. */
type Bare = Omit<Finding, 'object' | 'related'> & { related?: Omit<NonNullable<Finding['related']>, 'object'> };

function finding(rule: Rule, { severity, message, explanation, at, related, file = at?.file, layouts }: Draft, defaultLayouts: string[]): Bare {
  return {
    ruleId: rule.id, severity, message, source: rule.source,
    ...(explanation !== undefined && { explanation }),
    ...(file !== undefined && { file }),
    ...(at && { nodePath: at.path, nodeIndex: at.index }),
    ...(related && { related: { file: related.file, nodePath: related.path, nodeIndex: related.index } }),
    layouts: layouts ?? defaultLayouts,
  };
}

/** One finding per problem: the same one in several layouts is merged. Most severe first. */
function tidy(findings: readonly Bare[], sceneOf: (file: string) => Kn5Scene): Finding[] {
  const unique = new Map<string, Bare>();
  for (const item of findings) {
    const key = JSON.stringify([item.ruleId, item.severity, item.file, item.nodeIndex, item.message, item.explanation]);
    const same = unique.get(key);
    unique.set(key, same ? { ...same, layouts: [...new Set([...same.layouts, ...item.layouts])] } : item);
  }
  const sorted = [...unique.values()].sort((a, b) =>
    SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.ruleId.localeCompare(b.ruleId));
  const wanted = new Map<string, Set<number>>();
  for (const { file, nodeIndex, related } of sorted) {
    for (const [name, index] of [[file, nodeIndex], [related?.file, related?.nodeIndex]] as const) {
      if (name !== undefined && index !== undefined) wanted.set(name, (wanted.get(name) ?? new Set()).add(index));
    }
  }
  const objects = new Map([...wanted].map(([file, indexes]) => [file, objectsAt(sceneOf(file).root, indexes)]));
  const objectOf = (file: string, index: number) => objects.get(file)?.get(index) as FoundObject;
  return sorted.map(({ related, ...rest }) => ({
    ...rest,
    ...(rest.file !== undefined && rest.nodeIndex !== undefined && { object: objectOf(rest.file, rest.nodeIndex) }),
    ...(related && { related: { ...related, object: objectOf(related.file, related.nodeIndex) } }),
  }));
}

/** Checks a single kn5. Rules about the track folder, or objects that may be in another kn5, are skipped. */
export function validateFile(file: string, scene: Kn5Scene): Report {
  return {
    target: file,
    layouts: [],
    findings: tidy(fileFindings({ file, scene, nodes: flatten(scene.root, file), audioNodes: new Set() }, []), () => scene),
    skipped: [{
      ruleIds: RULES.filter((rule) => rule.scope !== 'file').map((rule) => rule.id),
      reason: 'They need the track folder: its settings, and objects that may be in another kn5. Give the folder instead of the file to run them.',
    }],
  };
}

/**
 * Checks every layout of a track. Every `path` in `track.layouts[].models` must be in `scenes`, or in `unreadable` with the reason.
 * Rules that need an unreadable file are listed as skipped.
 */
export function validateTrack(track: TrackFolder, scenes: ReadonlyMap<string, Kn5Scene>, unreadable: ReadonlyMap<string, string> = new Map()): Report {
  const idsOf = (scope: Rule['scope']) => RULES.filter((rule) => rule.scope === scope).map((rule) => rule.id);
  const sceneOf = (path: string) => {
    const scene = scenes.get(path);
    if (!scene) throw new Error(`[kn5][validator] ${path} was not parsed`);
    return scene;
  };
  const findings: Bare[] = [];
  const skipped: Report['skipped'] = [];

  const users = new Map<string, string[]>();
  for (const { id, models } of track.layouts) {
    for (const path of new Set(models.flatMap((model) => model.path ?? []))) users.set(path, [...(users.get(path) ?? []), id]);
  }
  for (const [file, layouts] of users) {
    const problem = unreadable.get(file);
    if (problem !== undefined) {
      skipped.push({ ruleIds: idsOf('file'), reason: `${code(file)} could not be read: ${code(problem)}.` });
      continue;
    }
    const scene = sceneOf(file);
    findings.push(...fileFindings({ file, scene, nodes: flatten(scene.root, file), audioNodes: track.audioNodes }, layouts));
  }

  for (const layout of track.layouts) {
    const broken = layout.models.flatMap(({ path }) => path !== undefined && unreadable.has(path) ? [path] : []);
    if (broken.length > 0) {
      skipped.push({ ruleIds: idsOf('layout'), reason: `Layout ${code(layoutName(layout.id))} needs ${[...new Set(broken)].map(code).join(' and ')}, which could not be read.` });
      continue;
    }
    const nodes = layout.models.flatMap(({ path, placement }) => {
      if (path === undefined) return [];
      const { root } = sceneOf(path);
      return flatten(root, path, placedRoot(root, placement));
    });
    const merged: LayoutScene = { layout, nodes };
    if (nodes.length === 0) {
      skipped.push({ ruleIds: idsOf('layout'), reason: `Layout ${code(layoutName(layout.id))} has no kn5 that can be loaded.` });
      continue;
    }
    for (const rule of RULES) if (rule.scope === 'layout') findings.push(...rule.check(merged).map((draft) => finding(rule, draft, [layout.id])));
  }

  for (const rule of RULES) if (rule.scope === 'folder') findings.push(...rule.check(track).map((draft) => finding(rule, draft, [])));
  return { target: track.name, layouts: track.layouts.map(({ id }) => id), findings: tidy(findings, sceneOf), skipped };
}

export const layoutName = (id: string) => id === '' ? '(main)' : id;

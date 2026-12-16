import type { Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { Layout, TrackFolder } from '@kn5-inspector/track-folder';
import type { SceneNode } from './scene.ts';

export type Severity = 'error' | 'warning' | 'info';

export type Finding = {
  ruleId: string;
  severity: Severity;
  message: string;
  /** What it means in the game, when many findings share the same answer. */
  explanation?: string;
  /** Where the rule comes from. */
  source: string;
  /** File the finding is about, relative to the track folder. */
  file?: string;
  /** Names from the root node down. Siblings may share a name; `nodeIndex` is exact. */
  nodePath?: string;
  /** Position of the node in `file`, counting from the root (0) in file order, parents before children. */
  nodeIndex?: number;
  /** Another node the message is about, such as the roof over a spawn. */
  related?: { file: string; nodePath: string; nodeIndex: number };
  /** Layouts it applies to; '' is the main one. Empty when it is not about a layout. */
  layouts: string[];
};

export type Report = {
  /** Track folder or kn5 name. */
  target: string;
  /** Every layout that was checked. Empty for a single kn5. */
  layouts: string[];
  findings: Finding[];
  /** Rules that did not run, and why. */
  skipped: { ruleIds: string[]; reason: string }[];
};

/** What a rule returns; the runner adds the rest of the finding. */
export type Draft = { severity: Severity; message: string; explanation?: string; at?: SceneNode; related?: SceneNode; file?: string; layouts?: string[] };

export type FileScene = { file: string; scene: Kn5Scene; nodes: SceneNode[]; audioNodes: ReadonlySet<string> };
/** All kn5 files of a layout, in load order, as one scene. */
export type LayoutScene = { layout: Layout; nodes: SceneNode[] };

/** `title` names the problem, since it is the heading of the findings. */
export type Rule = { id: string; title: string; source: string } & (
  | { scope: 'file'; check(file: FileScene): Draft[] }
  | { scope: 'layout'; check(scene: LayoutScene): Draft[] }
  | { scope: 'folder'; check(track: TrackFolder): Draft[] }
);

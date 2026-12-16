// Names with evidence: docs/rules-research.md, "Known object names for R07".
import type { SceneNode } from './scene.ts';

const NUMBER = '(0|[1-9]\\d*)';
const SPAWN = new RegExp(`^AC_(?:START|PIT|HOTLAP_START|TIME_ATTACK)_${NUMBER}$`);
const GATE = new RegExp(`^AC_(?:TIME_${NUMBER}|AB_START|AB_FINISH|OPEN_START|OPEN_FINISH)_[LR]$`);
const PREFIXES = /^AC_(POBJECT|AUDIO_|REVERB_|CREW_)/;

export const isSpawn = (name: string) => SPAWN.test(name);
export const isGate = (name: string) => GATE.test(name);
export const isKnown = (name: string) => isSpawn(name) || isGate(name) || PREFIXES.test(name);

export const withoutLeadingZeros = (name: string) => name.replace(/_0+(?=\d)/g, '_');

/** The known name this one was probably meant to be, or undefined. */
export function intendedName(name: string): string | undefined {
  // Blender adds .001 to a duplicate.
  const guess = withoutLeadingZeros(name.trim().toUpperCase().replace(/\.\d+$/, ''))
    .replace(/^AC_TIME_([LR])_(\d+)$/, 'AC_TIME_$2_$1');
  return guess !== name && isKnown(guess) ? guess : undefined;
}

/** First node with each name, in load order: that is the one the game uses. */
export function firstByName(nodes: readonly SceneNode[]): Map<string, SceneNode> {
  const first = new Map<string, SceneNode>();
  for (const node of nodes) if (!first.has(node.node.name)) first.set(node.node.name, node);
  return first;
}

/** n for every `<prefix>n<suffix>` in use, sorted. */
export function numbersOf(names: Iterable<string>, pattern: RegExp): number[] {
  return [...new Set([...names].flatMap((name) => pattern.exec(name)?.[1] ?? []).map(Number))].sort((a, b) => a - b);
}

/** How many the game finds when it counts from 0 to the first missing number. */
export function countFromZero(numbers: readonly number[]): number {
  const gap = numbers.findIndex((n, i) => n !== i);
  return gap === -1 ? numbers.length : gap;
}

export const numbered = (prefix: string, suffix = '') => new RegExp(`^${prefix}_${NUMBER}${suffix}$`);
export const isAtoB = (names: ReadonlyMap<string, unknown>) => [...names.keys()].some((name) => /^AC_AB_(START|FINISH)_[LR]$/.test(name));

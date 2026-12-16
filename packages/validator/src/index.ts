export type { Advice, Finding, FoundObject, Report, Rule, Severity } from './types.ts';
export { RULES, layoutName, validateFile, validateTrack } from './validate.ts';
export { formatAgent, toBlender, type Checked } from './agent.ts';
export { headingOf, isShared, problemsOf } from './problems.ts';
export { code } from './text.ts';
export { countBySeverity, formatJson, formatMarkdown } from './format.ts';
export { isPhysical, matchSurfaces } from './surface.ts';
export { flatten, placedRoot, type SceneNode } from './scene.ts';
export { isGate, isSpawn } from './names.ts';

import type { Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { TrackFolder } from '@kn5-inspector/track-folder';
import { code, RULES, validateFile, validateTrack, type Report } from '@kn5-inspector/validator';

const ORDER = { error: 0, warning: 1, info: 2 };

/**
 * The report the command line gives for the same folder or file. It has no answer for several loose files: each is checked on its
 * own here, since nothing says that they belong together.
 */
export function validateOpened(isFolder: boolean, track: TrackFolder, scenes: ReadonlyMap<string, Kn5Scene>, unreadable: ReadonlyMap<string, string>): Report {
  if (isFolder) return validateTrack(track, scenes, unreadable);
  const reports = track.layouts.flatMap(({ models }) => models).map(({ file }): Report => {
    const scene = scenes.get(file);
    if (scene) return validateFile(file, scene);
    const reason = `${code(file)} could not be read: ${code(unreadable.get(file) ?? 'unknown reason')}.`;
    return { target: file, layouts: [], findings: [], skipped: [{ ruleIds: RULES.map((rule) => rule.id), reason }] };
  });
  const [only] = reports;
  if (only && reports.length === 1) return only;
  return {
    target: track.name,
    layouts: [],
    findings: reports.flatMap(({ findings }) => findings)
      .sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || a.ruleId.localeCompare(b.ruleId)),
    // Every file skips the same rules for the same reason.
    skipped: [...new Map(reports.flatMap(({ skipped }) => skipped).map((item) => [item.reason, item])).values()],
  };
}

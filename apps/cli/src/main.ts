#!/usr/bin/env node
import { closeSync, fstatSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { parseKn5, type Kn5Node, type Kn5Scene } from '@kn5-inspector/kn5-parser';
import { readTrackFolder, type TrackFiles } from '@kn5-inspector/track-folder';
import { countBySeverity, formatAgent, formatJson, formatMarkdown, validateFile, validateTrack, type Checked, type Report } from '@kn5-inspector/validator';

const USAGE = `Usage: kn5-inspect <file.kn5 | track folder> [--json | --agent]
       kn5-inspect dump <file.kn5>

--agent prints a report to paste into an AI agent that works on the track.

Exit code: 0 no errors, 1 at least one Error finding, 2 wrong usage or a file that could not be read.`;

/** readFileSync stops at 2 GiB, and a single read does too. */
function readLarge(path: string): Uint8Array {
  const file = openSync(path, 'r');
  try {
    const bytes = new Uint8Array(fstatSync(file).size);
    let offset = 0;
    while (offset < bytes.length) {
      const read = readSync(file, bytes, offset, Math.min(bytes.length - offset, 2 ** 30), offset);
      if (read === 0) break;
      offset += read;
    }
    return bytes.subarray(0, offset);
  } finally {
    closeSync(file);
  }
}

function summarize(node: Kn5Node): unknown {
  const children = node.children.map(summarize);
  if (node.kind === 'base') return { ...node, transform: [...node.transform], children };
  const { positions, indices, ...rest } = node;
  const summary = {
    ...rest,
    vertexCount: positions.length / 3,
    triangleCount: indices.length / 3,
    normals: undefined, uvs: undefined, tangents: undefined, weights: undefined, boneIndices: undefined,
    children,
  };
  if (rest.kind === 'mesh') return summary;
  return { ...summary, bones: rest.bones.map((bone) => ({ ...bone, transform: [...bone.transform] })) };
}

const parse = (path: string) => {
  try {
    return parseKn5(readLarge(path), { skipTextureData: true });
  } catch (error) {
    throw new Error(`${path}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
};

function dump(path: string): void {
  const scene = parse(path);
  console.log(JSON.stringify({ ...scene, root: summarize(scene.root) }, null, 2));
}

async function inspect(path: string): Promise<{ report: Report; files: Checked['files'] }> {
  const stats = statSync(path);
  if (!stats.isDirectory()) return { report: validateFile(basename(path), parse(path)), files: [{ path: basename(path), size: stats.size }] };
  const files: TrackFiles = {
    name: basename(resolve(path)),
    paths: readdirSync(path, { recursive: true, encoding: 'utf8' }).map((name) => name.replaceAll('\\', '/')),
    read: (name) => Promise.resolve(readLarge(join(path, name))),
  };
  const track = await readTrackFolder(files);
  // Layouts share kn5 files, so each one is parsed once.
  const scenes = new Map<string, Kn5Scene>();
  for (const { models } of track.layouts) {
    for (const { path: name } of models) if (name !== undefined && !scenes.has(name)) scenes.set(name, parse(join(path, name)));
  }
  return { report: validateTrack(track, scenes), files: [...scenes.keys()].map((name) => ({ path: name, size: statSync(join(path, name)).size })) };
}

function readArguments() {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean', default: false }, agent: { type: 'boolean', default: false } } });
    if (values.json && values.agent) return undefined;
    const isDump = positionals[0] === 'dump' && positionals.length === 2 && !values.json && !values.agent;
    const path = positionals[isDump ? 1 : 0];
    return path === undefined || (!isDump && (positionals.length !== 1 || path === 'dump')) ? undefined : { isDump, path, ...values };
  } catch {
    return undefined;
  }
}

const args = readArguments();
if (!args) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    if (args.isDump) {
      dump(args.path);
    } else {
      const { report, files } = await inspect(args.path);
      process.stdout.write(args.agent ? formatAgent(report, { time: new Date(), files }) : args.json ? `${formatJson(report)}\n` : formatMarkdown(report));
      if (countBySeverity(report.findings).error > 0) process.exitCode = 1;
    }
  } catch (error) {
    console.error(`[kn5][cli] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}

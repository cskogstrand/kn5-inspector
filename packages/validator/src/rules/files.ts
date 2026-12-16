import { OWN, GUIDE, RA_ATLAS } from '../sources.ts';
import { code } from '../text.ts';
import type { Draft, Rule } from '../types.ts';

const list = (names: readonly string[]) => names.map(code).join(', ');

// What the game does with a missing texture was not found, hence a warning: docs/rules-research.md, R17.
export const R17: Rule = {
  id: 'R17', title: 'Texture is missing from the file', source: OWN, scope: 'file',
  advice: {
    consequence: 'What the game does is not known. The surface is likely to be black, white or without detail.',
    fix: 'Open the material and check its Image Texture nodes. Point them to an image that exists, and make sure that the export includes it under exactly the name in the finding.',
    ask: 'Where is the original image, if it is not in the project?',
    done: 'The texture is in the kn5 under the same name that the material uses.',
  },
  check({ file, scene }) {
    const textures = new Set(scene.textures.map(({ name }) => name));
    const missing = new Map<string, Set<string>>();
    for (const material of scene.materials) {
      for (const { texture } of material.samplers) {
        if (texture === '' || textures.has(texture)) continue;
        missing.set(texture, (missing.get(texture) ?? new Set()).add(material.name));
      }
    }
    return [...missing].map(([texture, materials]): Draft => ({
      severity: 'warning', file, message: `Texture ${code(texture)} is not in this kn5. Used by material ${list([...materials])}.`,
    }));
  },
};

// Own housekeeping rule: docs/rules-research.md, R18.
export const R18: Rule = {
  id: 'R18', title: 'Unused textures or materials', source: OWN, scope: 'file',
  advice: {
    consequence: 'None for driving. Unused textures make the file larger and can take memory.',
    fix: 'Remove the material from the slots of objects that do not use it, or leave out the texture. In a .blend, File > Clean Up > Purge Unused Data removes what nothing uses.',
    ask: 'Can they be removed? Skins, scripts and extension settings can refer to a texture or material by name.',
    done: 'The names are no longer in the kn5.',
  },
  check({ file, scene, nodes }) {
    const usedTextures = new Set(scene.materials.flatMap(({ samplers }) => samplers.map(({ texture }) => texture)));
    const usedMaterials = new Set(nodes.map(({ node }) => node.kind === 'base' ? -1 : node.materialId));
    const textures = scene.textures.filter(({ name }) => !usedTextures.has(name)).map(({ name }) => name);
    const materials = scene.materials.filter((_, i) => !usedMaterials.has(i)).map(({ name }) => name);
    return [['texture', textures], ['material', materials]].flatMap(([what, names]): Draft[] =>
      names && names.length > 0 ? [{ severity: 'info', file, message: `${names.length} unused ${what as string}(s): ${list(names as string[])}.` }] : []);
  },
};

// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/atlas/track.md
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/loader.rs
export const R20: Rule = {
  id: 'R20', title: 'Model file is missing or unused', source: RA_ATLAS, scope: 'folder',
  advice: {
    consequence: 'A layout without its models ini, or without a model in it, does not load. A file that is missing is reported to be skipped in silence, so part of the track is gone.',
    fix: 'This is about files, not about the Blender scene. Correct the `FILE=` line or the name of the kn5 so they match, or export the missing file. Write `FILE=name.kn5` without spaces around `=`, and number the sections `[MODEL_0]`, `[MODEL_1]` and so on. Leave an unused kn5 where it is.',
    ask: 'Was the missing file renamed, removed on purpose or never exported? For an unused kn5: is it a leftover?',
    done: 'Every `FILE=` in the models ini of each layout names a kn5 that is in the track folder.',
  },
  check({ name, layouts, unusedKn5 }) {
    const perLayout = layouts.flatMap((layout): Draft[] => {
      const at = { severity: 'error' as const, layouts: [layout.id] };
      const ini = layout.id === '' ? 'models.ini' : `models_${layout.id}.ini`;
      if (layout.missing.includes(ini)) {
        return [{
          ...at,
          message: layout.id === '' ? `There is neither \`models.ini\` nor ${code(`${name}.kn5`)}, so the game has nothing to load.`
            : `${code(ini)} is missing. The game needs it for this layout and does not fall back to \`models.ini\`.`,
        }];
      }
      if (layout.models.length === 0) {
        return [{ ...at, message: `${code(ini)} has no \`[MODEL_0]\` section, so no model is loaded.` }];
      }
      return layout.models.flatMap(({ file, path }, i): Draft[] => path !== undefined ? [] : [file === ''
        ? { ...at, message: `\`[MODEL_${i}]\` in ${code(ini)} has no \`FILE=\`. Write it without a space before \`=\`.` }
        : { ...at, file, message: `${code(file)} is listed in the models ini but is not in the track folder. The game is reported to go on without it and say nothing.` }]);
    });
    return [...perLayout, ...unusedKn5.map((file): Draft => ({ severity: 'info', file, message: `No models ini uses ${code(file)}.` }))];
  },
};

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
// Stock tracks break the guide's 15 characters for layouts and have hyphens: docs/rules-research.md, R21.
export const R21: Rule = {
  id: 'R21', title: 'Folder name may cause problems', source: GUIDE, scope: 'folder',
  advice: {
    consequence: 'Probably none. A guide recommends short names with lower case letters, because some apps and servers expect them.',
    fix: 'Leave the name if the track has been released: changing it makes it another track for servers, saved times and settings. Otherwise rename the folder, and the files and settings that contain its name.',
    ask: 'Has the track been released under this name?',
    done: 'The person has decided to keep the name, or the folder and everything that refers to it have the new one.',
  },
  check({ name, layouts }) {
    const check = (what: string, value: string, ids: string[]): Draft[] => {
      const problems = [
        ...(value.length > 32 ? [`is ${value.length} characters long (recommended: 32 at most)`] : []),
        ...(/[^a-z0-9_-]/.test(value) ? ['has other characters than `a-z`, `0-9`, `_` and `-`'] : []),
      ];
      return problems.length === 0 ? [] : [{ severity: 'info', layouts: ids, message: `The ${what} name ${code(value)} ${problems.join(' and ')}.` }];
    };
    return [...check('track folder', name, []), ...layouts.flatMap(({ id }) => id === '' ? [] : check('layout', id, [id]))];
  },
};

// https://github.com/gro-ove/actools/blob/e5e5c94b8dee/AcManager.Tools/Objects/TrackObjectBase.cs
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/atlas/track.md
export const R22: Rule = {
  id: 'R22', title: 'Track information or images are missing', source: RA_ATLAS, scope: 'folder',
  advice: {
    consequence: 'Launchers do not list the layout, or show it without a picture or facts. The game is reported to run without the images.',
    fix: 'This is about files, not about the Blender scene. Add the file at the path in the finding. For `ui_track.json`, copy the one of another layout and change its values; it must be valid JSON. Do not make up a length, pit count or other facts.',
    ask: 'What are the name, length and number of pits, if the project does not say? For a models ini without a `ui` folder: is it a layout or a leftover?',
    done: 'The file exists at that path, and a JSON file can be read by a JSON parser.',
  },
  check({ layouts, unlistedLayouts }) {
    return [
      ...layouts.flatMap(({ id, missing, uiError }): Draft[] => {
        const at = { layouts: [id] };
        const ui = missing.find((path) => path.endsWith('ui_track.json'));
        const rest = missing.filter((path) => path !== ui && !/^models[^/]*\.ini$/.test(path));
        return [
          ...(ui ? [{ ...at, severity: 'warning' as const, message: `${code(ui)} is missing. Launchers use it to list the track.` }] : []),
          ...(uiError === undefined ? [] : [{ ...at, severity: 'warning' as const, message: `\`ui_track.json\` could not be read, so \`pitboxes\` was not checked: ${code(uiError)}.` }]),
          ...(rest.length > 0 ? [{ ...at, severity: 'info' as const, message: `Missing: ${list(rest)}. The game is reported to run without them.` }] : []),
        ];
      }),
      ...unlistedLayouts.map((id): Draft => ({
        severity: 'warning', message: `${code(`models_${id}.ini`)} exists but ${code(`ui/${id}/ui_track.json`)} does not, so launchers do not list this layout. It was not checked.`,
      })),
    ];
  },
};

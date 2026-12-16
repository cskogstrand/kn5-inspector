import { OWN, GUIDE, RA_ATLAS } from '../sources.ts';
import type { Draft, Rule } from '../types.ts';

const list = (names: readonly string[]) => names.map((name) => `\`${name}\``).join(', ');

// What the game does with a missing texture was not found, hence a warning: docs/rules-research.md, R17.
export const R17: Rule = {
  id: 'R17', title: 'Texture is missing from the file', source: OWN, scope: 'file',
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
      severity: 'warning', file, message: `Texture \`${texture}\` is not in this kn5. Used by material ${list([...materials])}.`,
    }));
  },
};

// Own housekeeping rule: docs/rules-research.md, R18.
export const R18: Rule = {
  id: 'R18', title: 'Unused textures or materials', source: OWN, scope: 'file',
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
  check({ name, layouts, unusedKn5 }) {
    const perLayout = layouts.flatMap((layout): Draft[] => {
      const at = { severity: 'error' as const, layouts: [layout.id] };
      const ini = layout.id === '' ? 'models.ini' : `models_${layout.id}.ini`;
      if (layout.missing.includes(ini)) {
        return [{
          ...at,
          message: layout.id === '' ? `There is neither \`models.ini\` nor \`${name}.kn5\`, so the game has nothing to load.`
            : `\`${ini}\` is missing. The game needs it for this layout and does not fall back to \`models.ini\`.`,
        }];
      }
      if (layout.models.length === 0) {
        return [{ ...at, message: `\`${ini}\` has no \`[MODEL_0]\` section, so no model is loaded.` }];
      }
      return layout.models.flatMap(({ file, path }, i): Draft[] => path !== undefined ? [] : [file === ''
        ? { ...at, message: `\`[MODEL_${i}]\` in \`${ini}\` has no \`FILE=\`. Write it without a space before \`=\`.` }
        : { ...at, file, message: `\`${file}\` is listed in the models ini but is not in the track folder. The game is reported to go on without it and say nothing.` }]);
    });
    return [...perLayout, ...unusedKn5.map((file): Draft => ({ severity: 'info', file, message: `No models ini uses \`${file}\`.` }))];
  },
};

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
// Stock tracks break the guide's 15 characters for layouts and have hyphens: docs/rules-research.md, R21.
export const R21: Rule = {
  id: 'R21', title: 'Folder name may cause problems', source: GUIDE, scope: 'folder',
  check({ name, layouts }) {
    const check = (what: string, value: string, ids: string[]): Draft[] => {
      const problems = [
        ...(value.length > 32 ? [`is ${value.length} characters long (recommended: 32 at most)`] : []),
        ...(/[^a-z0-9_-]/.test(value) ? ['has other characters than `a-z`, `0-9`, `_` and `-`'] : []),
      ];
      return problems.length === 0 ? [] : [{ severity: 'info', layouts: ids, message: `The ${what} name \`${value}\` ${problems.join(' and ')}.` }];
    };
    return [...check('track folder', name, []), ...layouts.flatMap(({ id }) => id === '' ? [] : check('layout', id, [id]))];
  },
};

// https://github.com/gro-ove/actools/blob/e5e5c94b8dee/AcManager.Tools/Objects/TrackObjectBase.cs
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/atlas/track.md
export const R22: Rule = {
  id: 'R22', title: 'Track information or images are missing', source: RA_ATLAS, scope: 'folder',
  check({ layouts, unlistedLayouts }) {
    return [
      ...layouts.flatMap(({ id, missing, uiError }): Draft[] => {
        const at = { layouts: [id] };
        const ui = missing.find((path) => path.endsWith('ui_track.json'));
        const rest = missing.filter((path) => path !== ui && !/^models[^/]*\.ini$/.test(path));
        return [
          ...(ui ? [{ ...at, severity: 'warning' as const, message: `\`${ui}\` is missing. Launchers use it to list the track.` }] : []),
          ...(uiError === undefined ? [] : [{ ...at, severity: 'warning' as const, message: `\`ui_track.json\` could not be read, so \`pitboxes\` was not checked: ${uiError}` }]),
          ...(rest.length > 0 ? [{ ...at, severity: 'info' as const, message: `Missing: ${list(rest)}. The game is reported to run without them.` }] : []),
        ];
      }),
      ...unlistedLayouts.map((id): Draft => ({
        severity: 'warning', message: `\`models_${id}.ini\` exists but \`ui/${id}/ui_track.json\` does not, so launchers do not list this layout. It was not checked.`,
      })),
    ];
  },
};

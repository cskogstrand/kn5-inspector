# kn5-inspektør – spec

Dec 16, 2026 · @Christer

## Mål og avgrensning

Verktøyet lar meg åpne en Assetto Corsa-bane (`.kn5` + banemappen) på en Mac uten AC, se den i 3D og få en liste over feil som ville stoppet eller ødelagt banen i spillet. Alt kjører lokalt i nettleseren; ingen filer lastes opp noe sted.

**Mål**

- Laste en `.kn5` (og helst hele banemappen) ved dra-og-slipp.
- Vise geometri, materialer og teksturer i 3D med fri kamera.
- Vise scenetreet med nodetype, navn og flagg, og markere AC-objekter (`AC_START_*`, `AC_PIT_*`, `AC_TIME_*` …) synlig i 3D.
- Kjøre valideringsregler og vise funn sortert etter alvorlighet, med klikk som hopper til objektet.
- Samme parser og validator skal kunne kjøres som CLI, slik at jeg kan sjekke banen fra terminalen etter hver eksport.

**Ikke-mål (første versjon)**

- Redigere eller skrive `.kn5` (kun lesing).
- Gjengi AC- eller CSP-shadere trofast; enkel PBR/Lambert-tilnærming holder.
- Kjørefysikk, AI-linjer (`fast_lane.ai`) eller kameraer i `cameras.ini`.
- Bil-kn5 med skinnede meshes ut over å lese dem uten å krasje.
- Krypterte `data.acd`-filer.

## kn5-formatet

kn5 er Kunos' lukkede binærformat, men layouten er kjent fra to åpne lesere: `Kn5Basic.cs` i [gro-ove/actools](https://github.com/gro-ove/actools) (Content Managers kodebase, Ms-PL) og `kn5conv.cs` i [jes/kn5-converter](https://github.com/jes/kn5-converter). Layouten under er hentet fra disse og stemmer mellom dem. [Hagn sin oversikt](https://sites.google.com/site/hagn99/assettocorsa/modding/kn5-files) beskriver de samme tre seksjonene på høyt nivå.

**Grunnregler:** little-endian. Streng = `int32 lengde` + bytes (UTF-8 i actools; ASCII i praksis). `vec2/3/4` = 2/3/4 × `float32`. `matrix` = 16 × `float32`, radvis, translasjon i element \[3,0..2\].

**Header**

| Felt | Type | Merknad |
| --- | --- | --- |
| magic | 6 bytes ASCII | Alltid `sc6969` |
| version | int32 | Gjeldende versjon er 5 |
| extra | int32 | Kun når version > 5 |

**Teksturer:** `int32 antall`, deretter per tekstur: `int32 active` (1 = aktiv), `string navn`, `uint32 lengde`, `lengde` bytes rå bildefil (normalt DDS, iblant PNG).

**Materialer:** `int32 antall`, deretter per materiale:

1. `string navn`, `string shader` (f.eks. `ksPerPixel`)
2. `byte blendMode`, `bool alphaTested`
3. `int32 depthMode` – bare når version > 4
4. `int32 antall shader-egenskaper`; hver: `string navn`, `float A`, `vec2 B`, `vec3 C`, `vec4 D` (de fleste bruker bare A, f.eks. `ksDiffuse`)
5. `int32 antall teksturkoblinger`; hver: `string sampler` (f.eks. `txDiffuse`, `txNormal`, `txDetail`), `int32 slot`, `string teksturnavn`

**Noder** (rekursivt, én rotnode): `int32 nodeClass`, `string navn`, `int32 antall barn`, `bool active`, deretter etter klasse:

| nodeClass | Type | Innhold etter felles felt |
| --- | --- | --- |
| 1 | Base (dummy) | `matrix transform` |
| 2 | Mesh | `bool castShadows`, `bool visible`, `bool transparent`, `uint32 vertexCount`, per vertex `vec3 pos, vec3 normal, vec2 uv, vec3 tangent` (44 bytes), `uint32 indexCount`, `uint16` indekser, `uint32 materialId`, `uint32 layer`, `float lodIn`, `float lodOut`, `vec3 boundingSphereCenter`, `float radius`, `bool renderable` |
| 3 | Skinned mesh | Som mesh, men med `uint32 bones` (`string navn` + `matrix`) før vertekser, og per vertex i tillegg `vec4 weights`, `vec4 boneIndices` (76 bytes); slutter etter `lodOut` uten bounding sphere og `renderable` |

Deretter følger barna, hver som en full node. Bare base-noder kan ha barn; en mesh med barn kan krasje spillet. Mesh-noder har ingen egen transform: verdensposisjon = produktet av foreldrenes matriser.

**Viktige konsekvenser**

- Indekser er `uint16`, så en mesh kan ha maks 65 535 vertekser.
- kn5conv vender V-koordinaten (`1 - v`) ved eksport til OBJ/FBX; det må verifiseres hva three.js trenger.
- Teksturdata kan være hundrevis av MB; de må kunne hoppes over og lastes ved behov.

## Funksjonelle krav

**F1 – Lasting**

- Dra-og-slipp av én `.kn5`, flere `.kn5`, eller en hel banemappe (via `webkitdirectory` / `DataTransferItem.webkitGetAsEntry`).
- Ved mappe: les også `data/surfaces.ini`, `ui/ui_track.json`, `models.ini` / `models_<layout>.ini` og layout-undermapper, og vis hvilke filer som mangler.
- Parsing skjer i en Web Worker med fremdriftsindikator; UI-tråden skal ikke fryse på en fil på 500 MB.
- Feil i filen gir en lesbar melding med byte-offset og hvilken node som ble lest, ikke et stille krasj.

**F2 – 3D-visning**

- Geometri vises med teksturer (diffuse først; normal/detail valgfritt) og orbit- og fly-kamera (WASD).
- Visningsmoduser: teksturert, wireframe, «farg etter overflate» (ROAD/GRASS/KERB/SAND/WALL/PIT/custom/ingen fysikk), og «farg etter materiale».
- Skjul/vis per node og per gruppe (fysiske meshes, rene visuelle meshes, AC-objekter).
- AC-objekter tegnes som tydelige markører: spawn-punkter som en pil i sin Z-retning med Y-aksen vist, tidsporter som en linje mellom `_L` og `_R`, med etikett.

**F3 – Scenetre og detaljer**

- Tre med alle noder: type, navn, antall vertekser/trekanter, materiale, flagg (`active`, `visible`, `castShadows`, `transparent`, `renderable`, `layer`, `lodIn/lodOut`).
- Søk/filter på navn. Klikk i treet fokuserer kameraet; klikk i 3D markerer i treet.
- Materialpanel: shader, blend/alpha/depth, alle shader-egenskaper og teksturkoblinger, med forhåndsvisning av teksturen.
- Teksturliste: navn, størrelse, format (lest fra DDS-header), og hvilke materialer som bruker den.

**F4 – Validering**

- Kjør alle regler (neste seksjon) automatisk etter lasting.
- Funnpanel gruppert som Feil / Advarsel / Info, hvert funn med regel-ID, forklaring og lenke til objektet.
- Eksport av funn som JSON og Markdown.

**F5 – CLI**

- `kn5-inspect <sti>` tar en `.kn5` eller banemappe og skriver funn til stdout; `--json` for maskinlesbart.
- Exit-kode 1 ved minst én Feil, slik at den kan brukes i et skript etter eksport fra Blender.
- `kn5-inspect dump <fil>` skriver scenetre og materialer som JSON for feilsøking.

## Valideringsregler

Reglene bygger på community-dokumentasjonen fra [assettocorsamods.net sin baseguide](https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/) og [Hagns side om bane-kn5](https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5). Kunos har ingen offisiell spesifikasjon, så hver regel skal ha en kildekommentar i koden. Reglene skal implementeres som separate, rene funksjoner `(scene, trackFolder?) => Finding[]` i et register, slik at nye regler er lette å legge til.

**Navnemønstre som gjenkjennes**

- Spawn: `AC_START_n`, `AC_PIT_n`, `AC_HOTLAP_START_0`
- Tid: `AC_TIME_n_L` / `AC_TIME_n_R` (n = 0 er start/mål)
- A-til-B: `AC_AB_START_L/R`, `AC_AB_FINISH_L/R`
- Andre kjente prefikser: `AC_POBJECT_` og andre prefikser agenten finner dokumentert med kilde. De føres i en liste over kjente, men ikke validerte, navn, så R07 ikke gir falske feil
- Fysisk mesh: `<ID><KEY><valgfri suffiks>`, der ID er et heltall > 0 og KEY er en innebygd nøkkel (`ROAD`, `GRASS`, `KERB`, `SAND`, `WALL`, `PIT`) eller en `KEY=` fra `data/surfaces.ini`

**Regler**

| ID | Regel | Alvorlighet |
| --- | --- | --- |
| R01 | Banen har enten circuit-sett (`AC_START_0`, `AC_PIT_0`, `AC_HOTLAP_START_0`, `AC_TIME_0_L/R`) eller A-til-B-sett (`AC_AB_START_L/R`, `AC_AB_FINISH_L/R`) | Feil |
| R02 | Circuit-baner bør ha minst `AC_START_0..1`, `AC_PIT_0..1` og `AC_TIME_1_L/R` (minimum i baseguiden) | Advarsel |
| R03 | Nummerering er sammenhengende fra 0 uten hull, og uten ledende null (`AC_PIT_01` er ugyldig) | Feil |
| R04 | Antall `AC_PIT_n` ≥ `pitboxes` i `ui_track.json` | Feil |
| R05 | Antall `AC_START_n` ≥ antall pitbokser (hver bil trenger startposisjon) | Advarsel |
| R06 | Hver `_L` har en matchende `_R` og omvendt | Feil |
| R07 | Navn som starter med `AC_` men ikke matcher et kjent mønster (f.eks. `AC_start_0`, feil store/små bokstaver) – ukjente logiske objekter kan stoppe lastingen | Feil |
| R08 | Spawn-objekter er base-noder (dummy), ikke meshes | Feil |
| R09 | Spawn-objekters Y-akse peker omtrent opp (vinkel mot verdens-Y < 15°) | Feil |
| R10 | Spawn-objekter ligger 0,5–3 m over nærmeste `ROAD`/`PIT`-flate rett under (raycast mot fysiske meshes); ingen flate under = Feil | Advarsel |
| R11 | Spawn-objekters Z-retning peker langs kjøreretningen, sammenlignet med `AC_START_0`/linjen mellom `AC_TIME_0` og `AC_TIME_1` | Info |
| R12 | Det finnes minst én `ROAD`-mesh | Feil |
| R13 | Fysisk mesh-KEY finnes i innebygde nøkler eller `surfaces.ini` | Feil |
| R14 | Navn inneholder to overflatenøkler (f.eks. `1GRASS_road`) | Advarsel |
| R15 | En mesh har barn | Feil |
| R16 | En mesh nærmer seg grensen på 65 535 vertekser (> 60 000) | Advarsel |
| R17 | Et materiale peker på en tekstur som ikke finnes i filen | Feil |
| R18 | Ubrukte teksturer eller materialer | Info |
| R19 | `materialId` utenfor materiallisten | Feil |
| R20 | Hovedfilen heter det samme som banemappen, med små bokstaver | Advarsel |
| R21 | Mappenavn ≤ 32 tegn, layout-mappe ≤ 15 tegn, kun `a–z`, `0–9`, `_` | Advarsel |
| R22 | Mangler `ui/ui_track.json`, `ui/preview.png`, `ui/outline.png` eller `map.png` | Advarsel |
| R23 | Mesh med `visible=false` og ingen fysisk nøkkel (trolig glemt objekt) | Info |
| R24 | Ingen `IS_PITLANE=1`-overflate er brukt, mens `AC_PIT_n` finnes (pitfartsgrense virker ikke) | Info |

Grensen på antall tidsporter er uklar i kildene: noen sier to mellomtider, andre at standard split-app støtter `AC_TIME_0..2` og at flere er mulig. Flere enn tre porter gir derfor bare Info.

## Teknisk arkitektur

Et TypeScript-monorepo der parser og validator er rene biblioteker uten DOM-avhengigheter, slik at web-appen og CLI-en deler nøyaktig samme kode.

**Stack**

- TypeScript (strict), pnpm workspaces, Vite for web-appen
- three.js for 3D (`OrbitControls`, `PointerLockControls`, `DDSLoader` for teksturer)
- Vitest for tester; Node (gjeldende LTS) for CLI
- Ingen backend. Appen bygges til statiske filer og kan kjøres lokalt med `pnpm dev`, eller legges bak eksisterende Traefik.
- UI: enkel vanilla TS eller Preact; ingen tunge UI-rammeverk

**Struktur**

```
kn5-inspector/
  packages/
    kn5-parser/      # BinaryReader over ArrayBuffer/DataView, parseKn5(buf, opts) -> Kn5Scene
    track-folder/    # les surfaces.ini, ui_track.json, models*.ini; INI-parser
    validator/       # regelregister, rules/R01..R24, Finding-typer
    test-fixtures/   # kn5-writer for syntetiske testfiler
  apps/
    web/             # Vite + three.js, worker.ts kjører parser + validator
    cli/             # kn5-inspect
```

**Datamodell (kjerne)**

```ts
type Kn5Scene = {
  version: number;
  textures: { name: string; active: boolean; offset: number; length: number }[];
  materials: Kn5Material[];
  root: Kn5Node;
};
type Kn5Node =
  | { kind: 'base'; name: string; active: boolean; transform: Float32Array; children: Kn5Node[] }
  | { kind: 'mesh' | 'skinned'; name: string; active: boolean; flags: MeshFlags;
      positions: Float32Array; normals: Float32Array; uvs: Float32Array;
      indices: Uint16Array; materialId: number; children: Kn5Node[] };
type Finding = { ruleId: string; severity: 'error' | 'warning' | 'info';
  message: string; nodePath?: string; source: string };
```

**Ytelse og minne**

- Parseren tar `opts.skipTextureData`: teksturer registreres med offset/lengde og leses først når de vises. CLI-en hopper alltid over teksturdata.
- Vertekser leses direkte inn i typed arrays og overføres fra worker med `postMessage(..., transfer)`, uten kopi.
- Mål: en bane på 300 MB med 2 000 meshes parses på under 5 s på en M-serie Mac, og 3D-visningen holder minst 30 fps. Ved behov: slå sammen meshes med samme materiale for visning (kun visning, ikke validering).

**Koordinater**

AC bruker Y opp og Z fremover for spawn-objekter. Om kn5 er venstre- eller høyrehåndet i forhold til three.js må verifiseres i fase 1 (se Åpne spørsmål). Løs det med én konverteringsfunksjon i viewer-laget, aldri i parseren.

## Faser og akseptansekriterier

Hver fase avsluttes med grønne tester og en commit; neste fase starter ikke før kriteriene er oppfylt.

| Fase | Innhold | Ferdig når |
| --- | --- | --- |
| 1 – Parser | `kn5-parser` + `test-fixtures` (writer) + `kn5-inspect dump` | Syntetiske filer (v5 og v6, alle tre nodetyper) rundtripper; min egen bane-kn5 parses uten feil, og summen av vertekser/materialer/teksturer stemmer med det Blender-eksporten viser |
| 2 – Validator + CLI | `track-folder`, `validator` med R01–R24, `kn5-inspect` | Hver regel har minst én test som utløser og én som ikke utløser den; exit-kode 1 ved Feil; kjører på min bane og gir en liste jeg kan forstå |
| 3 – Viewer | Web-app: lasting i worker, 3D med teksturer, scenetre, AC-markører | Min bane vises med teksturer i riktig orientering; spawn-piler peker i kjøreretningen; klikk i tre ↔ 3D fungerer |
| 4 – Valideringspanel | Funn i UI, hopp-til-objekt, overflatefarger, eksport av funn | Alle CLI-funn vises også i UI; «farg etter overflate» viser tydelig meshes uten fysikk |
| 5 – Puss (valgfritt) | Materialpanel med teksturvisning, ytelsestiltak, flere layouts | Ytelsesmålene i arkitekturseksjonen er målt og nådd |

## Testing og testdata

Testene bygger på syntetiske filer laget av kode i repoet, så ingen andres baner trenger å sjekkes inn.

- **Writer i `test-fixtures`:** en liten kn5-writer som speiler parserens layout. Med en builder (`scene().base('AC_START_0', m).mesh('1ROAD_main', geo)…`) lages én fil per regel, i minne under testkjøring.
- **Kryss-sjekk mot uavhengig writer:** generer én testbane med Blender-eksportøren [moppius/blender-assetto-corsa-tools](https://github.com/moppius/blender-assetto-corsa-tools) (kn5 versjon 5) og sjekk den inn som `fixtures/blender-sample.kn5`, så parseren ikke bare tester mot sin egen writer.
- **Min egen bane:** testes lokalt via miljøvariabel `KN5_LOCAL_TRACK=/sti/til/bane`; testen hoppes over hvis den ikke er satt, og filen sjekkes aldri inn.
- **Feilfiler:** avkuttet fil, feil magic, ukjent nodeClass, negativ lengde, `materialId` utenfor liste. Parseren skal gi en typet feil med offset, aldri henge eller allokere ubegrenset minne (sjekk lengder mot gjenværende bytes før lesing).
- **Viewer:** Playwright-røyktest som laster `blender-sample.kn5`, venter på at scenen er ferdig og sjekker at scenetreet og funnpanelet har forventet innhold.

## Åpne spørsmål og risiko

- [ ] **Håndethet og akser:** er kn5 venstrehåndet (DirectX) i forhold til three.js? Avgjøres i fase 1 med en testfil der en kjent asymmetrisk form og `AC_START_0` sammenlignes med Blender-scenen.
- [ ] **V-koordinat:** må UV vendes (`1 - v`) i three.js, eller løses det med `texture.flipY`? Avgjøres samtidig.
- [ ] **DDS-formater:** three.js sin `DDSLoader` dekker DXT1/3/5. Bruker banen BC7 eller andre formater, trengs fallback (vis grå tekstur + Info-funn) eller en egen dekoder.
- [ ] **Versjon 6+:** betydningen av `extra`-feltet er ukjent; leses og vises, men tolkes ikke.
- [ ] **Flere kn5 per bane:** når `models.ini` refererer flere filer, skal validatoren se dem som én scene. Bekreft formatet på `models.ini` før fase 2.
- [ ] **Grenseverdier i R09/R10:** 15° og 0,5–3 m er mine startverdier, ikke dokumenterte grenser. Juster etter testing.

* **Risiko – regelgrunnlaget er community-kunnskap:** reglene kan være feil eller utdaterte. Derfor kildekommentar per regel og Advarsel i stedet for Feil der kildene er usikre.
* **Risiko – lisens:** actools er Ms-PL. Les koden som referanse, men skriv parseren selv i TypeScript og ikke kopier kode direkte.

## Instruks til agenten

Lim dette inn som oppstart for agenten, sammen med resten av dokumentet.

```markdown
You are building kn5-inspector as specified in this document. Work phase by phase.

- Start each phase by writing a short plan (files, tests) and wait for my OK on phase 1 only; later phases may proceed without asking unless a decision is irreversible.
- Code, comments, commit messages and README in English. Prefix logs with [kn5][area].
- Test first: for each rule and parser feature, write the failing test before the code.
- Use gro-ove/actools (AcTools/Kn5File/Kn5Basic.cs) and jes/kn5-converter as references for the binary layout. Do not copy their code; write the TypeScript yourself.
- Every validation rule gets a source comment (URL) and an ID matching the spec table.
- Never commit .kn5 files other than fixtures generated in the repo or fixtures/blender-sample.kn5.
- When something in the spec turns out wrong (format detail, rule), stop, describe the evidence, and propose a spec change instead of silently diverging.
- Resolve the open questions marked for phase 1 before building the viewer, and record the answers in docs/decisions.md.
- End each phase with: tests green, `pnpm lint` clean, a commit, and a short summary of what works and what is left.
```

## Kilder

- [gro-ove/actools – AcTools/Kn5File](https://github.com/gro-ove/actools) (kn5-leser og -skriver, Ms-PL)
- [jes/kn5-converter](https://github.com/jes/kn5-converter) (kn5 til OBJ/FBX)
- [moppius/blender-assetto-corsa-tools](https://github.com/moppius/blender-assetto-corsa-tools) (Blender-eksportør, kn5 v5)
- [Hagn: kn5 files](https://sites.google.com/site/hagn99/assettocorsa/modding/kn5-files) og [track kn5](https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5)
- [assettocorsamods.net: Build your first track – basic guide](https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/)
- [Hagn: tracks (mappestruktur)](https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks)

# The realistic 3D athlete

The moving man and woman in Watts Next's strength and mobility pages. The movements are the app's own
(`src/train/figure/poses.ts`, `body.ts`); this body is drawn over them by `src/train/figure/real/`:

- `../rolls.ts` the foam rolling poses; `roller.js` lays the body on the roller.
- `athlete.js` body, clothes, skin and the skeleton; `holds.js` hands on bars, handles, floor and walls;
  `finer.js` small corrections per exercise; `props.js` equipment; `studio.js` lights, camera and the way in.
- `scripts/build-figure.mjs` (part of `npm run css`) bundles them with three.js into `public/watts-next/athlete/athlete.js`.

Everything in `public/` is served by Cloudflare as static files: free, without a limit on requests, outside the Worker.
`client.js` loads about 1 MB when a page has a moving athlete, and falls back to the simple figure when it can't.

## A new or changed exercise

`npm run css && node scripts/athlete/stills.mjs <id>`, then `npm run css` again. The tests fail while a picture is missing.
Pictures are not checked against the pose, so make them again after changing one.

## Where the files come from

`bake.py man|woman` (with `pk.py`) makes `<who>.bin` (then `gzip -9 -n`) and `muscles-<who>.webp`. It is run by hand, from a
folder with `out/` and `site/`, and needs Python with numpy and Pillow and two packages unpacked under `/tmp/pkgs`
(paths at the top of both scripts):

- npm `ara3d-data@1.4.0`: the MakeHuman base mesh, clothes, hair and textures.
- PyPI `anny==0.6.2`: the MakeHuman body shapes (`anny/data/mpfb2/targets`).

The body, clothes, hair and textures are MakeHuman's, released as CC0 (public domain). three.js is MIT.
The textures were resized from `ara3d-data/assets/textures`: skin_young_caucasian_{male2,female2}, hair_short04,
hair_ponytail01, eyebrow001/003, eyelashes01/02, eyes_brown, outfit_shoes05 (greyed).

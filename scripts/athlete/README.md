# The realistic 3D athlete

The moving man and woman in Watts Next's strength and mobility pages. The movements are the app's own
(`src/watts/figure/poses.ts`, `body.ts`); this body is drawn over them by `src/watts/figure/real/`:

- `../rolls.ts` the foam rolling poses; `roller.js` lays the body on the roller.
- `athlete.js` body, clothes, skin and the skeleton; `holds.js` hands on bars, handles, floor and walls;
  `grasp.js` closes the fingers until they touch what they hold;
  `finer.js` small corrections per exercise; `props.js` equipment; `studio.js` lights and camera;
  `web.js` the way in on the website: its files, its renderer and the skin's shader. The phone app has its own (`app/figure/gpu.js`), so
  change both skins together and compare them with `node app/tools/compare.mjs out.png <exercise>`.
- `glow.js` the Glow look: other materials on the same body and equipment, the reflection and the light around them.
- `scripts/build-figure.mjs` (part of `npm run css`) bundles them with three.js into `public/watts-next/athlete/athlete.js`.

Everything in `public/` is served by Cloudflare as static files: free, without a limit on requests, outside the Worker.
`client.js` loads 1 MB or so when a page has a moving athlete, and falls back to the simple figure when it can't.

## A new or changed exercise

`npm run css && node scripts/athlete/stills.mjs <id>`, then `npm run css` again. The tests fail while a picture is missing.
Pictures are not checked against the pose, so make them again after changing one.

## Where the files come from

The bodies are from Microsoft's Rocketbox avatars (github.com/microsoft/Microsoft-Rocketbox, MIT, `licence.txt` beside
the files must stay there): the man is Sports_Male_04, the woman Sports_Female_02. Before packing, the clothes were
painted in Watts Next's green with the four bars, and the woman's trousers made into shorts. For each `<who>`:

- `<who>.bin.gz`: a JSON header (bones, hands, muscle names), then the shape as plain number arrays; `read` in `athlete.js`.
- `<who>-{body,head}-muscles.webp`: which muscle a spot belongs to (red, in steps of 12), how strong it shows (green),
  fibres (blue). With the shape, all the Muscles look needs.
- `<who>-{body,head}.webp`, `-relief`, `-shine`, `woman-hair.webp`: skin, clothes and hair, their relief and shine.

They were made once, by hand. Not to be edited: change the look in `athlete.js` instead. three.js is MIT.

First load, with the program: about 0.7 MB for the Muscles look, 1.2 (man) or 1.4 MB (woman) dressed. The dressed one shows in grey when
the pictures take more than 2.5 seconds.

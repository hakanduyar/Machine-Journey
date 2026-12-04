# Machine Journey

[Open the demo](https://hakanduyar.github.io/Machine-Journey/)

A Person of Interest-inspired interactive archive of recorded city views, explored through a camera mosaic, globe, floating field and neural scene. Each gesture completes one transition and holds until the next gesture. Back navigation revisits recorded stops.

This is an unofficial, authored visual interface. Videos are licensed **recorded excerpts**, not live surveillance. Globe routes, lights and companion panels are decorative; they do not represent real monitoring, identities or network activity. Person and vehicle markers on a small subset of recordings follow reviewed, source-bound annotations.

## Run locally

Requires Node.js 22 or newer and npm.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3342/. For a production build:

```sh
npm test
npm run build
npm run preview
```

The optional browser continuity check uses an installed Edge or Chrome:

```sh
npm run test:e2e -- http://127.0.0.1:3342/
```

## Explore

Wheel down/right, ArrowRight, Enter, Space, or swipe up/left moves forward. Wheel up/left, ArrowLeft, or swipe down/right revisits the previous stop. A gesture completes one leg; nothing advances automatically from a settled view.

The globe has 12 active destinations. Stock archive cities use separately reviewed city-labelled clips; Savannah, Butlerville and Palmdale use officially documented source recordings. Stock locations follow contributor/platform metadata and visual review, rather than independently verified camera coordinates. Globe points are city/locality overview positions, never camera GPS.

City videos load on demand. The active city now stays consistent across the mosaic, floating field and neural scene, including background cameras; Back and Redo restore the recorded city and feed choices. Animated companion panels show fictional dossiers, documents and audio-style graphics without claiming real analysis of the footage.

The active city catalog contains **89 distinct views and 102 recordings**. The retained archive contains **109 views and 122 recordings**. Butlerville has 23 reviewed views and thirteen separately reviewed, genuinely different events, giving it 36 recordings. A distinct view is a reviewed camera composition, not necessarily a different physical device: two G505 recordings have independently reviewed different sightlines. Event recordings do not add views. New York now has 27 distinct views, including an elevated 10th Avenue traffic view, a daylight office-window skyline, and an elevated Times Square view at 42nd Street and 7th Avenue. These archived timelapses retain their disclosed resolution; no tracking annotations are added. Some archived clips are timelapses or stationary pans, identified in their credits.

Fresh globe destinations use a seeded shuffle cycle across the 12 active cities. Floating and neural visits vary in length, capped by the city's available distinct recordings. Back and Redo preserve their original choices. The local half of a globe-to-camera approach accelerates toward the pane; its reverse contracts quickly before returning to the normal global leg.

Twenty-two feeds carry 65 anonymous track fragments over reviewed time ranges. Person markers default to off-white; selected authored roles use muted yellow without implying identity or threat. Seven further feeds carry one aircraft or vehicle target each: compact green aircraft triangles and white vehicle squares. Markers follow video time in mosaic/selected panes and floating/neural screens. Reviewed edge targets retain their source centre and clip at the viewport; fixed foreground masks hide vehicle markers behind pillars or buildings. Person-specific timed cutouts preserve separate visibility around railings, walls and doorways. Coverage remains limited to selected subjects and reviewed intervals, not live detection, identity recognition or complete scene tracking. See [tracking scope](scripts/HEAD_TRACKING.md).

The default dense mosaic still repeats recordings. The optional ?catalog=unique diagnostic refuses to mount a city journey until every city can fill its whole mosaic with distinct admitted recordings; the current catalog remains insufficient. [Catalog expansion and full-mosaic uniqueness](https://github.com/hakanduyar/Machine-Journey/issues/6) remain open.

## Limits

Short clips repeat and may have visible loop transitions. All playback is silent. Browser gesture and media policies can delay playback. Dense video/WebGL scenes can be demanding on weaker devices. Desktop and emulated mobile viewports were reviewed; physical-phone validation is not claimed. This project makes no factual claims about the people or vehicles shown.

## Licence and provenance

Original application code, tests and authored scene assets are MIT-licensed; see [LICENSE](LICENSE). **Recorded footage is not covered by MIT.** Each media directory includes source, licence and modification details in `CREDITS.txt`: Pexels, Mixkit Free, MEVA CC BY 4.0, Wikimedia Commons CC BY 3.0 and CC BY-SA 4.0, or public-domain NASA/DVIDS material. The Tokyo Commons excerpt and its modifications remain CC BY-SA 4.0; retain the author, original source link, licence link and change notice. Preserve those terms and credits when reusing assets. Natural Earth geography is public domain; its provenance records are in `public/assets/globe/`.

See [asset provenance](public/assets/machine/ASSETS.md) and [release provenance](docs/RELEASE_PROVENANCE.md). The application is not affiliated with any production, dataset provider or footage contributor.

`npm run build:pages` prepares a static build for the repository subpath. See [manual demo release](docs/DEMO_RELEASE.md) for deployment setup and verification.

Known loop-quality limitations remain in the Paris-path, Istanbul-street and NYC yellow-cab excerpts, including visible final ghosted dissolves. Additional existing Paris-street, Mumbai, Nairobi, New York base, Moscow-avenue and Lagos derivatives have independently confirmed seam defects. Tracking annotations do not repair these videos; edit-policy cutoffs suppress markers during uncertain transitions without claiming that a subject physically exited.

## Active collection

The journey has 12 active cities and a target of 936 distinct physical views (78 per city). The active collection contains 102 recordings, 89 distinct views and 13 authorized events. The full retained archive contains 122 recordings and 109 views, including those same 13 events. Archived cities are excluded from active navigation; their media and provenance are preserved. See [release provenance](docs/RELEASE_PROVENANCE.md#reviewed-archive-ingestion-and-paris-fragments) for the latest scope.

The m04 recording now carries reviewed annotations for all fourteen inventoried people over bounded visible intervals, with genuine pole, column and foliage gaps preserved. This does not establish complete frame-by-frame coverage; the existing final dissolve remains untracked. The March 13 G420 event adds a 34-second natural-cut recording on an existing view and three bounded person annotations. The March 9 G419 event retains its one bounded head annotation. Uncertain intervals remain untracked; existing video seams and dissolves are unchanged. The 936-physical-view target remains open, with 847 distinct physical views still missing. See [tracking scope](scripts/HEAD_TRACKING.md) for the precise limits.

The upper-stairwell recording adds two reviewed partial head paths, with an explicit uncertain gap in the second path. A separately reviewed Brooklyn traffic timelapse adds one physical view with CC BY 3.0 attribution. It has motion-blurred traffic and a visible vehicle discontinuity at the wrap; it is not certified seamless and has no admitted head tracking.

The Paris base recording now includes three bounded cyclist track fragments, not three unique people. Supported spans are 5.625–6.25, 6.75–9.0 and 7.625–8.25 seconds; all other time remains unknown, and no identity is inferred across the gap. The offline media importer can now validate reviewed Internet Archive bundles with exact source/evidence hashes and explicit license, attribution and location review; this tool change admits no new footage by itself.

Fresh journeys start in a randomly selected active city; city and camera choices share a no-repeat cycle across modes, while Back and Redo restore recorded choices. A failed camera is skipped in favor of a healthy camera in the same city; a city is skipped for the session only if all its entry cameras fail. Companion graphics vary by recording and remain fictional; abstract profiles are not photographs of the people shown.

Istanbul now includes a fourth reviewed view: a 20.02-second Bosphorus shoreline excerpt by Müteferrika, licensed CC BY 3.0. It preserves continuous forward playback and a natural cut at the wrap; exact camera coordinates are unverified. See its [source and modification credits](public/media/city-istanbul-commons-b4286926e72b0338/CREDITS.txt). The target of 78 distinct physical views per active city and full-scene tracking remain unmet.

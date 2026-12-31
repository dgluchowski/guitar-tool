# Guitar Tool

**[Try it live →](https://dgluchowski.github.io/guitar-tool/)**

Guitar Tool is a free guitar learning app that runs entirely in the browser. It draws chords, scales, and voicings on a fretboard for standard and alternate tunings, plays them with sampled guitar and bass audio on your device, and includes a tuner, a note trainer, and ear-training quizzes. No account and no uploads.

![Guitar Tool in dark mode showing a C major chord on the fretboard, with Tuning & display collapsed in the top bar](docs/screenshot.png)

## Features

- **Explore.** Pick a chord, a scale, or identify a grip by clicking frets. Chords are searched in zones from the open strings through the top of a 24-fret neck, and you can filter them to a triad, a 4-string grip, a shell voicing, or the low, middle, or high strings. Scales can be limited to a root-relative box or a three-notes-per-string position. Those voicing filters and scale extras stay collapsed until you open them. Flat keys and flat tunings are spelled with flats.
- **Dictionary.** Browse common chord qualities, or switch to the seven diatonic chords of a major or minor key. Play chords one at a time, or layer them. In bass mode the first voicings are 2–3 note shells, and Play walks those chord tones as an arpeggio. Filter by key, advanced qualities, and playback options stay collapsed under Options.
- **Progressions.** The tab opens on a single chord field. Type a chord name such as `Dm`, `Em7`, `A7`, `Edim`, or `Am/F#`, or a Roman numeral such as `ii` or `V7`, and add it. Paste or submit a list such as `Em7, A7, D, Bm7`, `Em7 A7 D Bm7`, or `C - G - Am - F` to append every recognized chord at once; unrecognized tokens are skipped with a short note. Open `?progression=Em7,A7,D,Bm7` (or `#progressions?progression=…`) to land on Progressions with that list already analyzed. The app infers the key, labels each chord with its Roman numeral and function, and ranks a **Suggested next** list. Each suggestion shows a plain-language role, a mini chord diagram, an in-context audio preview, and one-tap Add. Voicing steppers move any chord up or down the neck and play the new shape. Key lock, inferred-key switching, presets (I–V–vi–IV, I–IV–V, ii–V–I, the 1950s progression, i–♭VII–♭VI–V, or a 12-bar blues), neck zone, tempo, and loop sit in the collapsed Options panel. Bass mode defaults playback to a bassline feel, with Root–5th, Arpeggio, and Chord as other labeled options.
- **Genres.** Learning paths for the nine verified genres: blues, rock, folk, jazz, metal, funk, math rock, djent, and alternative metal. Each path collects tunings, scales, voicings, progressions, and short lessons.
- **Tab ↔ Notation.** Drop or paste MusicXML (`.musicxml`, `.xml`, compressed `.mxl`), MIDI, or ASCII guitar tab and read synced standard notation above a 6-string tab. Fingerings follow the tuning selected in the top bar. Copy or download ASCII tab, download MusicXML, and play the score locally. Built-in examples are Fernando Sor, Lesson No. 1, Op. 60; Matteo Carcassi, Prelude 2 in A Minor, Op. 59; and an original riff. Files stay in the browser.
- **Practice.** Tuner, note trainer, ear training, and metronome. Sensitivity, drill windows, and exercise settings stay collapsed under Options.
  - **Tuner.** Microphone pitch detection down to the low E of an 8-string, auto string matching or a locked string, a cents meter, and an input-gain control. Audio stays on the device.
  - **Note trainer.** Play the pitch class shown (natural notes, or the full chromatic set), or tap it on the fretboard. Limit the drill to a string and fret window. Optional fretboard hint, plus score and best streak.
  - **Ear training.** Higher or lower, interval recognition, chord quality, and scale degree. Each exercise has easy, medium, and hard questions, and the relevant controls (direction, arpeggio, or a reference tonic). Best streaks are saved in the browser.
  - **Metronome.** A click from 40 to 240 BPM, tap tempo, and 4/4, 3/4, 6/8, 5/4, or 7/8, with the current beat lit.
- **Tunings.** Guitar: 6-string presets (standard E, drop D, drop D♭, drop C, DADGAD, FACGCE, open G, open D, open E, half-step down, and D standard), 7-string presets (standard B, Drop A, and high A), and 8-string presets (standard F♯ and Drop E). Bass: 4-string (standard, drop D, half-step down, D standard, drop C, C standard), 5-string (standard, drop A, half-step down, tenor), and 6-string (standard, drop A), or a custom string set.
- **Around the app.** Instrument, string count, tuning, fret count, and handedness stay in the collapsed **Instrument, strings & tuning** panel in the top bar. The collapsed bar shows a live summary such as `Guitar · 6-string · Standard E (E A D G B E)` or `Bass · 4-string · Standard (E A D G)`. Bass mode covers 4-, 5-, and 6-string tunings. Dark theme by default, with a Light/Dark toggle, a copy-link button, a GitHub link to the public repository, and a URL hash that restores the current view so a link can be shared. The footer’s **Open-source** label also opens that repository.
- **Installable.** A progressive web app with an offline cache of the built site. A GitHub Actions workflow publishes the build to GitHub Pages.

## Tech stack

- [React](https://react.dev/) 19 and [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vite.dev/) 8
- [Tailwind CSS](https://tailwindcss.com/) 4
- [Tonal](https://github.com/tonaljs/tonal) for chords, scales, and note spelling
- Sampled guitar playback with Nylon, Clean Electric, and Crunch Electric tones, plus a CC0 bass bank
- [Tone.js](https://tonejs.github.io/) for the metronome click and as a bass fallback
- [pitchy](https://github.com/ianprime0509/pitchy) for microphone pitch detection
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) for the installable offline shell
- [Vitest](https://vitest.dev/) and ESLint

## Run it

Node.js 20 or newer.

```bash
npm install
npm run dev
```

Vite prints a local URL, usually http://localhost:5173.

```bash
npm test          # unit tests
npm run lint      # ESLint
npm run build     # typecheck and production build
npm run preview   # serve the production build
```

`node scripts/gen-icons.mjs` regenerates the PNG icons in `public/` from `public/app-icon.svg`.

## Project structure

```
src/
  App.tsx           tabs, theme, handedness, and the shareable URL
  main.tsx          entry; dispatches gt-sw-update when an updated service worker takes over so App can show a reload banner
  index.css         Tailwind and a few global styles
  components/       fretboard and the Explore, Dictionary, Progressions, Genres, Practice, and translator views
  translator/       MusicXML, MIDI, and ASCII tab import, fingering, and score export
  hooks/            microphone pitch hook
  data/             genre learning paths (genres.json)
  utils/            note and chord logic, playback, tuning helpers, ear-training questions, URL state
public/             favicon, PWA icons, and bundled CC0 guitar/bass samples
scripts/            icon generator
.github/workflows/  test, build, and GitHub Pages deploy
```

## Audio credits

Guitar playback uses FreePats Spanish classical guitar and FreePats Electric Guitar FSBS (clean) recordings, both dedicated to the public domain under CC0 1.0. Bass playback uses FreePats Finger Bass YR, also CC0 1.0. See [public/samples/CREDITS.md](public/samples/CREDITS.md).

## License

MIT — see [LICENSE](LICENSE).

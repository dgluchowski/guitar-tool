import { Suspense, lazy, useEffect, useReducer, useRef, useState } from 'react';
import { GitHubLink, ManualLinkField, UpdateBanner } from './components/ShellChrome';
import TuningSelector from './components/TuningSelector';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import { canonicalRoot, splitChordSymbol } from './utils/catalog';
import { setPlaybackInstrument, stopAll } from './utils/audio';
import { readStorage, writeStorage } from './utils/storage';
import { THEME_STORAGE_KEY, isDarkPreference, themeAfterToggle } from './utils/theme';

// Lazy-load tab views so each is a separate chunk and the initial load stays small.
const Explore = lazy(() => import('./components/Explore'));
const Dictionary = lazy(() => import('./components/Dictionary'));
const Progressions = lazy(() => import('./components/Progressions'));
const Genres = lazy(() => import('./components/Genres'));
const Practice = lazy(() => import('./components/Practice'));
const Translator = lazy(() => import('./components/Translator'));
import { FRET_COUNTS, applyProgressionQuery, bootAppState, encodeState, mergeHashState } from './utils/appState';
import type { AppState, View } from './utils/appState';
import { defaultTuningFor, inferInstrument, instrumentAfterTuning, instrumentSummary, type Instrument } from './utils/notes';
import { reduceManualLink } from './utils/shell';
const TABS: { id: View; label: string }[] = [
  { id: 'explore', label: 'Explore' },
  { id: 'dictionary', label: 'Dictionary' },
  { id: 'progressions', label: 'Progressions' },
  { id: 'genres', label: 'Genres' },
  { id: 'practice', label: 'Practice' },
  { id: 'translator', label: 'Tab ↔ Notation' },
];

const THEME_COLOR = { dark: '#121110', light: '#f4f1eb' };

export default function App() {
  const [state, setState] = useState<AppState>(() => bootAppState(window.location.search, window.location.hash));
  const [dark, setDark] = useState(() => isDarkPreference(readStorage(THEME_STORAGE_KEY)));
  const [linkCopied, setLinkCopied] = useState(false);
  const [copying, setCopying] = useState(false);
  const [manualLink, dispatchManualLink] = useReducer(reduceManualLink, null);
  const [updateReady, setUpdateReady] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualLinkRef = useRef<HTMLInputElement | null>(null);

  const update = (patch: Partial<AppState>) => setState((s) => ({ ...s, ...patch }));

  // Keep the URL hash in sync with state (shareable links).
  // replaceState does not fire hashchange, so this does not loop with the listener below.
  // Any new state also drops a fallback copy field, which would otherwise keep a stale URL.
  useEffect(() => {
    window.history.replaceState(null, '', '#' + encodeState(state));
    dispatchManualLink({ type: 'state-changed' });
  }, [state]);

  // A full link (it contains `v`) restores omitted defaults such as handedness and fret count.
  // A fragment such as `#r=G` still patches only the keys it carries.
  useEffect(() => {
    const onHashChange = () => {
      setState((current) =>
        applyProgressionQuery(mergeHashState(current, window.location.hash), '', window.location.hash),
      );
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    stopAll();
  }, [state.view]);

  useEffect(() => {
    setPlaybackInstrument(state.instrument);
  }, [state.instrument]);

  useEffect(() => {
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener('gt-sw-update', onUpdate);
    return () => window.removeEventListener('gt-sw-update', onUpdate);
  }, []);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? THEME_COLOR.dark : THEME_COLOR.light);
  }, [dark]);

  const copyLink = async () => {
    const href = window.location.href;
    setCopying(true);
    dispatchManualLink({ type: 'close' });
    const copied = await writeClipboard(href);
    setCopying(false);
    if (!copied) {
      setLinkCopied(false);
      // The page may have moved while the clipboard call was pending.
      dispatchManualLink({ type: 'show', href: window.location.href });
      return;
    }
    dispatchManualLink({ type: 'close' });
    setLinkCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setLinkCopied(false), 1600);
  };

  useEffect(() => {
    if (!manualLink) return;
    manualLinkRef.current?.focus();
    manualLinkRef.current?.select();
  }, [manualLink]);

  const toggleTheme = () => {
    const next = themeAfterToggle(dark);
    setDark(next.dark);
    writeStorage(THEME_STORAGE_KEY, next.stored);
  };

  const selectChord = (symbol: string) => {
    const { root, quality } = splitChordSymbol(symbol);
    update({ mode: 'chord', root, quality });
  };

  return (
    <div className="app-bg">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <div className="app-shell">
        {updateReady && (
          <UpdateBanner onReload={() => window.location.reload()} onDismiss={() => setUpdateReady(false)} />
        )}
        <header className="app-header">
          <div className="brand">
            <img src="app-icon.svg" alt="" className="brand-mark" />
            <div>
              <h1>Guitar Tool</h1>
              <p>Chords, scales, voicings &amp; progressions for guitar and bass.</p>
            </div>
          </div>
          <div className="header-actions">
            <GitHubLink />
            <button
              type="button"
              onClick={toggleTheme}
              className="btn"
              aria-pressed={dark}
              aria-label={`Theme: ${dark ? 'dark' : 'light'}. Click to toggle.`}
            >
              {dark ? 'Dark' : 'Light'}
            </button>
            {manualLink ? (
              <ManualLinkField
                value={manualLink}
                inputRef={manualLinkRef}
                onClose={() => dispatchManualLink({ type: 'close' })}
              />
            ) : (
              <button type="button" className="btn" onClick={() => void copyLink()} aria-live="polite">
                {copying ? 'Copying…' : linkCopied ? 'Copied!' : 'Copy link'}
              </button>
            )}
          </div>
        </header>

        <details className="panel mb options-panel instrument-panel">
          <summary className="options-summary instrument-summary">
            <span className="instrument-summary-label">Instrument, strings &amp; tuning</span>
            <span className="instrument-pill" data-testid="instrument-summary">
              {instrumentSummary(state.instrument, state.tuning)}
            </span>
          </summary>
          <div className="stack-sm options-body">
            <div className="toolbar instrument-display">
              <label className="field-inline">
                Frets
                <select
                  value={state.numFrets}
                  onChange={(e) => update({ numFrets: Number(e.target.value) })}
                  className="control"
                  aria-label="Number of frets"
                >
                  {FRET_COUNTS.map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => update({ leftHanded: !state.leftHanded })}
                className="btn"
                aria-pressed={state.leftHanded}
                aria-label={`Handedness: ${state.leftHanded ? 'left-handed' : 'right-handed'}. Click to toggle.`}
              >
                {state.leftHanded ? 'Left-handed' : 'Right-handed'}
              </button>
            </div>
            <TuningSelector
              instrument={state.instrument}
              onInstrumentChange={(instrument: Instrument) => {
                if (instrument === state.instrument) return;
                const preset = defaultTuningFor(instrument);
                update({ instrument, tuning: [...preset.strings], custom: false });
              }}
              tuning={state.tuning}
              onChange={(tuning) => update({ tuning, instrument: instrumentAfterTuning(tuning, state.instrument) })}
              custom={state.custom}
              onCustomChange={(custom) => update({ custom })}
            />
          </div>
        </details>

        <nav aria-label="Views" className="tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => update({ view: t.id })}
              aria-current={state.view === t.id ? 'page' : undefined}
              className="tab"
            >
              {t.label}
            </button>
          ))}
        </nav>

        <main id="main-content" tabIndex={-1}>
        <ViewErrorBoundary view={state.view}>
        <Suspense fallback={<div className="loading">Loading…</div>}>
        {state.view === 'explore' && (
          <Explore
            mode={state.mode}
            root={state.root}
            quality={state.quality}
            scaleType={state.scaleType}
            tuning={state.tuning}
            instrument={state.instrument}
            leftHanded={state.leftHanded}
            numFrets={state.numFrets}
            onChange={update}
          />
        )}

        {state.view === 'dictionary' && (
          <Dictionary
            root={state.root}
            quality={state.quality}
            tuning={state.tuning}
            instrument={state.instrument}
            leftHanded={state.leftHanded}
            numFrets={state.numFrets}
            keyTonic={state.keyTonic}
            keyMode={state.keyMode}
            onSelectChord={selectChord}
            onKeyChange={(patch) => update(patch as Partial<AppState>)}
          />
        )}

        {state.view === 'genres' && (
          <Genres
            tuning={state.tuning}
            instrument={state.instrument}
            leftHanded={state.leftHanded}
            numFrets={state.numFrets}
            genreId={state.genreId}
            lessonId={state.lessonId}
            onGenreChange={(genreId) => update({ genreId })}
            onLessonChange={(lessonId) => update({ lessonId })}
            onUseTuning={(strings) =>
              update({ tuning: strings, custom: false, instrument: inferInstrument(strings, state.instrument) })
            }
            onOpenChord={(symbol) => {
              const { root, quality } = splitChordSymbol(symbol);
              update({ view: 'explore', mode: 'chord', root, quality });
            }}
            onOpenScale={(root, scaleType) => {
              update({ view: 'explore', mode: 'scale', root: canonicalRoot(root) ?? 'C', scaleType });
            }}
            onOpenProgression={(numerals, keyTonic, keyMode) => {
              update({
                view: 'progressions',
                progression: numerals,
                keyTonic: canonicalRoot(keyTonic) ?? 'C',
                keyMode,
              });
            }}
          />
        )}

        {state.view === 'practice' && (
          <Practice
            tuning={state.tuning}
            instrument={state.instrument}
            leftHanded={state.leftHanded}
            numFrets={state.numFrets}
            tool={state.practiceTool}
            onToolChange={(practiceTool) => update({ practiceTool })}
          />
        )}

        {state.view === 'translator' && (
          <Translator tuning={state.tuning} numFrets={state.numFrets} instrument={state.instrument} />
        )}

        {state.view === 'progressions' && (
          <Progressions
            tuning={state.tuning}
            instrument={state.instrument}
            leftHanded={state.leftHanded}
            numFrets={state.numFrets}
            keyTonic={state.keyTonic}
            keyMode={state.keyMode}
            progression={state.progression}
            selectedChord={`${state.root}${state.quality}`}
            onSelectChord={selectChord}
            onKeyChange={(patch) => update(patch as Partial<AppState>)}
            onProgressionChange={(progression) => update({ progression })}
          />
        )}
        </Suspense>
        </ViewErrorBoundary>
        </main>

        <footer className="app-footer">
          <GitHubLink variant="footer" /> guitar and bass learning tool · audio is generated locally · share this page's
          URL to share your view.
        </footer>
      </div>
    </div>
  );
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      // A permission prompt that never settles must not leave the button stuck.
      const wrote = await Promise.race([
        navigator.clipboard.writeText(text).then(
          () => true,
          () => false,
        ),
        new Promise<boolean>((resolve) => {
          window.setTimeout(() => resolve(false), 700);
        }),
      ]);
      if (wrote) return true;
    }
  } catch {
    // A blocked async clipboard can still copy from a focused selection.
  }
  return copyWithSelection(text);
}

function copyWithSelection(text: string): boolean {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '0';
    area.style.width = '1px';
    area.style.height = '1px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(area);
    return copied;
  } catch {
    return false;
  }
}

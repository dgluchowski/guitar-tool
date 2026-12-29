import type { Genre, GenreTuning, Lesson, LessonContent } from './genres';
import type { Instrument } from '../utils/notes';

const BASS4: GenreTuning = { name: '4-string Standard', strings: ['E1', 'A1', 'D2', 'G2'] };
const BASS4_DROP_D: GenreTuning = { name: '4-string Drop D', strings: ['D1', 'A1', 'D2', 'G2'] };
const BASS4_DROP_C: GenreTuning = { name: '4-string Drop C', strings: ['C1', 'G1', 'C2', 'F2'] };
const BASS4_C: GenreTuning = { name: '4-string C Standard', strings: ['C1', 'F1', 'Bb1', 'Eb2'] };
const BASS5: GenreTuning = { name: '5-string Standard', strings: ['B0', 'E1', 'A1', 'D2', 'G2'] };
const BASS5_DROP_A: GenreTuning = { name: '5-string Drop A', strings: ['A0', 'E1', 'A1', 'D2', 'G2'] };
const BASS6: GenreTuning = { name: '6-string Standard', strings: ['B0', 'E1', 'A1', 'D2', 'G2', 'C3'] };

interface LessonCopy {
  title?: string;
  explainer: string;
  practice: string;
  content?: LessonContent;
}

interface GenreCopy {
  blurb: string;
  tunings: GenreTuning[];
  lessons: Record<string, LessonCopy>;
}

const BASS_GENRES: Record<string, GenreCopy> = {
  blues: {
    blurb: 'Dominant 7th roots on I, IV, and V, the 12-bar form, and minor-pentatonic and blues-scale bass lines.',
    tunings: [BASS4, BASS5],
    lessons: {
      'blues-1': {
        explainer:
          'The simplest 12-bar chart is the triads I, IV, and V. On bass the usual outline is the root, with the 5th and ♭7 as the next chord tones. E Mixolydian is the E major scale with that ♭7 (E F# G# A B C# D), so it contains every note of E7.',
        practice: 'Play the roots of E7, A7, and B7 in time, then add the ♭7 of each chord on the next pass.',
      },
      'blues-2': {
        explainer:
          'The E minor pentatonic is E G A B D (1, ♭3, 4, 5, ♭7). The six-note blues scale adds the ♭5, B♭. Blue notes are commonly the ♭3, ♭5, and ♭7, and one blues scale is often used over the whole 12-bar form rather than a new scale on every chord.',
        practice: 'Play the E blues scale around the 12th fret and slide into the ♭5 instead of sitting on it.',
      },
      'blues-3': {
        explainer:
          'The basic form is four bars of I, two of IV, two of I, then V, IV, I, V. The V in bar 12 leads back to the top. Quick to four puts IV in bar 2 and, in the usual chart, ends on I. Bars 9–12 (V–IV–I–V) are the turnaround, not a separate three-chord loop. This lesson uses the dominant-7th version of the basic form.',
        practice: 'Walk the 12 bars slowly on roots and 5ths, then try the same changes with a shuffle feel.',
      },
      'blues-4': {
        title: 'Standard and Drop D bass for blues',
        explainer:
          'A 4-string bass in standard tuning is E–A–D–G, low to high. Drop D lowers only the low E to D, so the open D is the root of a blues in D and the 5th of G. Blues bass lines usually stay on roots, 5ths, and walking chord tones rather than guitar open-chord shapes.',
        practice: 'Tune to 4-string standard, play E and B as a root–5th, then switch to Drop D and play D and A the same way.',
        content: { kind: 'tuning', name: '4-string Standard', strings: ['E1', 'A1', 'D2', 'G2'] },
      },
    },
  },
  rock: {
    blurb: 'Root–5th power shapes, Drop D, and minor-pentatonic and Mixolydian bass lines.',
    tunings: [BASS4, BASS4_DROP_D, BASS5],
    lessons: {
      'rock-1': {
        explainer:
          'A power-chord outline is the root and the 5th, sometimes with an octave of either. There is no 3rd, so it is neither major nor minor. Under distortion a full triad’s 3rd makes the low register muddy; the root and 5th stay clearer. The same two-note shape moves up the neck.',
        practice: 'Play E5, A5, and D5 as root–5th pairs with a short palm mute so the notes stay percussive.',
      },
      'rock-2': {
        title: 'Drop D on bass',
        explainer:
          'Drop D on a 4-string bass lowers only the low E to D, so the tuning is D A D G. The open D and A are a D5, and the same two-finger or one-finger-plus-open shape plays the other power-chord roots. In standard tuning the low string is E, so D sits at the 10th fret or on the A string.',
        practice: 'Tune to Drop D and play the open D–A pair, then the same root–5th at frets 3 and 5.',
        content: { kind: 'tuning', name: '4-string Drop D', strings: ['D1', 'A1', 'D2', 'G2'] },
      },
      'rock-3': {
        explainer:
          'The loop on screen is I–♭VII–IV: E, D, and A in E major. ♭VII is the subtonic. E Mixolydian is E major with a ♭7 (D instead of D#), so this loop never uses the leading tone. That is a different sound from a V–I cadence. In G major, vi–IV–I–V is Em–C–G–D, a rotation of the common I–V–vi–IV loop.',
        practice: 'Loop E–D–A as a bass line and notice that D does not pull the way a B7 would.',
      },
      'rock-4': {
        explainer:
          'E minor pentatonic is E G A B D. Over the E–D–A vamp, G is the ♭3 against an E major I chord. That ♭3 is a blue note; the clash is the usual rock-lead color, not a wrong note to avoid.',
        practice: 'Play E minor pentatonic over E–D–A, and land on E, A, or D on the downbeats.',
      },
    },
  },
  folk: {
    blurb: 'Roots and 5ths under G, C, and D, the I–V–vi–IV loop, and a clear mid-register bass line.',
    tunings: [BASS4, BASS4_DROP_D],
    lessons: {
      'folk-1': {
        title: 'Roots under G, C, and D',
        explainer:
          'In G major, I–IV–V is G, C, and D. On bass the first job is the root of each chord, then the 5th, so the line stays clear while a guitar or voice holds the harmony. The relative minor, Em, is the vi chord.',
        practice: 'Change between the roots of G, C, and D in a steady pulse, then add each 5th on beat 3.',
      },
      'folk-2': {
        explainer:
          'G major is G A B C D E F#. The G major pentatonic keeps G A B D E and leaves out the half steps (C and F#). Both collections stay inside the key of the G, C, D, and Em chords.',
        practice: 'Play G major from the open G string or the 3rd fret of E, then play it again skipping C and F#.',
      },
      'folk-3': {
        explainer:
          'I–V–vi–IV in G is G–D–Em–C. It is a very common four-chord loop in folk and pop. The vi chord, Em, is the minor color before IV returns toward the tonic. I–vi–IV–V (G–Em–C–D) uses the same four chords in another order.',
        practice: 'Loop the roots of G–D–Em–C and sing a simple melody on the G major pentatonic.',
      },
      'folk-4': {
        title: 'Drop D bass under folk changes',
        explainer:
          'Drop D on bass is D–A–D–G. The open D is a common folk tonic and the 5th of G. Unlike the guitar tuning DADGAD, this keeps the usual bass fourths above the dropped string, so root–5th shapes stay familiar.',
        practice: 'Tune to Drop D, play an open D root, then walk to G and A without jumping to a high guitar voicing.',
        content: { kind: 'tuning', name: '4-string Drop D', strings: ['D1', 'A1', 'D2', 'G2'] },
      },
    },
  },
  jazz: {
    blurb: 'ii–V–I walking roots, 3rds, and 7ths, plus Dorian on the ii and Mixolydian on the V.',
    tunings: [BASS4, BASS5],
    lessons: {
      'jazz-1': {
        explainer:
          'In C major the jazz ii–V–I is Dm7–G7–Cmaj7. On bass the guide tones that matter most are the 3rd and 7th: F and C on Dm7, B and F on G7, E and B on Cmaj7. A walking line can target those notes, then land on the next root. In A minor the cadence is Bm7♭5–E7–Am7. The I–vi–ii–V turnaround in C is Cmaj7–Am7–Dm7–G7.',
        practice: 'Walk Dm7–G7–Cmaj7 and keep F moving to E on the way into Cmaj7.',
      },
      'jazz-2': {
        explainer:
          'Cmaj7 is C E G B: a major triad plus the major 7th. On bass a clear shell is the root with the 3rd or 7th, not a stacked guitar chord. In a major-key ii–V–I, that is the usual I chord.',
        practice: 'Play C, then E, then B, and listen for the B against the C.',
      },
      'jazz-3': {
        explainer:
          'D Dorian is D E F G A B C: a D minor scale with a natural 6th, B, instead of B♭. The chord tones of Dm7 are D, F, A, and C, all inside that scale.',
        practice: 'Improvise over Dm7 in D Dorian and land on D, F, A, or C.',
      },
      'jazz-4': {
        explainer:
          'G Mixolydian is G A B C D E F: G major with a ♭7. Those notes include the chord tones of G7 (G, B, D, F). The ♭7 is the note that falls to E when the cadence resolves to Cmaj7.',
        practice: 'Play G Mixolydian over G7, then resolve F to E, the 3rd of Cmaj7.',
      },
    },
  },
  metal: {
    blurb: 'Palm-muted roots and 5ths, Drop C, Phrygian ♭2 riffs, and harmonic minor as a separate color.',
    tunings: [BASS4, BASS4_DROP_D, BASS4_DROP_C],
    lessons: {
      'metal-1': {
        explainer:
          'A power-chord outline is the root and 5th, with no 3rd, so it is neither major nor minor and stays clear under distortion. Palm muting rests the picking or plucking hand near the bridge and turns the note into a short percussive attack. That combination is a standard metal bass sound.',
        practice: 'Palm-mute the E root in steady eighth notes, then accent some of the attacks.',
      },
      'metal-2': {
        title: 'Drop C on bass',
        explainer:
          'Drop C on a 4-string bass is C G C F: the low E dropped two whole steps, with the other strings following. The open C and G are a C5, so the same root–5th shape plays the riff a fourth below Drop D. The lower pitch is why the tuning is common in rock and heavy metal.',
        practice: 'Tune to Drop C and play the open C root, muting between hits.',
        content: { kind: 'tuning', name: '4-string Drop C', strings: ['C1', 'G1', 'C2', 'F2'] },
      },
      'metal-3': {
        explainer:
          'E Phrygian is E F G A B C D: a minor scale whose 2nd is only a half step above the root. E harmonic minor is a different collection, E F# G A B C D#. It is natural minor with a raised 7th, so it has a leading tone and does not have Phrygian’s ♭2. In E minor, i–VI–VII is Em–C–D and i–iv–VII is Em–Am–D.',
        practice: 'Riff on the low strings in E Phrygian and lean on F, the ♭2. Then play D# once so you can hear the harmonic-minor leading tone.',
      },
      'metal-4': {
        explainer:
          'In E natural minor the diatonic II is F#. Flattening it gives F, a major chord a half step above Em. That i–♭II move is the chord form of Phrygian’s ♭2. The power-chord version is E5 to F5.',
        practice: 'Palm-mute the E root, then move up one fret to F. Try the same roots as E5 and F5 outlines.',
      },
    },
  },
  funk: {
    blurb: 'Sixteenth-note bass, dominant 9th roots, and short one- or two-chord vamps.',
    tunings: [BASS4, BASS5],
    lessons: {
      'funk-1': {
        explainer:
          'Funk bass favors the root, octave, and ♭7 of a dominant chord, often in short sixteenth-note figures with muted ghost notes. E9 is E G# B D F#: root, 3rd, 5th, ♭7, and 9th. The verse of Wild Cherry’s “Play That Funky Music” is mainly an E ninth chord. A dominant 7th with a ♯9, such as E7#9, is the related “Hendrix chord” color; funk harmony also uses sharp ninths.',
        practice: 'Play E and D, the root and ♭7 of E9, in sixteenths. Let a few notes ring and mute the rest.',
      },
      'funk-2': {
        explainer:
          'Funk treats the rests between notes as part of the groove, and its bass and drum parts often move in sixteenth notes so other parts can play more broken, syncopated rhythms. James Brown’s groove emphasizes beat one (“the one”), not a rule that every rest sits on an off-beat. Funk bass lines often use blues-scale notes. E minor pentatonic is E G A B D; the E blues scale adds the ♭5, B♭.',
        practice: 'Play short E minor pentatonic notes over one chord. Leave gaps, and put a clear accent on beat one.',
      },
      'funk-3': {
        explainer:
          'Unlike bebop’s fast changes, funk often sits on one chord or on a two-chord vamp for a whole section. A documented pair is a minor seventh moving to the dominant seventh a fourth up, such as A minor to D7. In A minor that is i7–IV7, Am7–D7. The same pair in E is Em7–A7.',
        practice: 'Vamp the roots of Am7–D7 in sixteenths, then try Em7–A7.',
      },
      'funk-4': {
        explainer:
          'E Dorian is E F# G A B C# D: E natural minor with a raised 6th. A7 contains C#, that raised 6th, so Em7–A7 agrees with E Dorian rather than with E natural minor (whose 6th is C).',
        practice: 'Play E Dorian over Em7–A7 and land on C# over the A7.',
      },
    },
  },
  'math-rock': {
    blurb: 'Odd and changing meters, extended chord tones, and independent bass lines under angular guitar parts.',
    tunings: [BASS4, BASS5],
    lessons: {
      'math-1': {
        explainer:
          'Most rock stays in 4/4. Math rock uses uneven meters such as 5/4, 7/8, 11/8, and 13/8, and it changes meter, with irregular stops and starts. The chords below are an ordinary I–V–vi–IV in C (C–G–Am–F). The player in this app does not switch the click to an odd meter; you count the grouping yourself.',
        practice: 'Loop the roots of C–G–Am–F while counting 7/8 as 2+2+3. Then try 5/4 as 3+2 over the same chords.',
      },
      'math-2': {
        title: 'Extended chord tones on bass',
        explainer:
          'Math rock harmony often uses major 7ths and 9ths. On bass those colors are single chord tones, not a six-string open tuning. Cmaj7 is C E G B. Fmaj7 is F A C E. Fmaj9 adds the 9th, G. A 4- or 5-string bass outlines those notes one at a time.',
        practice: 'Play C, then B, the major 7th of Cmaj7. Then play F and E, the 7th of Fmaj7.',
        content: { kind: 'chord', chordSymbol: 'Fmaj9' },
      },
      'math-3': {
        explainer:
          'Math rock parts use extended chords rather than only triads. Cmaj7 is C E G B, a major triad plus the major 7th. Fmaj7 is F A C E. Fmaj9 adds the 9th, G. In C major, Imaj7–IVmaj7–vi7–V is Cmaj7–Fmaj7–Am7–G.',
        practice: 'Play Cmaj7 as C–E–B, then Fmaj7 as F–A–E, and name the 7th of each chord.',
      },
      'math-4': {
        explainer:
          'Math rock uses two-hand tapping to build on the drums’ rhythms. Battles is the example usually given; tapping is a technique in the style, not something every math-rock band does on every song. A C major scale (C D E F G A B) stays inside the chords from the other lessons. On bass, tap the same pitches you would otherwise fret.',
        practice: 'Tap a short C major phrase, then play the same notes with a fingerstyle pluck so you can hear that the pitches did not change.',
      },
    },
  },
  djent: {
    blurb: '5- and 6-string bass, dropped tunings, palm-muted syncopated low-string riffs, and polymeter.',
    tunings: [BASS5, BASS5_DROP_A, BASS6],
    lessons: {
      'djent-1': {
        title: '5-string standard',
        explainer:
          'Djent guitar often uses seven- and eight-string instruments. The matching bass is a 5-string in standard tuning: B0 E1 A1 D2 G2, a low B under the usual four strings. That low B is the same pitch class as seven-string guitar standard, an octave below many guitar riffs.',
        practice: 'Use 5-string standard, then play the open B string against the open E. They are a fourth apart, the same interval as the next pair.',
        content: { kind: 'tuning', name: '5-string Standard', strings: ['B0', 'E1', 'A1', 'D2', 'G2'] },
      },
      'djent-2': {
        title: 'Drop A on 5-string bass',
        explainer:
          'Drop A on a 5-string bass is A0 E1 A1 D2 G2: only the low B moves down a whole step to A. The open A and E are an A5, so the same root–5th shape used in Drop D still works, two frets or a string lower.',
        practice: 'Tune to Drop A and play the open A root, then the same root at frets 1 and 3.',
        content: { kind: 'tuning', name: '5-string Drop A', strings: ['A0', 'E1', 'A1', 'D2', 'G2'] },
      },
      'djent-3': {
        title: '6-string bass and Drop E guitar',
        explainer:
          'Eight-string guitar Drop E puts E1 on the lowest guitar string, the same pitch as a 4-string bass low E. A 6-string bass in standard tuning is B0 E1 A1 D2 G2 C3, which covers that low register and adds a high C. The relationship between Drop E and standard is the same idea as Drop D on a 4-string: one string drops a whole step.',
        practice: 'Use 6-string standard and play the open low B, then the open E a fourth above it.',
        content: { kind: 'tuning', name: '6-string Standard', strings: ['B0', 'E1', 'A1', 'D2', 'G2', 'C3'] },
      },
      'djent-4': {
        explainer:
          'Djent is named for the sound of a heavily distorted, palm-muted guitar chord. The bass often doubles the low riff with the same syncopation and polymeter: a grouping that does not match the bar the drums are counting, as on Animals as Leaders’ “Cafo”. There is no single djent scale. B Phrygian (B C D E F# G A) is one dark choice, because the ♭2 sits a half step above the low B of 5-string standard. In B minor, i–♭II is Bm–C.',
        practice: 'In 5-string standard, palm-mute an open B. Accent every third sixteenth note while you keep counting a steady group of four.',
      },
    },
  },
  'alternative-metal': {
    blurb: 'Downtuned mid-paced bass riffs, minor-key grooves, and loud/quiet contrast.',
    tunings: [BASS4, BASS4_DROP_D, BASS4_DROP_C, BASS4_C],
    lessons: {
      'alt-1': {
        title: 'Drop D bass grooves',
        explainer:
          'Alternative metal is associated with heavily downtuned, mid-paced “chug” riffs. Drop D on bass (D A D G) puts the open D under those riffs, and the same root–5th shape plays the other roots. Helmet used Drop D a great deal and influenced later alternative metal. Their own riffs are described as repetitive, syncopated, and staccato, often in a minor key, in Drop D or Drop C.',
        practice: 'Tune to Drop D. Palm-mute the open D in a slow, even eighth-note pulse, and accent beats 1 and the “and” of 2.',
        content: { kind: 'tuning', name: '4-string Drop D', strings: ['D1', 'A1', 'D2', 'G2'] },
      },
      'alt-2': {
        title: 'Drop C, a step lower',
        explainer:
          'Drop C on bass (C G C F) is Drop D down a whole step. It is the usual meaning of “Drop C”, and it is common in rock and metal because the lower open strings sound heavier. The root–5th fingering does not change. Helmet’s write-ups name both Drop D and Drop C; this lesson does not assign either tuning to a specific Helmet song.',
        practice: 'Tune to Drop C and play the same root–5th shape you used in Drop D. The fingering is the same; the pitch is a whole step lower.',
        content: { kind: 'tuning', name: '4-string Drop C', strings: ['C1', 'G1', 'C2', 'F2'] },
      },
      'alt-3': {
        explainer:
          'Helmet’s riffs are described as almost always in a minor key. In D minor, i–VII–VI is Dm–C–B♭ and i–iv–VII is Dm–Gm–C. D natural minor is D E F G A B♭ C. In E minor, i–VI–VII is Em–C–D. Power-chord versions of the roots are D5, C5, and E5.',
        practice: 'In Drop D, play the roots of Dm–C–B♭ as a slow loop. Mute between notes so the changes stay tight.',
      },
      'alt-4': {
        explainer:
          'Deftones’ Around the Fur is described as alternative metal (among other labels) and was praised for its loud/soft dynamics and for the rhythm-section groove. The contrast is dynamic, not a special chord: the same Em root can be played clean and quiet, then palm-muted and harder. This lesson does not claim a tuning for that album.',
        practice: 'Play the E root with no gain. Then play the same note as short muted hits at a louder dynamic.',
      },
    },
  },
};

function adaptLesson(lesson: Lesson, copy: LessonCopy | undefined): Lesson {
  if (!copy) return lesson;
  return {
    ...lesson,
    title: copy.title ?? lesson.title,
    explainer: copy.explainer,
    practice: copy.practice,
    content: copy.content ?? lesson.content,
  };
}

/** Guitar genre data stays unchanged. Bass mode swaps in bass tunings and bass-native lesson copy. */
export function genreForInstrument(genre: Genre, instrument: Instrument): Genre {
  if (instrument !== 'bass') return genre;
  const copy = BASS_GENRES[genre.id];
  if (!copy) return genre;
  return {
    ...genre,
    blurb: copy.blurb,
    tunings: copy.tunings,
    lessons: genre.lessons.map((lesson) => adaptLesson(lesson, copy.lessons[lesson.id])),
  };
}

export function genresForInstrument(genres: Genre[], instrument: Instrument): Genre[] {
  return genres.map((genre) => genreForInstrument(genre, instrument));
}

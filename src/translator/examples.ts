import bassGroove from './fixtures/bass-groove.txt?raw';
import carcassiXml from './fixtures/carcassi-op59-prelude-2.musicxml?raw';
import originalRiff from './fixtures/original-riff.musicxml?raw';
import sorXml from './fixtures/sor-op60-no1.musicxml?raw';

export interface TranslatorExample {
  id: string;
  label: string;
  detail: string;
  fileName: string;
  kind: 'musicxml' | 'ascii';
  data: string;
}

export const BASS_TRANSLATOR_EXAMPLES: TranslatorExample[] = [
  {
    id: 'bass-groove',
    label: 'Bass groove',
    detail: 'Original 8-bar funk-rock bass line — ASCII tab to bass clef',
    fileName: 'bass-groove.txt',
    kind: 'ascii',
    data: bassGroove,
  },
];

export const TRANSLATOR_EXAMPLES: TranslatorExample[] = [
  {
    id: 'sor',
    label: 'Sor Op. 60 No. 1',
    detail: 'Public-domain lesson — MusicXML to tab',
    fileName: 'sor-op60-no1.musicxml',
    kind: 'musicxml',
    data: sorXml,
  },
  {
    id: 'carcassi',
    label: 'Carcassi Prelude 2',
    detail: 'Public-domain arpeggio — MusicXML to tab',
    fileName: 'carcassi-op59-prelude-2.musicxml',
    kind: 'musicxml',
    data: carcassiXml,
  },
  {
    id: 'riff',
    label: 'Original riff',
    detail: 'Original 8-bar riff — MusicXML to tab',
    fileName: 'original-riff.musicxml',
    kind: 'musicxml',
    data: originalRiff,
  },
];

/** Shared note and sample types for the sampled guitar engine. */

export type GuitarToneId = 'nylon' | 'clean' | 'crunch';
export type SampleBankId = 'nylon' | 'electric' | 'bass';
export type GuitarColor = 'pluck' | 'harmonic' | 'damped' | 'ghost' | 'legato' | 'thud';

export interface GuitarNote {
  hz?: number;
  midi?: number;
  duration?: number;
  quarters?: number;
  time?: number;
  onset?: number;
  velocity?: number | string;
  string?: number;
  seed?: number;
  gain?: number;
  color?: string;
  dead?: boolean;
  techniques?: string[];
  harmonic_type?: string | null;
  tone?: string;
  strum?: string;
  chord?: boolean;
  slide_mode?: string;
  slide_direction?: string;
  slide_to_hz?: number;
  bend_amount?: number | null;
  trill_hz?: number;
  pick?: number;
}

export interface SampleZone {
  midi: number;
  file?: string;
  velocity?: string;
  rr?: number;
  bank?: string;
  buffer?: AudioBuffer;
}

export interface SampleBankManifest {
  format?: string;
  range?: { low: number; high: number };
  nylon?: { instrument?: string; zones: SampleZone[] };
  electric?: { instrument?: string; zones: SampleZone[] };
  bass?: { instrument?: string; zones: SampleZone[] };
  ir?: { cab?: string; room?: string };
}

export interface GuitarVoice {
  time: number;
  end: number;
  string: number;
  stopped?: boolean;
  parts?: GuitarVoice[];
  stop: (when: number) => void;
  choke: (when: number) => void;
}

export interface ToneChain {
  input: GainNode;
  output: AudioNode;
  limiter: DynamicsCompressorNode;
  tone: GuitarToneId;
}

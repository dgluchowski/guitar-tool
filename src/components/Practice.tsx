import Tuner from './Tuner';
import NoteTrainer from './NoteTrainer';
import EarTraining from './EarTraining';
import Metronome from './Metronome';
import type { PracticeTool } from '../utils/appState';
import type { Instrument } from '../utils/notes';

interface Props {
  tuning: string[];
  instrument?: Instrument;
  leftHanded: boolean;
  numFrets: number;
  tool: PracticeTool;
  onToolChange: (tool: PracticeTool) => void;
}

const TOOLS: { id: PracticeTool; label: string }[] = [
  { id: 'tuner', label: 'Tuner' },
  { id: 'trainer', label: 'Note Trainer' },
  { id: 'ear', label: 'Ear Training' },
  { id: 'metronome', label: 'Metronome' },
];

export function Practice({ tuning, instrument = 'guitar', leftHanded, numFrets, tool, onToolChange }: Props) {
  return (
    <div className="stack">
      <div className="seg" role="group" aria-label="Practice tool">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" onClick={() => onToolChange(t.id)} aria-pressed={tool === t.id}>
            {t.label}
          </button>
        ))}
      </div>

      {tool === 'tuner' && <Tuner tuning={tuning} />}
      {tool === 'trainer' && <NoteTrainer tuning={tuning} instrument={instrument} leftHanded={leftHanded} numFrets={numFrets} />}
      {tool === 'ear' && <EarTraining />}
      {tool === 'metronome' && <Metronome />}
    </div>
  );
}

export default Practice;

import { useEffect, useState } from 'react';
import { currentGuitarTone, guitarToneOptions, onGuitarToneChange, setGuitarTone } from '../audio/toneStore';
import type { GuitarToneId } from '../audio/types';

interface Props {
  hidden?: boolean;
}

/** Compact tone picker used wherever guitar playback happens. */
export function ToneSelect({ hidden = false }: Props) {
  const [tone, setTone] = useState<GuitarToneId>(() => currentGuitarTone());

  useEffect(() => onGuitarToneChange(setTone), []);

  if (hidden) return null;

  return (
    <label className="field-inline tone-select">
      Tone
      <select
        className="control"
        aria-label="Guitar tone"
        value={tone}
        onChange={(event) => setGuitarTone(event.target.value)}
      >
        {guitarToneOptions().map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default ToneSelect;

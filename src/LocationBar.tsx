import { useState, type FormEvent } from 'react';
import { searchScopes, searchTowns, type Database, type Location, type Scope } from './places';

interface Props {
  db: Database;
  location: Location | null;
  scope: Scope;
  onChange: (location: Location) => void;
  onScope: (scope: Scope) => void;
}

export function LocationBar({ db, location, scope, onChange, onScope }: Props) {
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const matches = searchTowns(db, text);
  const areas = searchScopes(db, text);
  const current =
    scope.kind === 'ghana' ? 'All of Ghana'
    : scope.kind === 'region' ? `All of ${scope.region} Region`
    : location ? `Near ${location.label}` : 'Town or region, like Osu or Volta';

  const chooseArea = (next: Scope) => {
    onScope(next);
    setText('');
    setMessage('');
  };

  const choose = (next: Location) => {
    onChange(next);
    setText('');
    setMessage('');
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const [area] = areas;
    const [best] = matches;
    if (area) chooseArea(area.scope);
    else if (best) choose(best);
    else if (text.trim()) setMessage('No town or region by that name. Try one nearby.');
  };

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setMessage('This browser can’t share a location. Type a town instead.');
      return;
    }
    setMessage('Finding you…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => choose({ label: 'My location', lat: coords.latitude, lon: coords.longitude }),
      () => setMessage('Couldn’t get your location. Type a town instead.'),
      { timeout: 10_000, maximumAge: 300_000 },
    );
  };

  return (
    <div className="location">
      <form onSubmit={submit} role="search">
        <input
          id="location-input"
          aria-label="Town, area or region in Ghana"
          autoComplete="off"
          placeholder={current}
          value={text}
          onChange={(event) => { setText(event.target.value); setMessage(''); }}
          onKeyDown={(event) => { if (event.key === 'Escape') setText(''); }}
        />
        <button className="button" type="submit">Set</button>
        <button className="button quiet" type="button" onClick={locate}>Use my location</button>
      </form>
      {message && <p className="location-message" role="status">{message}</p>}
      {matches.length + areas.length > 0 && (
        <ul className="matches" aria-label="Matching places">
          {areas.map(({ label, scope: next }) => (
            <li key={label}>
              <button type="button" onClick={() => chooseArea(next)}>{label}</button>
            </li>
          ))}
          {matches.map((match) => (
            <li key={`${match.lat},${match.lon}`}>
              <button type="button" onClick={() => choose(match)}>{match.label}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

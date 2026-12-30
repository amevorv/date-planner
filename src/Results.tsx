import { useMemo, useState, type FormEvent } from 'react';
import type { Idea } from './ideas';
import { formatDistance, PRICE_LABEL, PRICE_NAME, PRICES, RADII, today, type Plan, type SaveResult } from './lib';
import { messageOf } from './service';
import { SERVICE_URL } from './config';
import { ShareButton } from './ShareButton';
import { findPlaces, inScope, regionsOf, type Database, type Location, type Place, type Price, type Scope } from './places';

const PAGE = 20;

interface Props {
  db: Database;
  idea: Idea;
  location: Location | null;
  scope: Scope;
  onScope: (scope: Scope) => void;
  isGuest: boolean;
  onPlan: (plan: Plan) => Promise<SaveResult>;
}

const scopeValue = (scope: Scope) =>
  scope.kind === 'near' ? `near:${scope.km}` : scope.kind === 'region' ? `region:${scope.region}` : 'ghana';

function parseScope(value: string): Scope {
  const [kind, detail = ''] = value.split(':');
  if (kind === 'near') return { kind, km: Number(detail) };
  if (kind === 'region') return { kind, region: detail };
  return { kind: 'ghana' };
}

export function Results({ db, idea, location, scope, onScope, isGuest, onPlan }: Props) {
  const [prices, setPrices] = useState<Price[]>([]);
  const all = useMemo(() => findPlaces(db, idea, location), [db, idea, location]);
  const regions = useMemo(() => regionsOf(db), [db]);

  const toggle = (price: Price) =>
    setPrices((old) => (old.includes(price) ? old.filter((p) => p !== price) : [...old, price]));

  const priced = all.filter((p) => prices.length === 0 || prices.includes(p.price));
  const matching = priced.filter((p) => inScope(p, scope));
  const exact = matching.filter((p) => p.exact);
  const similar = matching.filter((p) => !p.exact);
  const closest = priced.find((p) => p.exact);
  const needsLocation = scope.kind === 'near' && !location;
  const listKey = `${location?.lat},${location?.lon},${scopeValue(scope)},${prices.join()}`;

  const showClosest = (place: Place) => {
    const km = place.distanceKm === null ? undefined : RADII.find((limit) => limit >= (place.distanceKm ?? 0));
    onScope(scope.kind === 'near' && km ? { kind: 'near', km } : { kind: 'region', region: place.region });
  };

  return (
    <section aria-labelledby="idea-title">
      <h2 id="idea-title">{idea.name}</h2>

      <div className="filters">
        <fieldset>
          <legend>Price</legend>
          {PRICES.map((price) => (
            <button key={price} type="button" className="chip" aria-pressed={prices.includes(price)}
              aria-label={PRICE_NAME[price]} title={PRICE_NAME[price]} onClick={() => toggle(price)}>
              {PRICE_LABEL[price]}
            </button>
          ))}
        </fieldset>
        <label>
          Where
          <select value={scopeValue(scope)} onChange={(event) => onScope(parseScope(event.target.value))}>
            <option value="ghana">All of Ghana</option>
            <optgroup label={location ? `Near ${location.label}` : 'Near a starting point'}>
              {RADII.map((km) => <option key={km} value={`near:${km}`}>Within {km} km</option>)}
            </optgroup>
            <optgroup label="Whole region">
              {regions.map((region) => <option key={region} value={`region:${region}`}>{region}</option>)}
            </optgroup>
          </select>
        </label>
      </div>

      {needsLocation ? (
        <div className="note">
          <p>Add a starting point to see what’s close, or look across the whole country.</p>
          <div className="note-actions">
            <button className="button" type="button" onClick={() => document.getElementById('location-input')?.focus()}>
              Enter a location
            </button>
            <button className="button" type="button" onClick={() => onScope({ kind: 'ghana' })}>All of Ghana</button>
          </div>
        </div>
      ) : (
        <>
          <p className="summary" role="status">
            {exact.length} {exact.length === 1 ? 'match' : 'matches'}
            {similar.length > 0 && ` and ${similar.length} similar`}, {location ? 'nearest first' : 'A to Z'}
          </p>

          {exact.length === 0 && (
            <div className="note">
              {closest ? (
                <>
                  <p>
                    {scope.kind === 'region' ? `None in ${scope.region}.` : 'None this close.'}{' '}
                    {closest.distanceKm === null ? 'There’s one elsewhere:' : 'The nearest is'} {closest.name}, {closest.area}
                    {closest.distanceKm !== null && `, ${formatDistance(closest.distanceKm)} away`}.
                  </p>
                  <button className="button" type="button" onClick={() => showClosest(closest)}>Show it</button>
                </>
              ) : (
                <p>
                  {prices.length > 0
                    ? 'Nothing at that price. Clear a price filter to see the rest.'
                    : 'We don’t have a confirmed place for this in Ghana yet.'}
                </p>
              )}
            </div>
          )}
          <PlaceList key={`exact${listKey}`} places={exact} idea={idea} isGuest={isGuest} onPlan={onPlan} />

          {similar.length > 0 && (
            <>
              <h3 className="group">Similar places</h3>
              <p className="group-note">These may not offer exactly this, so call or check first.</p>
              <PlaceList key={`similar${listKey}`} places={similar} idea={idea} isGuest={isGuest} onPlan={onPlan} />
            </>
          )}

          <p className="source">
            Prices are our estimate for this kind of place unless a note gives one. Places can close or move, so check before a long trip.
            Data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>,{' '}
            {new Date(`${db.date}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
          </p>
        </>
      )}
    </section>
  );
}

function PlaceList({ places, idea, isGuest, onPlan }: { places: Place[]; idea: Idea; isGuest: boolean; onPlan: (plan: Plan) => Promise<SaveResult> }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <ul className="places">
        {places.slice(0, shown).map((place) => <PlaceRow key={place.id} place={place} idea={idea} isGuest={isGuest} onPlan={onPlan} />)}
      </ul>
      {places.length > shown && (
        <button className="button" type="button" onClick={() => setShown(shown + PAGE)}>Show more</button>
      )}
    </>
  );
}

const SAVED_MESSAGE: Record<SaveResult, string> = {
  sent: 'Sent.',
  saved: 'Saved.',
  waiting: 'Saved on this device for now. It will upload when you’re back online.',
  device: 'Saved on this device only. Nobody else can see it.',
};

function PlaceRow({ place, idea, isGuest, onPlan }: { place: Place; idea: Idea; isGuest: boolean; onPlan: (plan: Plan) => Promise<SaveResult> }) {
  const [planning, setPlanning] = useState(false);
  const [saved, setSaved] = useState<{ result: SaveResult; plan: Plan } | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('19:00');

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    const plan: Plan = {
      id: `${Date.now()}-${place.id}`,
      ideaName: idea.name,
      placeName: place.name,
      address: place.area,
      mapsUrl: place.mapsUrl,
      date,
      time,
    };
    try {
      setSaved({ result: await onPlan(plan), plan });
      setPlanning(false);
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="place">
      <div className="place-main">
        <h3>{place.name}</h3>
        <p>
          {place.distanceKm !== null && `${formatDistance(place.distanceKm)}, `}
          {place.area}
        </p>
        {place.note && <p className="tip">{place.note}</p>}
      </div>
      <p className="price" title={PRICE_NAME[place.price]}>{PRICE_LABEL[place.price]}</p>
      <div className="place-actions">
        <button className="button" type="button" aria-expanded={planning} onClick={() => { setPlanning(!planning); setSaved(null); setProblem(''); }}>
          {isGuest ? 'Pick this' : 'Plan this'}
        </button>
        <a href={place.mapsUrl} target="_blank" rel="noreferrer">Map</a>
        {place.phone && <a href={`tel:${place.phone.replace(/[^\d+]/g, '')}`}>Call</a>}
        {place.website && <a href={place.website} target="_blank" rel="noreferrer">Website</a>}
      </div>
      <div role="status" className="saved-status">
        {saved && (
          <div className="saved">
            <p>{SAVED_MESSAGE[saved.result]} <a href="#/plans">See my dates</a></p>
            {saved.result === 'device' && (
              <div className="note-actions">
                {SERVICE_URL && <a className="button" href="#/join">Have a code? Send it</a>}
                <ShareButton plan={saved.plan} />
              </div>
            )}
          </div>
        )}
      </div>
      {planning && (
        <form className="plan-form" onSubmit={save}>
          <label>Day<input type="date" required min={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label>Time<input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></label>
          <button className="button solid" type="submit" disabled={busy}>
            {isGuest ? (busy ? 'Sending…' : 'Send date') : busy ? 'Saving…' : 'Save date'}
          </button>
          {problem && <p className="problem" role="alert">{problem}</p>}
        </form>
      )}
    </li>
  );
}

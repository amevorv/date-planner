import { SERVICE_URL } from './config';
import { today, type Plan } from './lib';
import type { useDates } from './useDates';

const when = (plan: Plan) =>
  new Date(`${plan.date}T${plan.time}`).toLocaleString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });

export function Plans({ dates }: { dates: ReturnType<typeof useDates> }) {
  const { plans, isGuest, signedIn, problem } = dates;
  const sorted = [...plans].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const groups = [
    { title: 'Coming up', items: sorted.filter((p) => p.date >= today()) },
    { title: 'Past', items: sorted.filter((p) => p.date < today()).reverse() },
  ].filter((group) => group.items.length > 0);

  return (
    <section>
      <h2>{isGuest ? 'Dates sent' : 'My dates'}</h2>
      {isGuest && <p className="lead">Changed your mind? Send another one.</p>}
      {SERVICE_URL && !isGuest && (
        <p className="lead">
          <a href="#/owner">{signedIn ? 'Access codes and sign out' : 'Sign in to see dates sent to you'}</a>
        </p>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {groups.length === 0 && <p className="note">No dates saved yet. Pick an idea, then choose “{isGuest ? 'Pick this' : 'Plan this'}” on a place.</p>}
      {groups.map((group) => (
        <div key={group.title}>
          <p className="summary">{group.title}</p>
          <ul className="places">
            {group.items.map((plan) => (
              <li className="place" key={plan.id}>
                <div className="place-main">
                  <h3>{plan.placeName}</h3>
                  <p>{plan.ideaName}{plan.address && `, ${plan.address}`}</p>
                  {plan.from && <p className="tip">Picked by {plan.from}</p>}
                  {signedIn && !plan.synced && <p>Only on this device until you’re back online</p>}
                </div>
                <p className="price">{when(plan)}</p>
                <div className="place-actions">
                  <a href={plan.mapsUrl} target="_blank" rel="noreferrer">Map</a>
                  {!isGuest && (
                    <button className="button quiet" type="button" aria-label={`Remove ${plan.placeName}`} onClick={() => void dates.removePlan(plan)}>Remove</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

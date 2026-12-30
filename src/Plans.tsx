import { today, type Plan } from './lib';

const when = (plan: Plan) =>
  new Date(`${plan.date}T${plan.time}`).toLocaleString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });

export function Plans({ plans, onRemove }: { plans: Plan[]; onRemove: (id: string) => void }) {
  const sorted = [...plans].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const groups = [
    { title: 'Coming up', items: sorted.filter((p) => p.date >= today()) },
    { title: 'Past', items: sorted.filter((p) => p.date < today()).reverse() },
  ].filter((group) => group.items.length > 0);

  return (
    <section>
      <h2>My dates</h2>
      {groups.length === 0 && <p className="note">No dates saved yet. Pick an idea, then choose “Plan this” on a place.</p>}
      {groups.map((group) => (
        <div key={group.title}>
          <p className="summary">{group.title}</p>
          <ul className="places">
            {group.items.map((plan) => (
              <li className="place" key={plan.id}>
                <div className="place-main">
                  <h3>{plan.placeName}</h3>
                  <p>{plan.ideaName}{plan.address && `, ${plan.address}`}</p>
                </div>
                <p className="price">{when(plan)}</p>
                <div className="place-actions">
                  <a href={plan.mapsUrl} target="_blank" rel="noreferrer">Map</a>
                  <button className="button quiet" type="button" aria-label={`Remove ${plan.placeName}`} onClick={() => onRemove(plan.id)}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

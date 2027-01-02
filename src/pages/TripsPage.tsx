import { Plane, Plus } from 'lucide-react';
import { useState } from 'react';
import { useBooks } from '../hooks/useBooks';
import { PageHeader, EmptyState } from '../ui/kit';
import { TripCard } from '../ui/TripCard';
import { TripForm } from '../ui/TripForm';
import { useUi } from '../state/ui';

export function TripsPage() {
  const books = useBooks();
  const openTrip = useUi((s) => s.openTrip);
  const [creating, setCreating] = useState(false);
  const trips = [...books.trips].filter((t) => !t.deletedAt).sort((a, b) => b.endDate.localeCompare(a.endDate));
  const add = (
    <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
      <Plus size={16} aria-hidden /> New trip
    </button>
  );
  return (
    <div className="space-y-5">
      <PageHeader title="Trips" subtitle="Group the spending of a trip or event" actions={add} />
      {trips.length === 0 ? (
        <EmptyState action={add}>
          <Plane className="mx-auto mb-2" aria-hidden /> No trips yet. Make one, then tag expenses to it. It only groups them, so your balances and budgets stay as they are.
        </EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {trips.map((t) => <TripCard key={t.id} trip={t} />)}
        </div>
      )}
      <TripForm open={creating} onClose={() => setCreating(false)} onSaved={(t) => openTrip(t.id)} />
    </div>
  );
}

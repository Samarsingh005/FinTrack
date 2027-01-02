import { isValidDate } from '../domain/dates';
import type { Paise } from '../domain/money';
import { isPaise } from '../domain/money';
import type { Trip } from '../domain/types';
import { ValidationError } from '../domain/validate';
import type { Repo } from './repo';

export interface TripInput {
  name: string;
  startDate: string;
  endDate: string;
  emoji?: string;
  budget?: Paise | null;
  notes?: string;
}

function check(input: TripInput): void {
  const issues: { field: string; message: string }[] = [];
  if (!input.name.trim()) issues.push({ field: 'name', message: 'Give the trip a name.' });
  if (!isValidDate(input.startDate)) issues.push({ field: 'startDate', message: 'Use a real start date.' });
  if (!isValidDate(input.endDate)) issues.push({ field: 'endDate', message: 'Use a real end date.' });
  else if (isValidDate(input.startDate) && input.endDate < input.startDate) issues.push({ field: 'endDate', message: 'The end date can’t be before the start date.' });
  if (input.budget != null && (!isPaise(input.budget) || input.budget <= 0)) issues.push({ field: 'budget', message: 'Enter a budget above zero, or leave it empty.' });
  if (issues.length > 0) throw new ValidationError(issues);
}

const fields = (input: TripInput) => ({
  name: input.name.trim(),
  startDate: input.startDate,
  endDate: input.endDate,
  emoji: input.emoji?.trim() || undefined,
  budget: input.budget ?? undefined,
  notes: input.notes?.trim() || undefined,
});

export async function createTrip(repo: Repo, input: TripInput): Promise<Trip> {
  check(input);
  return repo.createRecord<Trip>('trips', fields(input));
}

export async function editTrip(repo: Repo, id: string, input: TripInput): Promise<Trip> {
  check(input);
  return repo.saveRecord<Trip>('trips', id, fields(input));
}

/** Puts entries under a trip, or takes them out again when `tripId` is null. Only the label changes. */
export async function setTripFor(repo: Repo, entryIds: string[], tripId: string | null): Promise<void> {
  for (const id of entryIds) await repo.updateTransaction(id, { tripId: tripId ?? undefined });
}

/** Removes the trip. Its entries stay exactly as they were, just no longer grouped. */
export async function deleteTrip(repo: Repo, id: string): Promise<void> {
  const members = await repo.db.transactions.filter((t) => t.tripId === id && !t.deletedAt).toArray();
  await setTripFor(repo, members.map((t) => t.id), null);
  await repo.removeRecord('trips', id);
}

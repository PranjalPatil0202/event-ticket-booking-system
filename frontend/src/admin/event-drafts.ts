import type { EventInput } from "../api/contracts";
import { readTabData, removeTabData, writeTabData } from "../auth/tab-storage";

const draftKey = "eventora.event-drafts.v1";
const fieldNames = ["name", "eventCode", "category", "venue", "dateTime", "price", "availableSeats"] as const;
export type EventDraftValues = Record<keyof EventInput, string>;

export interface EventDraft {
  values: EventDraftValues;
  version?: string;
  timeZone: string;
  startInstant?: string;
}

interface DraftBucket {
  owner: string;
  entries: Record<string, unknown>;
}

function bucketFor(owner: string): DraftBucket {
  const saved = readTabData(draftKey) as Partial<DraftBucket> | null;
  if (saved?.owner === owner && saved.entries && typeof saved.entries === "object" && !Array.isArray(saved.entries)) {
    return { owner, entries: saved.entries };
  }
  return { owner, entries: {} };
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function readEventDraft(owner: string, scope: string): EventDraft | undefined {
  const { entries } = bucketFor(owner);
  if (!Object.hasOwn(entries, scope)) return;
  const draft = entries[scope] as Partial<EventDraft> | null;
  if (!draft?.values || !fieldNames.every((field) => typeof draft.values?.[field] === "string") ||
      typeof draft.timeZone !== "string" ||
      (scope !== "create" && !isTimestamp(draft.version)) ||
      (draft.startInstant !== undefined && !isTimestamp(draft.startInstant))) return;
  return draft as EventDraft;
}

export function readEventDraftValues(form: FormData): EventDraftValues {
  return Object.fromEntries(fieldNames.map((name) => [name, String(form.get(name) ?? "")])) as EventDraftValues;
}

export function saveEventDraft(owner: string, scope: string, draft: EventDraft) {
  const bucket = bucketFor(owner);
  writeTabData(draftKey, { owner, entries: { ...bucket.entries, [scope]: draft } });
}

export function removeEventDraft(owner: string, scope: string) {
  const bucket = bucketFor(owner);
  if (!Object.hasOwn(bucket.entries, scope)) return;
  delete bucket.entries[scope];
  if (Object.keys(bucket.entries).length === 0) removeTabData(draftKey);
  else writeTabData(draftKey, bucket);
}

export function clearEventDrafts() {
  removeTabData(draftKey);
}

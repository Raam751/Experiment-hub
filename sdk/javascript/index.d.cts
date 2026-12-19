export interface Options {
  baseUrl: string;
  apiKey?: string;
  timeoutMs?: number;
  retries?: number;
  fetch?: typeof globalThis.fetch;
}
export interface Attribution {
  readonly experimentId: number;
  readonly visitorId: string;
  readonly variantId: number;
}
export interface Assignment extends Attribution {
  readonly key: string;
  readonly isControl: boolean;
}
export interface Receipt {
  accepted: number;
  inserted: number;
  duplicates: number;
}
export interface Event {
  assignment: Attribution;
  type: 'exposure' | 'conversion';
}
export interface Client {
  assign(experimentId: number, visitorId: string): Promise<Assignment>;
  expose(assignment: Attribution): Promise<Receipt>;
  convert(assignment: Attribution): Promise<Receipt>;
  trackBatch(events: readonly Event[]): Promise<Receipt>;
}
export class ExperimentHubError extends Error {
  constructor(message: string, status?: number, retryable?: boolean);
  readonly status: number;
  readonly retryable: boolean;
}
export interface BrowserAssignment {
  readonly experimentId: number;
  readonly key: string;
  readonly reference: string;
}
export interface ExperimentSession {
  experimentHub?: Record<number, { assignment: Assignment; reference: string; exposed: boolean }>;
}
export interface SessionBridge {
  handle(session: ExperimentSession, visitorId: string, message: unknown): Promise<BrowserAssignment | Receipt>;
  convert(session: ExperimentSession, visitorId: string, experimentId: number): Promise<Receipt | null>;
}
export function createExperimentHub(options: Options): Client;
export function createSessionBridge(hub: Client, experiments: Record<number, readonly string[]>): SessionBridge;

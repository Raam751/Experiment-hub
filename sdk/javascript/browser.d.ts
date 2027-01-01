import type { BrowserAssignment, Receipt } from './index.cjs';
export type { BrowserAssignment, Receipt };
export interface BrowserOptions {
  endpoint?: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}
export function createBrowserClient(options?: BrowserOptions): {
  assign(experimentId: number): Promise<BrowserAssignment>;
  expose(assignment: BrowserAssignment): Promise<Receipt>;
};
export interface Experience {
  readonly key: string;
  shown(): Promise<boolean>;
  completed(): Promise<boolean>;
}
export function chooseExperience(options?: BrowserOptions): Promise<Experience | null>;

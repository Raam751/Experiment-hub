export interface WebOptions {
  baseUrl: string;
  apiKey: string;
  experimentId: number;
  keys: readonly string[];
  trafficPercent?: number;
  allowClientConversion?: boolean;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}
export function createWebHandler(options: WebOptions): (request: Request) => Promise<Response>;

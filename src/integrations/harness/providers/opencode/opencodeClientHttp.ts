/**
 * HTTP transport for the OpenCode v2 API: URL and header construction, JSON
 * encoding/decoding and error mapping. Everything else in the client speaks to
 * this module instead of to `harnessHttp` directly.
 */
import { harnessHttp } from "../../core/child";
import { asRecord } from "./opencodeProtocol";

export class OpenCodeHttpError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown, message: string) {
    super(message);
    this.name = status === 404 ? "NotFoundError" : "OpenCodeHttpError";
    this.status = status;
    this.body = body;
  }
}

export type OpenCodeRequestOptions = {
  body?: unknown;
  query?: Record<string, string>;
  timeoutMs?: number;
};

export class OpenCodeHttp {
  constructor(
    readonly baseUrl: string,
    private readonly currentDirectory: () => string,
  ) {}

  get directory(): string {
    return this.currentDirectory();
  }

  async request<T>(
    method: string,
    path: string,
    opts?: OpenCodeRequestOptions,
  ): Promise<T> {
    return unwrapData<T>(await this.requestJson(method, path, opts));
  }

  /** A request that keeps the top-level `data` envelope and its cursor. */
  async requestJson(
    method: string,
    path: string,
    opts?: OpenCodeRequestOptions,
  ): Promise<unknown> {
    const url = this.url(path, opts?.query);
    const hasBody = opts?.body !== undefined;
    const response = await harnessHttp({
      url,
      method,
      headers: this.headers(hasBody),
      body: hasBody ? JSON.stringify(opts?.body ?? {}) : undefined,
      timeoutMs: opts?.timeoutMs,
      opencodeAuth: true,
    });
    if (response.status === 204 || response.body.trim() === "") {
      if (response.status >= 400) {
        throw new OpenCodeHttpError(
          response.status,
          response.body,
          httpErrorMessage(response.status, response.body),
        );
      }
      return undefined;
    }
    const parsed = parseJson(response.body);
    if (response.status >= 400) {
      throw new OpenCodeHttpError(
        response.status,
        parsed,
        httpErrorMessage(response.status, response.body, parsed),
      );
    }
    return parsed;
  }

  url(path: string, query?: Record<string, string>): string {
    const url = new URL(path, `${this.baseUrl.replace(/\/$/, "")}/`);
    if (this.directory) {
      url.searchParams.set("directory", this.directory);
      // The v2 routes scope by `location[directory]`; plain `directory` is
      // only read by `/api/session` and is ignored everywhere else.
      url.searchParams.set("location[directory]", this.directory);
    }
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        url.searchParams.set(key, value);
      }
    }
    return url.toString();
  }

  headers(json = false): Record<string, string> {
    return {
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(this.directory
        ? { "x-opencode-directory": encodeURIComponent(this.directory) }
        : {}),
    };
  }

  path(path: string): string {
    return `/api${path}`;
  }
}

export function enc(value: string): string {
  return encodeURIComponent(value);
}

export function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

export function unwrapData<T>(value: unknown): T {
  const rec = asRecord(value);
  if (rec && "data" in rec && rec.data !== undefined) return rec.data as T;
  return value as T;
}

export function httpErrorMessage(
  status: number,
  raw: string,
  parsed: unknown = parseJson(raw),
): string {
  const rec = asRecord(parsed);
  const nested = asRecord(rec?.error) ?? asRecord(rec?.data);
  const message =
    (typeof rec?.message === "string" && rec.message.trim()) ||
    (typeof nested?.message === "string" && nested.message.trim()) ||
    raw.trim();
  return message || `OpenCode HTTP ${status}`;
}

import { afterEach, describe, expect, it, vi } from 'vitest';
// The mobile app's real API client (app/src/api/http.ts), not a copy.
import { createHttpApi } from '../../app/src/api/http';
import { ApiError, type UploadFile } from '../../app/src/api/types';

/**
 * Payment-proof upload transport in the mobile client. On a phone it goes through
 * XMLHttpRequest (expo/fetch rejects React Native's { uri, name, type } file parts);
 * where XMLHttpRequest does not exist (Node) it falls back to fetch. Neither path needs
 * a server, so both are driven with fakes here. The contract test covers the real round trip.
 */

const BASE = 'https://api.example.test';
const FILE: UploadFile = { uri: 'file:///tmp/pay.jpg', name: 'pay.jpg', type: 'image/jpeg' };
const SUMMARY = { id: 'p1', status: 'pending', createdAt: '2026-12-04T00:00:00.000Z' };

/** Records what the client does with an XMLHttpRequest; the test then plays the server's part. */
class FakeXhr {
  static last: FakeXhr;
  method = '';
  url = '';
  headers: Record<string, string> = {};
  timeout = 0;
  body: unknown;
  status = 0;
  responseText = '';
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;

  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  respond(status: number, body: unknown) {
    this.status = status;
    this.responseText = typeof body === 'string' ? body : JSON.stringify(body);
    this.onload?.();
  }
}

function memberClient(onUnauthorized = () => {}) {
  const api = createHttpApi(BASE, onUnauthorized);
  api.setToken('member-token');
  return api;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('uploadPaymentProof over XMLHttpRequest (the phone)', () => {
  it('posts the file as multipart field "file" with auth, Accept and a 60 s timeout', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const pending = memberClient().uploadPaymentProof(FILE);
    const xhr = FakeXhr.last;
    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe(`${BASE}/v1/me/payment-proofs`);
    expect(xhr.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer member-token' });
    expect(xhr.timeout).toBe(60_000);
    expect(xhr.body).toBeInstanceOf(FormData);
    expect((xhr.body as FormData).has('file')).toBe(true);

    xhr.respond(201, SUMMARY);
    await expect(pending).resolves.toEqual(SUMMARY);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("turns an error status into ApiError with the server's message", async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const pending = memberClient().uploadPaymentProof(FILE);
    FakeXhr.last.respond(413, { message: 'The screenshot must be 6 MB or smaller.' });
    await expect(pending).rejects.toMatchObject({
      name: 'ApiError', status: 413, network: false, message: 'The screenshot must be 6 MB or smaller.',
    });
  });

  it('signs the member out on 401', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const onUnauthorized = vi.fn();
    const pending = memberClient(onUnauthorized).uploadPaymentProof(FILE);
    FakeXhr.last.respond(401, { message: 'Please log in again.' });
    await expect(pending).rejects.toMatchObject({ status: 401, message: 'Please log in again.' });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('reports a non-JSON error page by its status', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const pending = memberClient().uploadPaymentProof(FILE);
    FakeXhr.last.respond(502, '<html>Bad Gateway</html>');
    await expect(pending).rejects.toMatchObject({ status: 502, message: 'Request failed (502)' });
  });

  it.each(['onerror', 'ontimeout'] as const)('%s is a network ApiError', async (event) => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const pending = memberClient().uploadPaymentProof(FILE);
    FakeXhr.last[event]?.();
    const err = await pending.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 0, network: true });
  });
});

describe('uploadPaymentProof over fetch (no XMLHttpRequest, e.g. Node)', () => {
  it('falls back to fetch with the same URL, headers and multipart body', async () => {
    vi.stubGlobal('XMLHttpRequest', undefined);
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify(SUMMARY), { status: 201 }));
    vi.stubGlobal('fetch', fetchSpy);

    await expect(memberClient().uploadPaymentProof(FILE)).resolves.toEqual(SUMMARY);
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/v1/me/payment-proofs`);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer member-token' });
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('keeps the 60 s upload timeout (not the 15 s one) and reports it as a network error', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('XMLHttpRequest', undefined);
    // A server that never answers: the request only ends when the client aborts it.
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))));

    let settled = false;
    const pending = memberClient().uploadPaymentProof(FILE).finally(() => (settled = true));
    pending.catch(() => {});

    await vi.advanceTimersByTimeAsync(15_000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(45_000);
    await expect(pending).rejects.toMatchObject({ name: 'ApiError', status: 0, network: true });
  });
});

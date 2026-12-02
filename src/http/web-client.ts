import type { WebCredentials } from '../config/store.js';
import { redactText } from '../cli/redact.js';
import { buildTransportRequest, executeRequest, type ChannelDefinition } from './client-core.js';
import { FetchTransport } from './fetch-transport.js';
import { HttpError, type RequestSpec, type Transport } from './types.js';

/** The private web app channel. Fixed at construction and never configurable. */
const WEB_CHANNEL: ChannelDefinition = Object.freeze({
  baseUrl: 'https://api.dida365.com/api/v2',
  basePath: '/api/v2',
  foreignPathPrefix: '/open/v1',
  name: 'web api',
});

/** The web app only answers session calls that look like a browser. */
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/**
 * Client for the private web channel. Requests carry the session cookie, CSRF
 * token and device id copied from the web app, never the OpenAPI bearer
 * token, and paths belonging to the official channel are refused up front.
 */
export class WebClient {
  private readonly credentials: WebCredentials;
  private readonly transport: Transport;
  private readonly debug?: (line: string) => void;

  constructor(
    credentials: WebCredentials,
    transport: Transport = new FetchTransport(),
    debug?: (line: string) => void,
  ) {
    if (
      credentials.t.length === 0 ||
      credentials.csrfToken.length === 0 ||
      credentials.device.length === 0
    ) {
      throw new HttpError('AUTH', 'web credentials are incomplete');
    }
    this.credentials = Object.freeze({
      t: credentials.t,
      csrfToken: credentials.csrfToken,
      device: credentials.device,
    });
    this.transport = transport;
    this.debug = debug;
    Object.freeze(this);
  }

  async request<T>(spec: RequestSpec): Promise<T> {
    const request = buildTransportRequest(WEB_CHANNEL, spec, {
      Accept: 'application/json',
      Cookie: `t=${this.credentials.t}; _csrf_token=${this.credentials.csrfToken}`,
      'X-Csrftoken': this.credentials.csrfToken,
      'x-device': this.credentials.device,
      'User-Agent': BROWSER_USER_AGENT,
    });

    this.debug?.(`${request.method} ${redactText(request.url)}`);
    return (await executeRequest(this.transport, request)) as T;
  }
}

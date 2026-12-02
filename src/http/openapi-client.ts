import { redactText } from '../cli/redact.js';
import { buildTransportRequest, executeRequest, type ChannelDefinition } from './client-core.js';
import { FetchTransport } from './fetch-transport.js';
import { HttpError, type RequestSpec, type Transport } from './types.js';

/** The official OpenAPI channel. Fixed at construction and never configurable. */
const OPEN_API_CHANNEL: ChannelDefinition = Object.freeze({
  baseUrl: 'https://api.dida365.com/open/v1',
  basePath: '/open/v1',
  foreignPathPrefix: '/api/v2',
  name: 'open api',
});

/**
 * Client for the official OpenAPI channel. Requests carry the personal access
 * token and nothing else: no cookie, CSRF token or device header ever leaves
 * this client, and paths belonging to the web channel are refused up front.
 */
export class OpenApiClient {
  private readonly authorization: string;
  private readonly transport: Transport;
  private readonly debug?: (line: string) => void;

  constructor(
    token: string,
    transport: Transport = new FetchTransport(),
    debug?: (line: string) => void,
  ) {
    if (token.length === 0) {
      throw new HttpError('AUTH', 'open api token is empty');
    }
    this.authorization = `Bearer ${token}`;
    this.transport = transport;
    this.debug = debug;
    Object.freeze(this);
  }

  async request<T>(spec: RequestSpec): Promise<T> {
    const request = buildTransportRequest(OPEN_API_CHANNEL, spec, {
      Accept: 'application/json',
      Authorization: this.authorization,
    });

    this.debug?.(`${request.method} ${redactText(request.url)}`);
    return (await executeRequest(this.transport, request)) as T;
  }
}

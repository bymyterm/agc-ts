import type { HttpClient } from '../http';

/** Common base for API-group resource classes. */
export abstract class BaseResource {
  constructor(protected readonly http: HttpClient) {}
}

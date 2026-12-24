import type { ObjectValue } from './openapi-operation.js';

type Paths = Readonly<Record<string, ObjectValue>>;

/**
 * What an application adds to the description of the API. The order of addresses is published, and
 * those of an application stand between those of the core, so it gives them in groups named after
 * the part of the core they follow. Every address needs its rights in `ApplicationOperations`.
 */
export interface ApplicationPaths {
  readonly afterReadiness: Paths;
  readonly afterDelegation: Paths;
  readonly afterOperations: Paths;
  readonly afterPlacement: Paths;
  readonly afterBackups: Paths;
  /** Methods the application adds to the core's address of a published file. */
  readonly publishedFile: ObjectValue;
  /** Parameters that reading the bytes of a published file takes after those of the core. */
  readonly contentParameters: readonly ObjectValue[];
}

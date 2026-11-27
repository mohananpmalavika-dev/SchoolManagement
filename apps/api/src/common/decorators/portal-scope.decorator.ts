import { SetMetadata } from '@nestjs/common';

export const PORTAL_SCOPE_KEY = 'portalScope';
export type PortalScope = 'school' | 'preview';

/** School controllers require a verified account and a matching school context.
 * Preview controllers are unavailable in production, regardless of their name. */
export const PortalScope = (scope: PortalScope) => SetMetadata(PORTAL_SCOPE_KEY, scope);

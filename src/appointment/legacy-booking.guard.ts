import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { Request } from 'express';

@Injectable()
export class LegacyBookingGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const tenantKeys = [
      'workspace',
      'workspaceId',
      'workspaceSlug',
      'tenant',
      'tenantId',
      'slug',
      'professionalId',
    ];
    const scoped =
      tenantKeys.some(
        (key) =>
          Object.prototype.hasOwnProperty.call(req.query || {}, key) ||
          Object.prototype.hasOwnProperty.call(req.body || {}, key),
      ) ||
      ['x-workspace-id', 'x-workspace-slug', 'x-tenant', 'x-tenant-id'].some(
        (key) => Object.prototype.hasOwnProperty.call(req.headers || {}, key),
      );
    if (process.env.LEGACY_BOOKING_ENABLED !== 'true' || scoped) {
      throw new ForbiddenException(
        'Agendamentos indisponíveis neste ambiente.',
      );
    }
    return true;
  }
}

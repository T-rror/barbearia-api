import { createHmac } from 'crypto';
import { jwtConstants } from './constants';
// Revokes all existing access tokens whenever the stored password changes.
export function passwordSessionKey(hash: string): string {
  if (!jwtConstants.secret) throw Error('JWT configuration missing');
  return createHmac('sha256', jwtConstants.secret)
    .update('password-session-v1:')
    .update(hash)
    .digest('hex');
}

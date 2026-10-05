export const OPERATOR_ISSUER = 'urn:answer-mystery:studio-gateway:production';
export const OPERATOR_STUDIO_ORIGIN = 'http://127.0.0.1:3001';
export const OPERATOR_GATEWAY_ORIGIN = 'http://127.0.0.1:3002';

export function operatorLoopbackAccess(values) {
  if (!values.STUDIO_OPERATOR_ACCESS) return false;
  if (
    values.STUDIO_OPERATOR_ACCESS !== 'SSH_LOOPBACK' ||
    values.NODE_ENV !== 'production' ||
    values.ANSWER_MYSTERY_ENV !== 'PRODUCTION' ||
    values.HOSTNAME !== '127.0.0.1' ||
    values.PORT !== '3001' ||
    values.ANSWER_MYSTERY_STUDIO_ORIGIN !== OPERATOR_STUDIO_ORIGIN ||
    values.STUDIO_IDENTITY_ISSUER !== OPERATOR_ISSUER ||
    values.STUDIO_IDENTITY_AUDIENCE !== OPERATOR_STUDIO_ORIGIN ||
    values.STUDIO_IDENTITY_LOGIN_URL !== OPERATOR_GATEWAY_ORIGIN + '/login' ||
    values.ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER !== 'signed_gateway' ||
    values.ANSWER_MYSTERY_STUDIO_MOCK_ADMIN !== 'false'
  )
    throw new Error('INVALID_SSH_OPERATOR_LOOPBACK_CONTRACT');
  return true;
}

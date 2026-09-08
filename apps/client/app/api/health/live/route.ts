import { jsonNoStore } from '../../../_server/route-support';

export function GET() {
  return jsonNoStore({
    status: 'live',
    service: 'answer-mystery-client',
  });
}

import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../_server/growth-http';
import { parseExactJsonObject } from '../../../_server/http';
import { routeErrorResponse } from '../../../_server/route-support';
export async function POST(request: NextRequest) {
  try {
    const { growth, owner } = await growthAuthority(request, true);
    const input = await parseExactJsonObject(request, ['name', 'requestId', 'worldSlug']);
    await growth.lifecycle.view(owner, input);
    return growthJson({ recorded: true });
  } catch (error) {
    return routeErrorResponse(error);
  }
}

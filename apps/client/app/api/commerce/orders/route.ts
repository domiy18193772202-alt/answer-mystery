import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../_server/growth-http';
import { parseExactJsonObject } from '../../../_server/http';
import { routeErrorResponse } from '../../../_server/route-support';
export async function POST(request: NextRequest) {
  try {
    const { growth, owner } = await growthAuthority(request, true);
    return growthJson(
      await growth.commerce.createOrder(
        owner,
        await parseExactJsonObject(request, ['productId', 'offerId', 'requestId']),
      ),
      201,
    );
  } catch (error) {
    return routeErrorResponse(error);
  }
}

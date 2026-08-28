import { GrowthApplicationError, type EntitlementType } from '@answer-mystery/domain/growth';
import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../_server/growth-http';
import { routeErrorResponse } from '../../_server/route-support';
export async function GET(request: NextRequest) {
  try {
    const { growth, owner } = await growthAuthority(request);
    const type = request.nextUrl.searchParams.get('type') ?? '';
    const resource = request.nextUrl.searchParams.get('resource') ?? '';
    if (
      !['TEST_ACCESS', 'REPORT_ACCESS', 'MEMBERSHIP', 'BUNDLE_ACCESS'].includes(type) ||
      !/^[A-Za-z0-9._:-]{1,128}$/.test(resource)
    )
      throw new GrowthApplicationError('VALIDATION');
    return growthJson(await growth.access.resolve(owner, type as EntitlementType, resource));
  } catch (error) {
    return routeErrorResponse(error);
  }
}

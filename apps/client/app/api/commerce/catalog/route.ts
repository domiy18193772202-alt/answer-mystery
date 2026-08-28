import { growthJson, requireGrowthRuntime } from '../../../_server/growth-http';
import { routeErrorResponse } from '../../../_server/route-support';
export async function GET() {
  try {
    return growthJson(await requireGrowthRuntime().growth.commerce.catalog());
  } catch (error) {
    return routeErrorResponse(error);
  }
}

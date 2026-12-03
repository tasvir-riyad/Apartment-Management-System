import { NextResponse } from 'next/server';
import { requireAdminSession, handleApiAuthError } from '@/lib/auth';
import { calculateAllFlatBalances } from '@/lib/billing';

export async function GET() {
  try {
    await requireAdminSession();

    const flatSummaries = await calculateAllFlatBalances();

    // Aggregate statistics (only occupied rentable units count toward expected monthly rent)
    let totalExpectedMonthly = 0;
    let totalExpectedBaseRentOnly = 0;
    let totalFullCapacityMonthly = 0;
    let totalDueOverall = 0;
    let totalPaidOverall = 0;
    let flatsOverThresholdCount = 0;

    for (const s of flatSummaries) {
      if (s.type !== 'OWNER') {
        totalFullCapacityMonthly += s.baseRent + s.liftFee;
        if (s.isOccupied) {
          totalExpectedMonthly += s.baseRent + s.liftFee;
          totalExpectedBaseRentOnly += s.baseRent;
        }
      }
      totalDueOverall += s.totalDue;
      totalPaidOverall += s.totalPaid;
      if (s.isOverdueThreshold) {
        flatsOverThresholdCount++;
      }
    }

    return NextResponse.json({
      success: true,
      summary: {
        totalExpectedMonthly,
        totalExpectedBaseRentOnly,
        totalFullCapacityMonthly,
        totalDueOverall,
        totalPaidOverall,
        flatsOverThresholdCount,
        threshold: 30000,
      },
      flats: flatSummaries,
    });
  } catch (error: unknown) {
    return handleApiAuthError(error);
  }
}

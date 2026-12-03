import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession } from '@/lib/auth';
import { calculateAllFlatBalances } from '@/lib/billing';
import { getBootstrapCache, setBootstrapCache, invalidateBootstrapCache } from '@/lib/cache';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const session = await requireAdminSession();

    const { searchParams } = new URL(req.url);
    const forceRefresh = searchParams.get('refresh') === 'true';

    if (!forceRefresh) {
      const cached = getBootstrapCache();
      if (cached) {
        return NextResponse.json({
          ...cached,
          user: {
            id: session.userId,
            username: session.username,
            email: session.email,
            role: session.role,
            flatId: session.flatId,
            flatCode: session.flatCode,
          },
          fromCache: true,
        });
      }
    } else {
      invalidateBootstrapCache();
    }

    const DOC_METADATA_SELECT = {
      id: true,
      tenantId: true,
      flatId: true,
      type: true,
      fileUrl: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      reviewNote: true,
      uploadedAt: true,
    } as const;

    // Fetch all administrative datasets concurrently in one roundtrip
    const [floors, flatSummaries, payments, tenants] = await Promise.all([
      // 1. Floors & Flats (Level 1 to Level 8 ascending)
      prisma.floor.findMany({
        orderBy: { level: 'asc' },
        include: {
          flats: {
            orderBy: { code: 'asc' },
            include: {
              leases: {
                where: {
                  status: 'ACTIVE',
                  tenant: { isActive: true },
                },
                include: { tenant: true },
              },
              documents: {
                orderBy: { uploadedAt: 'desc' },
                select: DOC_METADATA_SELECT,
              },
            },
          },
        },
      }),

      // 2. High-speed Dues & Ledger Balance
      calculateAllFlatBalances(),

      // 3. Payments ledger (full history for Rent Details & receipts)
      prisma.payment.findMany({
        where: { isDeleted: false },
        orderBy: [{ month: 'desc' }, { paidOn: 'desc' }],
        take: 500,
        include: {
          flat: {
            include: {
              leases: {
                where: { status: 'ACTIVE' },
                include: { tenant: true },
              },
            },
          },
          receivedByUser: {
            select: { username: true, email: true },
          },
        },
      }),

      // 4. Tenants directory
      prisma.tenant.findMany({
        orderBy: { moveInDate: 'desc' },
        include: {
          flat: {
            include: { floor: true },
          },
          leases: {
            where: { status: 'ACTIVE' },
          },
          documents: {
            orderBy: { uploadedAt: 'desc' },
            select: DOC_METADATA_SELECT,
          },
        },
      }),
    ]);

    // Aggregate statistics for dues summary (only occupied rentable units count toward expected monthly rent)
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

    const responseData = {
      success: true,
      floors,
      duesData: {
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
      },
      payments,
      tenants,
    };

    setBootstrapCache(responseData);

    return NextResponse.json({
      ...responseData,
      user: {
        id: session.userId,
        username: session.username,
        email: session.email,
        role: session.role,
        flatId: session.flatId,
        flatCode: session.flatCode,
      },
    });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession, handleApiAuthError } from '@/lib/auth';
import { invalidateBootstrapCache } from '@/lib/cache';

export async function GET() {
  try {
    const floors = await prisma.floor.findMany({
      orderBy: { level: 'asc' }, // Bottom to top (Level 1 Ground Floor to Level 8 Rooftop)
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
          },
        },
      },
    });

    return NextResponse.json({ success: true, floors });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await requireAdminSession();
    const body = await req.json();
    const {
      id,
      baseRent,
      liftFee,
      currentBill,
      parkingCharge,
      manualDue,
      pendingDueAlert,
      pendingDueNote,
      bedrooms,
      bathrooms,
      status,
      notes,
    } = body;

    if (!id) {
      return NextResponse.json({ error: 'Flat ID is required' }, { status: 400 });
    }

    const updated = await prisma.flat.update({
      where: { id },
      data: {
        ...(baseRent !== undefined && { baseRent: Math.max(0, Number(baseRent)) }),
        ...(liftFee !== undefined && { liftFee: Math.max(0, Number(liftFee)) }),
        ...(currentBill !== undefined && { currentBill: Math.max(0, Number(currentBill)) }),
        ...(parkingCharge !== undefined && { parkingCharge: Math.max(0, Number(parkingCharge)) }),
        ...(manualDue !== undefined && { manualDue: Math.max(0, Number(manualDue)) }),
        ...(pendingDueAlert !== undefined && { pendingDueAlert: Math.max(0, Number(pendingDueAlert)) }),
        ...(pendingDueNote !== undefined && { pendingDueNote }),
        ...(bedrooms !== undefined && { bedrooms: Number(bedrooms) }),
        ...(bathrooms !== undefined && { bathrooms: Number(bathrooms) }),
        ...(status && { status }),
        ...(notes !== undefined && { notes }),
      },
    });

    // If base rent changed, update active lease as well
    if (baseRent !== undefined) {
      await prisma.lease.updateMany({
        where: { flatId: id, status: 'ACTIVE' },
        data: { monthlyRent: Math.max(0, Number(baseRent)) },
      });
    }

    // If lift fee changed, update active lease as well
    if (liftFee !== undefined) {
      await prisma.lease.updateMany({
        where: { flatId: id, status: 'ACTIVE' },
        data: { monthlyLiftFee: Math.max(0, Number(liftFee)) },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: session.userId,
        action: 'UPDATE_FLAT',
        entity: 'FLAT',
        entityId: id,
        details: JSON.stringify({
          baseRent,
          liftFee,
          currentBill,
          parkingCharge,
          manualDue,
          status,
        }),
      },
    });

    invalidateBootstrapCache();
    return NextResponse.json({ success: true, flat: updated });
  } catch (error: unknown) {
    return handleApiAuthError(error);
  }
}

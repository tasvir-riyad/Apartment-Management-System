import { NextResponse } from 'next/server';
import { requireAdminSession, handleApiAuthError } from '@/lib/auth';
import { updateFlatLiftFee } from '@/lib/billing';
import { invalidateBootstrapCache } from '@/lib/cache';

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession();
    const { id } = await params;
    const body = await req.json();
    const { liftFee } = body;

    if (liftFee === undefined || liftFee === null || isNaN(Number(liftFee)) || Number(liftFee) < 0) {
      return NextResponse.json({ error: 'Valid non-negative lift fee amount is required' }, { status: 400 });
    }

    const updated = await updateFlatLiftFee(id, Number(liftFee), session.userId);

    invalidateBootstrapCache();
    return NextResponse.json({
      success: true,
      message: `Lift fee for flat ${updated.code} set to ৳${updated.liftFee}`,
      flat: updated,
    });
  } catch (error: unknown) {
    return handleApiAuthError(error);
  }
}

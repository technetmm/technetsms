import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/auth";
import { TransferService } from "@/lib/modules/transfers/services/transfer.service";
import { rejectTransferSchema } from "@/lib/modules/transfers/transfer.validation";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await getServerAuth();
    if (!auth?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    
    const tenantId = auth.user.schoolId;
    if (!tenantId) return NextResponse.json({ error: "No active school" }, { status: 400 });

    const body = await req.json();
    const data = rejectTransferSchema.parse(body);

    const transfer = await TransferService.rejectTransfer(tenantId, id, data);
    return NextResponse.json(transfer);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/auth";
import { TransferService } from "@/lib/modules/transfers/services/transfer.service";
import { createTransferSchema } from "@/lib/modules/transfers/transfer.validation";

export async function POST(req: NextRequest) {
  try {
    const auth = await getServerAuth();
    if (!auth?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    
    const tenantId = auth.user.schoolId;
    if (!tenantId) return NextResponse.json({ error: "No active school" }, { status: 400 });

    const body = await req.json();
    const data = createTransferSchema.parse(body);

    const transfer = await TransferService.createTransferRequest(tenantId, data, auth.user.id);
    return NextResponse.json(transfer, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}

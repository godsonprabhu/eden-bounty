import { requirePortalUser } from "@/lib/portal-auth";
import { createInvestorDocumentDownloadResponse } from "@/lib/investor-document-download";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  return createInvestorDocumentDownloadResponse(
    auth.user,
    "investor_kit_documents",
    "investor_kit_document",
    id,
    true,
  );
}

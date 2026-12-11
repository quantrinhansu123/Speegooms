import { notFound } from "next/navigation";
import { WithParams } from "@/components/shared/with-params";
import { HrmFrame } from "@/features/hcns/hrm-frame";
import { hrmPageBySlug } from "@/config/hrm-pages";

export default function Page({ params }: { params: Promise<{ page: string }> }) {
  return <WithParams params={params}>{({ page }) => {
    const found = hrmPageBySlug(page);
    if (!found) notFound();
    return <HrmFrame path={found.path} title={found.title} />;
  }}</WithParams>;
}

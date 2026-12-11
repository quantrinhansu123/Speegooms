import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";

const HRM_URL = "https://hrmspeego.vercel.app/";

/** Menu Hành chính nhân sự mở HRM ở tab mới; trang này chỉ còn lối vào khi truy cập thẳng /hcns. */
export default function Page() {
  return (
    <PageHeader
      title="Hành chính nhân sự"
      description="HRM chạy ở tab riêng. Đăng nhập bằng tài khoản HRM của anh/chị."
      actions={<a href={HRM_URL} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}><ExternalLink aria-hidden /> Mở HRM</a>}
    />
  );
}

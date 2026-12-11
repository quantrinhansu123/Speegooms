import { redirect } from "next/navigation";
import { hrmPages } from "@/config/hrm-pages";

/** Menu Hành chính nhân sự có menu con; vào thẳng /hcns thì mở trang đầu tiên. */
export default function Page() {
  redirect(`/hcns/${hrmPages[0].slug}`);
}

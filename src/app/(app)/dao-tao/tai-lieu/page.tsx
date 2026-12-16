import type { Metadata } from "next";
import { TrainingView } from "@/features/training/training-view";

export const metadata: Metadata = { title: "Đào tạo" };

export const instant = false;

export default function Page() {
  return <TrainingView kind="documents" />;
}

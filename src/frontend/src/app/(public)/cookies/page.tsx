import type { Metadata } from "next";
import { CookiePolicyView } from "../../../features/legal/CookiePolicyView";

export const metadata: Metadata = {
  title: "Polityka cookies – gooo",
  description: "Co zapisujemy na Twoim urządzeniu i po co.",
};

export default function Page() {
  return <CookiePolicyView />;
}

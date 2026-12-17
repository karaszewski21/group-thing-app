import type { Metadata } from "next";
import { TermsOfServiceView } from "../../../features/legal/TermsOfServiceView";

export const metadata: Metadata = {
  title: "Regulamin – gooo",
  description: "Zasady korzystania z gooo.",
};

export default function Page() {
  return <TermsOfServiceView />;
}

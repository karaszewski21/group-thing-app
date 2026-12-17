import type { Metadata } from "next";
import { HelpView } from "../../../features/legal/HelpView";

export const metadata: Metadata = {
  title: "Pomoc – gooo",
  description: "Najczęstsze pytania o gooo i odpowiedzi.",
};

export default function Page() {
  return <HelpView />;
}

import type { Metadata } from "next";
import { PrivacyView } from "../../../features/privacy/PrivacyView";

export const metadata: Metadata = {
  title: "Polityka prywatności – gooo",
  description: "Jakie dane zbieramy, po co i jak długo je trzymamy.",
};

export default function Page() {
  return <PrivacyView />;
}

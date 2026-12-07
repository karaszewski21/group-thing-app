import { redirect } from "next/navigation";
import { designPath } from "../../../../routing/paths";

type Props = { params: Promise<{ slug: string }> };

/** `/:slug/appearance`, the old "Wygląd strony" address: the owner now
 * edits on the page itself, so it opens the page with "Zmień design". */
export default async function Page({ params }: Props) {
  const { slug } = await params;
  redirect(designPath(slug));
}

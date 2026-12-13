import Image from "next/image";
import { Link } from "../../routing/navigation";

/** The Gooo mark and name at the top of the admin menu. The logo has a white
 * background, so it sits on a white tile over the dark menu. Leads back to
 * the public Start. */
export function AdminBrand({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      to="/"
      onClick={onClick}
      aria-label="Gooo — Start"
      className="flex items-center gap-2.5 rounded-xl no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      <span className="flex flex-none rounded-xl bg-white p-[3px]">
        <Image src="/assets/logo-gooo-96.webp" alt="" width={32} height={32} priority />
      </span>
      <span className="flex flex-col leading-[1.1]">
        <span className="font-serif text-lg font-extrabold text-white">Gooo</span>
        <span className="text-[11px] font-extrabold tracking-[0.08em] text-[#9ccbb2] uppercase">Panel admina</span>
      </span>
    </Link>
  );
}

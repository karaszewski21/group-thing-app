import Image from "next/image";
import { Link } from "../../routing/navigation";
import { authPath } from "../../auth/authPaths";
import { HomeFeed } from "../home/HomeFeed";

/** The hero photo: on a phone at its own proportions, full card width; from
 * `md` on the right of the card. */
function HeroPhoto() {
  return (
    <Image
      src="/assets/gooo-banner-pokoj-dzieciecy.webp"
      alt=""
      width={1672}
      height={941}
      sizes="(min-width: 768px) 60vw, 100vw"
      quality={90}
      priority
      className="relative block h-auto w-full md:absolute md:inset-y-0 md:right-0 md:left-auto md:h-full md:w-[58%] md:object-cover md:object-[50%_30%]"
    />
  );
}

function Hero() {
  return (
    <section className="relative flex flex-col overflow-hidden rounded-[28px] bg-primary text-on-primary md:min-h-95 md:justify-center md:rounded-4xl md:px-12">
      <HeroPhoto />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-t from-primary from-50% via-primary/60 via-58% to-primary/0 to-70% md:bg-linear-to-r md:from-55% md:via-65% md:to-78% lg:from-44% lg:via-51% lg:to-58%"
      />
      <div className="relative -mt-24 px-5 pb-5.5 md:mt-0 md:w-1/2 md:px-0 md:pb-0 lg:w-105">
        <h1 className="font-serif text-[29px] leading-[1.06] font-extrabold tracking-tight md:text-[34px] lg:text-[42px] md:leading-[1.04]">
          Rzeczy i spotkania w jednym miejscu
        </h1>
        <p className="mt-2.5 text-[15px] leading-snug opacity-95 md:mt-3 lg:text-[17px]">
          Oddawaj i zamieniaj rzeczy z okolicy. Zapisuj się na zajęcia i
          umawiaj, kto co przyniesie.
        </p>
        <div className="mt-4.5 flex flex-wrap gap-2 md:mt-6 md:gap-2.5">
          <Link
            to={authPath("register")}
            className="flex min-h-12 items-center rounded-full bg-paper px-5 text-[15px] font-extrabold text-primary-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper md:min-h-13 md:px-6.5 md:text-base"
          >
            Załóż konto
          </Link>
          <Link
            to="/login"
            className="flex min-h-12 items-center rounded-full border-[1.5px] border-on-primary/60 px-5 text-[15px] font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper md:min-h-13 md:px-6.5 md:text-base"
          >
            Mam już konto
          </Link>
        </div>
      </div>
    </section>
  );
}

/** The public home page at "/" for visitors who are not logged in: the hero
 * with sign-up, then the feed a logged-in visitor gets on Start (`HomeFeed`). */
export function LandingPage() {
  return (
    <div className="flex-1 bg-cream font-sans text-ink">
      <div className="mx-auto flex w-full max-w-300 flex-col gap-7 px-4 pt-4 pb-12 md:gap-10 md:px-6 md:pt-7">
        <Hero />
        <HomeFeed />
      </div>
    </div>
  );
}

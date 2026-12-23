import Image from "next/image";
import { Link } from "../../routing/navigation";
import { authPath } from "../../auth/authPaths";
import { ABOUT_POINTS_PATH } from "../../routing/paths";
import { HomeFeed } from "../home/HomeFeed";

/** The hero photo: on a phone at its own proportions, full card width; from
 * `lg` on the right of the card, where it is wide enough to show all four
 * bubbles of the banner. */
function HeroPhoto() {
  return (
    <Image
      src="/assets/banner-zbieraj-punkty.webp"
      alt=""
      width={1672}
      height={941}
      sizes="(min-width: 1024px) 60vw, 100vw"
      quality={90}
      priority
      className="relative block h-auto w-full lg:absolute lg:inset-y-0 lg:right-0 lg:left-auto lg:h-full lg:w-[58%] lg:object-cover lg:object-[85%_30%]"
    />
  );
}

function Hero() {
  return (
    <section className="relative flex flex-col overflow-hidden rounded-[28px] bg-primary text-on-primary md:rounded-4xl lg:min-h-95 lg:justify-center lg:px-12">
      <HeroPhoto />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-t from-primary from-50% via-primary/60 via-58% to-primary/0 to-70% lg:bg-linear-to-r lg:from-40% lg:via-43% lg:to-46%"
      />
      <div className="relative -mt-24 px-5 pb-5.5 md:px-8 md:pb-8 lg:mt-0 lg:w-90 lg:px-0 lg:pb-0">
        <h1 className="font-serif text-[29px] max-md:[text-shadow:0_1px_2px_rgb(12_34_26/0.6),0_2px_14px_rgb(12_34_26/0.85)] leading-[1.06] font-extrabold tracking-tight md:text-[34px] lg:text-[42px] md:leading-[1.04]">
          Rzeczy i spotkania w jednym miejscu
        </h1>
        <p className="mt-2.5 text-[15px] leading-snug opacity-95 md:mt-3 lg:text-[17px]">
          Oddawaj i zamieniaj rzeczy z okolicy, zapisuj się na zajęcia — i zbieraj za to punkty.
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
        <Link
          to={ABOUT_POINTS_PATH}
          className="mt-2.5 flex min-h-11 w-fit items-center gap-2 rounded-full bg-on-primary/16 py-1.5 pr-3.5 pl-1.5 text-[14px] font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper md:mt-3"
        >
          <span aria-hidden="true" className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-paper text-[#b5521d]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
              <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
            </svg>
          </span>
          Jak działają punkty?
        </Link>
      </div>
    </section>
  );
}

/** The public home page at "/" for visitors who are not logged in: the hero
 * with sign-up and a link to the points explainer, then the feed a logged-in visitor gets on Start (`HomeFeed`). */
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

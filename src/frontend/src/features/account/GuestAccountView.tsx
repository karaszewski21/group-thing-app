import Image from "next/image";
import { authPath } from "../../auth/authPaths";
import { Link } from "../../routing/navigation";
import { AccountInfoSection } from "./AccountInfoSection";
import { FOCUS_RING } from "./accountPageStyles";

const ACTION = `flex min-h-[50px] flex-1 items-center justify-center whitespace-nowrap rounded-full px-4 text-base font-extrabold hover:brightness-95 ${FOCUS_RING}`;

/** Konto for a visitor without a session: a welcome box over the teddy-bear
 * photo with the login and sign-up links, then the Informacje section. On a
 * wide container the box turns into a banner with the text on the left.
 * Makes no API calls. */
export function GuestAccountView() {
  return (
    <div className="@container mx-auto w-full max-w-[1120px]">
      <h1 className="sr-only">Konto</h1>
      <div className="flex flex-col gap-6 @2xl:gap-8">
        <section
          aria-labelledby="konto-witaj"
          className="relative h-[480px] overflow-hidden rounded-[28px] bg-[#E7D9C4] @2xl:h-[400px] @2xl:rounded-[32px]"
        >
          <Image
            src="/assets/gooo-witaj-obraz.webp"
            alt=""
            fill
            priority
            sizes="(min-width: 1160px) 1120px, 100vw"
            className="object-cover object-[64%_22%] @2xl:object-[70%_40%]"
          />
          {/* Dark only under the text, so the bear stays bright and the white text reads. */}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-linear-to-t from-[#0c221a]/92 from-0% via-[#0c221a]/85 via-45% to-[#0c221a]/0 to-72% @2xl:bg-linear-to-r @2xl:from-[#0c221a]/90 @2xl:via-[#0c221a]/72 @2xl:via-34% @2xl:to-60%"
          />
          <div className="absolute inset-x-5 bottom-5 flex flex-col gap-2.5 @2xl:inset-y-0 @2xl:right-auto @2xl:left-14 @2xl:w-[440px] @2xl:justify-center @2xl:gap-3.5">
            <span className="self-start rounded-full bg-[#ffe3cf] px-[11px] py-[5px] text-[12.5px] font-extrabold text-[#8a3704]">
              Nie masz jeszcze konta?
            </span>
            <h2 id="konto-witaj" className="font-serif text-[32px] leading-[1.05] font-extrabold text-white @2xl:text-[44px]">
              Witaj w Gooo!
            </h2>
            <p className="text-[15px] leading-[1.45] text-white @2xl:text-[17px]">
              Oddawaj, wymieniaj i odbieraj rzeczy od innych. Zapisuj się na spotkania i pisz do innych rodziców.
            </p>
            <div className="mt-1 flex gap-2.5">
              <Link to={authPath("login")} className={`${ACTION} bg-primary text-on-primary`}>
                Zaloguj się
              </Link>
              <Link to={authPath("register")} className={`${ACTION} bg-paper text-ink`}>
                Załóż konto
              </Link>
            </div>
          </div>
        </section>
        <div className="@2xl:max-w-[560px]">
          <AccountInfoSection />
        </div>
      </div>
    </div>
  );
}

"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { authPath } from "../../auth/authPaths";
import { useAuth } from "../../auth/AuthContext";
import { Link } from "../../routing/navigation";
import { ABOUT_POINTS_PATH, viewPath } from "../../routing/paths";
import { MyPointsSection } from "./MyPointsSection";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const H2 = "m-0 font-serif text-[22px] leading-[1.2] font-extrabold text-ink @3xl:text-[28px]";
const COUNTER_CARD = "flex flex-col gap-3 rounded-[24px] p-5 @3xl:p-7";
const CHIP = "inline-block rounded-[10px] px-[9px] py-1 text-[13px] leading-[1.3] font-extrabold @3xl:whitespace-nowrap";
const PLUS = `${CHIP} bg-primary-soft text-[#0b5a47]`;
const MINUS = `${CHIP} bg-[#ffe3cf] text-[#8a3704]`;
const ACTION = `flex min-h-12 items-center justify-center whitespace-nowrap rounded-full px-[22px] text-[15px] font-extrabold ${FOCUS_RING}`;

interface Row {
  action: string;
  hint?: string;
  points: string;
  spends?: boolean;
  reputation?: string;
}

const ROWS: Row[] = [
  { action: "Oddajesz coś za darmo", points: "+ punkty", reputation: "+ tyle samo" },
  { action: "Wymieniasz się", points: "+ obie strony" },
  { action: "Oddajesz to, czego ktoś szuka", hint: "rzecz z jego listy „Szukam”", points: "+ premia" },
  { action: "Przychodzisz na spotkanie", hint: "z plakietką „+pkt”", points: "+ za obecność" },
  { action: "Sprzedajesz rzecz za punkty", points: "+ cena" },
  { action: "Odbierasz rzecz za punkty", points: "− cena", spends: true },
];

const STEPS = [
  { title: "Znajdź rzecz „Za punkty”", text: "W wyszukiwarce wybierz filtr „Za punkty”. Cenę ustala właściciel rzeczy." },
  { title: "Zarezerwuj", text: "Punkty zostają zablokowane. Na koncie widzisz je jako „zablokowane”." },
  {
    title: "Odbierz i potwierdź",
    text: "Po potwierdzeniu punkty trafiają do właściciela. Gdy rezerwacja się anuluje, wracają do Ciebie.",
  },
];

/** Points and reputation (/about/points), for everyone: two separate
 * counters, what changes which, how points are spent and when none are
 * awarded. A logged-in visitor gets their own points and history on top in
 * place of the banner (`MyPointsSection`; `/points` redirects here). The
 * rules use no configured numbers, since the admin can change every one of
 * them. */
export function AboutPointsView() {
  const isLoggedIn = useAuth().token !== null;

  return (
    <article className="@container mx-auto w-full max-w-[1040px] px-4 pt-4 pb-10 font-sans text-ink @3xl:px-10 @3xl:pt-8 @3xl:pb-14">
      <div className="flex flex-col gap-6 @3xl:gap-10">
        <header
          className={`flex flex-col gap-3.5 ${isLoggedIn ? "" : "@3xl:grid @3xl:grid-cols-[1fr_460px] @3xl:items-center @3xl:gap-10"}`}
        >
          {!isLoggedIn && (
            <Image
              src="/assets/banner-zbieraj-punkty.webp"
              alt=""
              width={1672}
              height={941}
              priority
              sizes="(min-width: 768px) 460px, 100vw"
              className="h-auto w-full rounded-[22px] @3xl:order-2 @3xl:rounded-[28px]"
            />
          )}
          <div className="flex flex-col gap-2.5">
            <h1 className="m-0 font-serif text-[30px] leading-[1.08] font-extrabold @3xl:text-[46px]">Punkty i reputacja</h1>
          </div>
        </header>

        {isLoggedIn && <MyPointsSection />}

        <section aria-label="Dwa liczniki" className="grid grid-cols-1 gap-3 @3xl:grid-cols-2 @3xl:gap-5">
          <CounterCard
            id="about-points-points"
            title="Punkty"
            tag="Do wydania"
            text="Nagroda za to, że rzeczy krążą dalej, zamiast leżeć w szafie. Wydajesz je na rzeczy oznaczone „Za punkty”."
            className="bg-[#fff1e6]"
            iconClassName="bg-[#b5521d]"
            markClassName="text-[#8a3704]"
            icon={<StarIcon />}
            facts={[
              ["+", "Rosną, gdy oddajesz, wymieniasz się, przychodzisz na spotkania i sprzedajesz za punkty"],
              ["−", "Maleją, gdy odbierasz rzecz za punkty"],
              ["•", "Widzisz je tylko Ty"],
            ]}
          />
          <CounterCard
            id="about-points-reputation"
            title="Reputacja"
            tag="Nie do wydania"
            text="Licznik Twojej hojności. Rośnie tylko wtedy, gdy oddajesz coś za darmo."
            className="bg-primary-soft"
            iconClassName="bg-primary-fg"
            markClassName="text-[#0b5a47]"
            icon={<HeartIcon />}
            facts={[
              ["+", "Za rzecz oddaną za darmo rośnie o tyle, ile dostajesz wtedy punktów"],
              ["•", "Nie maleje, gdy wydajesz punkty"],
              ["•", "Wymiana, spotkania i sprzedaż za punkty jej nie zmieniają"],
            ]}
          />
        </section>

        <section aria-labelledby="about-points-table" className="flex flex-col gap-3">
          <h2 id="about-points-table" className={H2}>
            Co daje co?
          </h2>
          <table className="w-full border-separate border-spacing-0 overflow-clip rounded-[20px] border border-line bg-paper text-[14px] leading-[1.35]">
            <thead>
              <tr className="bg-cream text-left text-[12px] font-extrabold tracking-[.08em] text-ink-soft uppercase">
                <th scope="col" className="w-[44%] border-b border-line px-2.5 py-3">
                  Co robisz
                </th>
                <th scope="col" className="w-[28%] border-b border-line px-2.5 py-3">
                  Punkty
                </th>
                <th scope="col" className="w-[28%] border-b border-line px-2.5 py-3">
                  Reputacja
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row, i) => {
                const cell = `px-2.5 py-3 align-middle ${i < ROWS.length - 1 ? "border-b border-line" : ""}`;
                return (
                  <tr key={row.action}>
                    <th scope="row" className={`${cell} text-left`}>
                      <span className="flex flex-col gap-0.5">
                        <b className="font-extrabold">{row.action}</b>
                        {row.hint && <small className="text-[12.5px] font-normal text-ink-soft">{row.hint}</small>}
                      </span>
                    </th>
                    <td className={cell}>
                      <span className={row.spends ? MINUS : PLUS}>{row.points}</span>
                    </td>
                    <td className={cell}>
                      {row.reputation ? (
                        <span className={PLUS}>{row.reputation}</span>
                      ) : (
                        <span className="text-[13px] text-ink-soft">bez zmian</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="about-points-spend" className="flex flex-col gap-3">
          <h2 id="about-points-spend" className={H2}>
            Jak wydać punkty
          </h2>
          <ol className="m-0 flex list-none flex-col gap-2.5 p-0 @3xl:grid @3xl:grid-cols-3 @3xl:gap-4">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className="flex items-start gap-3.5 rounded-[20px] border border-line bg-paper p-4 @3xl:flex-col"
              >
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-ink font-serif text-[17px] font-extrabold text-paper"
                >
                  {i + 1}
                </span>
                <span className="flex flex-col gap-1">
                  <b className="text-base">{step.title}</b>
                  <span className="text-[14px] leading-[1.4] text-ink-soft">{step.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="about-points-rules"
          className="grid gap-[18px] rounded-[24px] border border-line bg-paper p-5 @3xl:grid-cols-2 @3xl:gap-10 @3xl:p-7"
        >
          <div className="flex flex-col gap-2">
            <h2 id="about-points-rules" className={H2}>
              Kiedy przychodzą punkty?
            </h2>
            <p className="m-0 text-[15px] leading-[1.45]">
              Za oddanie lub wymianę — dopiero gdy przekazanie zostanie potwierdzone w aplikacji.
            </p>
            <p className="m-0 text-[15px] leading-[1.45]">
              Za spotkanie — gdy organizator zaznaczy, kto był, i zbierze się wystarczająco dużo osób.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="m-0 text-base font-extrabold">Bez punktów</h3>
            <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-[1.4]">
              <li>Przekazania w obrębie jednej rodziny.</li>
              <li>Częste przekazania tej samej osobie — liczą się do pewnego limitu.</li>
              <li>Obecność ponad miesięczny limit na osobę.</li>
              <li>Organizator na własnym terminie.</li>
              <li>Konta organizacji — punkty zbierają tylko osoby.</li>
            </ul>
          </div>
        </section>

        <section
          aria-labelledby="about-points-start"
          className="flex flex-col gap-[18px] rounded-[28px] bg-primary px-5 py-[22px] text-on-primary @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:p-8"
        >
          <div className="flex flex-col gap-1.5">
            <h2 id="about-points-start" className="m-0 font-serif text-[22px] leading-[1.2] font-extrabold @3xl:text-[28px]">
              Zacznij zbierać
            </h2>
            <p className="m-0 text-[15px] leading-[1.45]">Oddaj pierwszą rzecz albo zapisz się na spotkanie z „+pkt”.</p>
          </div>
          <div className="flex flex-col gap-2.5 @3xl:flex-row">
            {isLoggedIn ? (
              <>
                <Link to={viewPath("add")} className={`${ACTION} bg-paper text-primary-fg`}>
                  Dodaj rzecz
                </Link>
                <Link to="/search?mode=events" className={`${ACTION} border-[1.5px] border-white/70 text-on-primary`}>
                  Znajdź spotkanie
                </Link>
              </>
            ) : (
              <>
                <Link to={authPath("login", ABOUT_POINTS_PATH)} className={`${ACTION} bg-paper text-primary-fg`}>
                  Zaloguj się
                </Link>
                <Link to={authPath("register")} className={`${ACTION} border-[1.5px] border-white/70 text-on-primary`}>
                  Załóż konto
                </Link>
              </>
            )}
          </div>
        </section>
      </div>
    </article>
  );
}

interface CounterCardProps {
  id: string;
  title: string;
  tag: string;
  text: string;
  className: string;
  iconClassName: string;
  markClassName: string;
  icon: ReactNode;
  facts: [mark: string, text: string][];
}

function CounterCard({ id, title, tag, text, className, iconClassName, markClassName, icon, facts }: CounterCardProps) {
  return (
    <section aria-labelledby={id} className={`${COUNTER_CARD} ${className}`}>
      <div className="flex items-center justify-between gap-2.5">
        <span
          aria-hidden="true"
          className={`flex h-12 w-12 flex-none items-center justify-center rounded-[14px] text-paper ${iconClassName}`}
        >
          {icon}
        </span>
        <span className={`rounded-full bg-paper px-3 py-[5px] text-[13px] font-extrabold ${markClassName}`}>{tag}</span>
      </div>
      <h2 id={id} className="m-0 font-serif text-[26px] leading-[1.1] font-extrabold">
        {title}
      </h2>
      <p className="m-0 text-[15px] leading-[1.45]">{text}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px] leading-[1.4]">
        {facts.map(([mark, fact]) => (
          <li key={fact} className="flex gap-2.5">
            <b
              aria-hidden="true"
              className={`flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-paper text-[14px] ${markClassName}`}
            >
              {mark}
            </b>
            <span>{fact}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StarIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
    </svg>
  );
}

function HeartIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
    </svg>
  );
}

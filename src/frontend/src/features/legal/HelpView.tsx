import type { ReactNode } from "react";
import { Link } from "../../routing/navigation";
import { ABOUT_POINTS_PATH, COOKIES_PATH, PRIVACY_PATH, TERMS_OF_SERVICE_PATH } from "../../routing/paths";
import { ANCHOR_CARD, FOCUS_RING, HEADING, PAGE, TEXT_LINK, TITLE } from "./legalStyles";

const TOPICS = [
  ["konto", "Konto"],
  ["rzeczy", "Rzeczy"],
  ["rezerwacje", "Rezerwacje i wymiany"],
  ["punkty", "Punkty"],
  ["grupy", "Grupy i spotkania"],
  ["wydarzenia", "Wydarzenia"],
  ["organizacje", "Organizacje"],
  ["bezpieczenstwo", "Bezpieczeństwo"],
  ["prywatnosc", "Prywatność"],
] as const;

type TopicId = (typeof TOPICS)[number][0];

function Topic({ id, children }: { id: TopicId; children: ReactNode }) {
  const title = TOPICS.find(([topicId]) => topicId === id)![1];
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={ANCHOR_CARD}>
      <h2 id={`${id}-title`} className={`${HEADING} mb-1`}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Question({ question, open = false, children }: { question: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group border-t border-line first-of-type:border-t-0">
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-2.5 rounded py-1.5 text-[15px] font-bold text-ink after:flex-none after:text-ink-soft after:content-['▾'] group-open:after:content-['▴'] [&::-webkit-details-marker]:hidden ${FOCUS_RING}`}
      >
        {question}
      </summary>
      <p className="m-0 pb-3 text-[14px] leading-relaxed text-ink">{children}</p>
    </details>
  );
}

/** The public help page (/pomoc): questions by topic in native `<details>`,
 * no client state. The bracketed e-mail placeholder is filled in by the owner
 * before launch. */
export function HelpView() {
  return (
    <article className={PAGE}>
      <header className="px-1">
        <h1 className={TITLE}>Pomoc</h1>
        <nav aria-label="Tematy" className="mt-3 flex flex-wrap gap-2">
          {TOPICS.map(([id, title]) => (
            <a
              key={id}
              href={`#${id}`}
              className={`inline-flex min-h-10 items-center rounded-full border border-line bg-paper px-3.5 text-[14px] font-bold text-primary-fg no-underline hover:border-line-strong ${FOCUS_RING}`}
            >
              {title}
            </a>
          ))}
        </nav>
      </header>

      <Topic id="konto">
        <Question question="Jak założyć konto?" open>
          Wybierz Konto → Załóż konto. Podaj e-mail i hasło albo zaloguj się przez Google. Zakładając konto, akceptujesz{" "}
          <Link to={TERMS_OF_SERVICE_PATH} className={TEXT_LINK}>
            Regulamin
          </Link>
          .
        </Question>
        <Question question="Jak potwierdzić adres e-mail?">
          Po założeniu konta wyślemy Ci link. Kliknij go w ciągu 48 godzin. Jeśli link wygasł albo nie dotarł, na stronie
          Start wybierz „Wyślij link” i sprawdź też folder spam.
        </Question>
        <Question question="Nie pamiętam hasła. Co zrobić?">
          Na ekranie logowania wybierz „Nie pamiętasz hasła?” i podaj swój e-mail. Link do ustawienia nowego hasła działa
          przez godzinę. Tak samo ustawisz pierwsze hasło do konta założonego przez Google.
        </Question>
        <Question question="Jak zmienić powiadomienia e-mail?">
          Wejdź w Konto → Powiadomienia e-mail. Możesz wyłączyć wszystkie maile albo tylko wybrane rodzaje. W każdym mailu
          jest też link do wypisania się.
        </Question>
        <Question question="Jak usunąć konto?">
          Napisz na [E-MAIL] z adresu, na który masz konto. Usuniemy je razem z Twoimi danymi, z wyjątkiem tych, które
          musimy przechowywać z mocy prawa.
        </Question>
      </Topic>

      <Topic id="rzeczy">
        <Question question="Jak dodać rzecz?">
          Kliknij „+” na dolnym pasku i wybierz rzecz. Dodaj zdjęcie, nazwę, kategorię, stan i miejsce odbioru, a potem
          wybierz, czy ją oddajesz, zamieniasz czy chcesz za nią punkty.
        </Question>
        <Question question="Czym różni się „Oddam”, „Zamienię” i „Za punkty”?">
          „Oddam” — oddajesz rzecz za darmo. „Zamienię” — inni proponują Ci swoje rzeczy, a Ty wybierasz jedną propozycję.
          „Za punkty” — ktoś bierze rzecz i płaci punktami zdobytymi w gooo. Pieniądze nigdy nie wchodzą w grę.
        </Question>
        <Question question="Kto widzi moją rzecz?">
          Rzecz publiczną widzą wszyscy, także osoby bez konta — w wyszukiwarce i na Twojej stronie. Rzecz prywatną widzą
          tylko osoby z Twoich prywatnych grup. Nieopublikowanej rzeczy nie pokazujemy w wyszukiwarce ani na Twojej
          stronie.
        </Question>
        <Question question="Co pokazujemy o miejscu odbioru?">
          Przy rzeczy inni widzą tylko miejscowość — dokładny adres widzisz tylko Ty. Miejsce spotkania i wydarzenia jest
          widoczne w całości, żeby uczestnicy wiedzieli, dokąd przyjść.
        </Question>
        <Question question="Co daje „Wyróżnij”?">
          Wyróżnione rzeczy są pokazywane na Twojej stronie i na spotkaniach przed innymi. Liczba wyróżnień zależy od
          Twojego planu (Konto → Mój plan).
        </Question>
        <Question question="Jak działa „Szukam”?">
          Kliknij „+” i wybierz „Szukam rzeczy”. Gdy ktoś doda pasującą rzecz, dostaniesz powiadomienie. Wpis jest ważny
          90 dni i przedłuża się, gdy oglądasz znalezione rzeczy.
        </Question>
      </Topic>

      <Topic id="rezerwacje">
        <Question question="Jak zarezerwować rzecz?">
          Na stronie rzeczy wybierz, gdzie ją odbierzesz (na spotkaniu, na wydarzeniu albo u właściciela, jeśli to
          możliwe), i kliknij „Rezerwuję”. Swoje rezerwacje znajdziesz w Konto → Zarezerwowane.
        </Question>
        <Question question="Jak zaproponować zamianę?">
          Na stronie rzeczy w trybie „Zamienię” wybierz swoją rzecz, którą proponujesz. Właściciel może dostać kilka
          propozycji i wybiera jedną — pozostałe zostaną odrzucone. Swoją propozycję możesz wycofać („Wycofaj”), dopóki
          nie zostanie przyjęta.
        </Question>
        <Question question="Kto potwierdza przekazanie rzeczy?">
          Gdy rzecz jest oddana za darmo albo za punkty — odbiorca. Wymianę może potwierdzić każda ze stron. Potwierdzaj
          dopiero wtedy, gdy rzecz naprawdę zmieniła właściciela.
        </Question>
        <Question question="Jak anulować rezerwację?">
          Otwórz rezerwację na stronie rzeczy albo w Konto → Zarezerwowane i anuluj ją. Rzecz znowu będzie dostępna, a
          zablokowane punkty wrócą do Ciebie.
        </Question>
      </Topic>

      <Topic id="punkty">
        <Question question="Za co dostaję punkty?">
          Za oddanie rzeczy za darmo, za wymianę, za oddanie komuś rzeczy z jego listy „Szukam” i za obecność na
          spotkaniu, którą potwierdził organizator. Szczegóły:{" "}
          <Link to={ABOUT_POINTS_PATH} className={TEXT_LINK}>
            Punkty i reputacja
          </Link>
          .
        </Question>
        <Question question="Na co mogę wydać punkty?">
          Na rzeczy w trybie „Za punkty”. Przy rezerwacji punkty są zablokowane, a po potwierdzeniu odbioru przechodzą do
          właściciela rzeczy.
        </Question>
        <Question question="Czy punkty są pieniędzmi?">
          Nie. Punktów nie można kupić, wypłacić ani wymienić na gotówkę.
        </Question>
        <Question question="Czym jest reputacja?">
          Reputacja rośnie, gdy oddajesz rzeczy za darmo. Pokazuje, że dzielisz się z innymi. Saldo, reputację i historię
          zobaczysz w Konto, klikając kafelki punktów.
        </Question>
      </Topic>

      <Topic id="grupy">
        <Question question="Jak dołączyć do grupy?">
          Grupę publiczną znajdziesz w wyszukiwarce albo na stronie organizatora. Do grupy prywatnej dołączysz przez link
          z kodem od organizatora.
        </Question>
        <Question question="Jak zapisać się na spotkanie?">
          Na stronie terminu kliknij „Zapisz się”. Jeśli nie możesz przyjść, wypisz się — miejsce zwolni się dla innych.
        </Question>
        <Question question="Jak założyć własną grupę?">
          Wejdź w Konto → Moje grupy i dodaj grupę. Liczba grup zależy od Twojego planu (Konto → Mój plan).
        </Question>
        <Question question="Spotkanie jest płatne. Jak zapłacić?">
          gooo nie przyjmuje płatności. Opłatę rozliczasz z organizatorem — zwykle przez link do płatności na stronie
          terminu. Organizator zaznacza w gooo, kto zapłacił.
        </Question>
      </Topic>

      <Topic id="wydarzenia">
        <Question question="Jak wziąć udział w wydarzeniu?">
          Na stronie wydarzenia kliknij „Biorę udział”. Potrzebujesz konta. W każdej chwili możesz zrezygnować.
        </Question>
        <Question question="Czy mogę odebrać rzecz na wydarzeniu?">
          Tak. Rzeczy uczestników są widoczne na stronie wydarzenia. Rezerwować je możesz do jego rozpoczęcia, a
          potwierdzić przekazanie — od rozpoczęcia.
        </Question>
        <Question question="Jak dodać wydarzenie?">
          Kliknij „+” na dolnym pasku i wybierz „Wydarzenie”. Możesz dodać baner, opis, datę i miejsce.
        </Question>
      </Topic>

      <Topic id="organizacje">
        <Question question="Czym jest Organizacja?">
          To strona stowarzyszenia, klubu, biblioteki czy firmy w gooo — z własnym adresem (np. nazwa.gooo.pl), wyglądem,
          grupami i wydarzeniami. Organizacja ma wyższe limity niż zwykłe konto.
        </Question>
        <Question question="Jak założyć Organizację?">
          W zakładce Konto wybierz „Załóż organizację”. Podaj nazwę — z niej powstanie adres strony.
        </Question>
      </Topic>

      <Topic id="bezpieczenstwo">
        <Question question="Jak bezpiecznie przekazać rzecz?">
          Umawiaj się w miejscach publicznych, najlepiej na spotkaniach grup. Obejrzyj rzecz przed potwierdzeniem odbioru.
          Nigdy nie płać nikomu z góry — w gooo nie ma płatności.
        </Question>
        <Question question="Ktoś pisze do mnie natarczywie. Co zrobić?">
          W rozmowie wybierz „Zablokuj” — ta osoba nie napisze już do Ciebie. Możesz też wybrać „Zgłoś do administratora”
          i wskazać powód.
        </Question>
        <Question question="Jak zgłosić niedozwoloną rzecz albo treść?">
          Napisz na [E-MAIL] i podaj adres strony oraz opis problemu. Sprawdzimy zgłoszenie i odpowiemy. Zasady opisuje{" "}
          <Link to={TERMS_OF_SERVICE_PATH} className={TEXT_LINK}>
            Regulamin
          </Link>
          .
        </Question>
      </Topic>

      <Topic id="prywatnosc">
        <Question question="Jakie dane o mnie przechowujecie?">
          Dane konta, Twoje rzeczy, grupy, spotkania i wiadomości. Szczegóły:{" "}
          <Link to={PRIVACY_PATH} className={TEXT_LINK}>
            Polityka prywatności
          </Link>
          .
        </Question>
        <Question question="Do czego służą pliki cookie?">
          Niezbędne pliki cookie służą do logowania i zapamiętania Twojego wyboru. Tylko za Twoją zgodą pokazujemy mapy
          Google i zapamiętujemy ostatnio oglądane rzeczy, żeby pokazać je na stronie Start. Szczegóły:{" "}
          <Link to={COOKIES_PATH} className={TEXT_LINK}>
            Polityka cookies
          </Link>
          .
        </Question>
        <Question question="Jak zmienić zgodę na mapy Google albo ostatnio oglądane rzeczy?">
          Wejdź w Konto → Informacje → Ustawienia plików cookie. To samo zrobisz na stronie{" "}
          <Link to={COOKIES_PATH} className={TEXT_LINK}>
            Polityka cookies
          </Link>
          . Gdy wycofasz zgodę na ostatnio oglądane rzeczy, od razu usuwamy ich listę z Twojej przeglądarki.
        </Question>
      </Topic>
    </article>
  );
}

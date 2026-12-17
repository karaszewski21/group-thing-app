import type { ReactNode } from "react";
import { Link } from "../../routing/navigation";
import { PRIVACY_PATH } from "../../routing/paths";
import { CookieSettingsCard } from "../consent/CookieSettingsCard";
import { ANCHOR_CARD, HEADING, LEAD, LIST, PAGE, TEXT, TEXT_LINK, TITLE } from "./legalStyles";

const CELL = "border-t border-line px-1.5 py-2 text-left align-top";
const HEADER_CELL = `${CELL} text-[12px] font-extrabold tracking-[0.06em] text-ink-soft uppercase`;
const CODE = "rounded-md bg-cream px-1.5 py-px text-[12px]";

function Section({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  const id = `cookies-${number}`;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={ANCHOR_CARD}>
      <h2 id={`${id}-title`} className={HEADING}>
        {`${number}. ${title}`}
      </h2>
      {children}
    </section>
  );
}

type StorageRow = [names: string[], purpose: string, duration: string];

/** One storage inventory table: `[names, purpose, lifetime]` rows, names in `<code>`. */
function StorageTable({ caption, lifetime, rows }: { caption: string; lifetime: string; rows: StorageRow[] }) {
  return (
    <div className="mt-2.5 overflow-x-auto">
      <table className="w-full border-collapse text-[13px] text-ink">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={HEADER_CELL}>
              Nazwa
            </th>
            <th scope="col" className={HEADER_CELL}>
              Po co
            </th>
            <th scope="col" className={HEADER_CELL}>
              {lifetime}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([names, purpose, duration]) => (
            <tr key={names.join()}>
              <td className={CELL}>
                {names.map((name, index) => (
                  <span key={name}>
                    {index > 0 && ", "}
                    <code className={CODE}>{name}</code>
                  </span>
                ))}
              </td>
              <td className={CELL}>{purpose}</td>
              <td className={CELL}>{duration}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The public cookie policy (/cookies): the live settings in section 1 and
 * the real inventory of cookies and browser storage. The bracketed
 * placeholders are filled in by the owner before launch. */
export function CookiePolicyView() {
  return (
    <article className={PAGE}>
      <header className="px-1">
        <h1 className={TITLE}>Polityka cookies</h1>
        <p className={LEAD}>Co zapisujemy na Twoim urządzeniu i po co.</p>
      </header>

      <Section number={1} title="Twoje ustawienia">
        <CookieSettingsCard />
      </Section>

      <Section number={2} title="Czym są pliki cookie?">
        <p className={TEXT}>
          Pliki cookie to małe pliki, które strona zapisuje w Twojej przeglądarce. Podobnie działa pamięć przeglądarki
          (localStorage i sessionStorage). Używamy ich do tego, żeby gooo działało i pamiętało Twoje ustawienia, a za
          Twoją zgodą także do zapamiętania ostatnio oglądanych rzeczy. Nie używamy plików cookie reklamowych ani do
          statystyk.
        </p>
      </Section>

      <Section number={3} title="Niezbędne pliki cookie">
        <p className={TEXT}>Bez nich gooo nie działa, dlatego nie pytamy o nie o zgodę.</p>
        <StorageTable
          caption="Niezbędne pliki cookie"
          lifetime="Ważność"
          rows={[
            [
              ["auth_token"],
              "Utrzymuje Twoje zalogowanie",
              "do wylogowania, najdłużej 1 godzinę (potem zalogujesz się ponownie)",
            ],
            [["aj_google_nonce"], "Zabezpiecza logowanie przez Google", "10 minut"],
            [
              ["g_state"],
              "Zapisuje go skrypt logowania Google na naszej domenie; pamięta, czy zamknięto okienko Google",
              "ustala Google",
            ],
            [["gooo_consent"], "Pamięta Twój wybór w ustawieniach plików cookie", "12 miesięcy"],
          ]}
        />
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
          Pliki <code className={CODE}>auth_token</code> i <code className={CODE}>gooo_consent</code> działają w całej
          domenie gooo.pl, także na stronach Organizacji (np. nazwa.gooo.pl).
        </p>
      </Section>

      <Section number={4} title="Funkcjonalne pliki cookie (za Twoją zgodą)">
        <p className={TEXT}>
          Zapisujemy je tylko wtedy, gdy włączysz kategorię „Funkcjonalne” w ustawieniach plików cookie.
        </p>
        <StorageTable
          caption="Funkcjonalne pliki cookie"
          lifetime="Ważność"
          rows={[
            [
              ["recently_viewed"],
              "Pamięta do 20 ostatnio oglądanych rzeczy (ich numery), żeby pokazać je na stronie Start w „Ostatnio oglądane”",
              "90 dni od ostatnio oglądanej rzeczy",
            ],
          ]}
        />
        <ul className={LIST}>
          <li>Bez Twojej zgody tego pliku nie zapisujemy, a lista „Ostatnio oglądane” się nie pojawia.</li>
          <li>
            Gdy wycofasz zgodę, od razu usuwamy ten plik z Twojej przeglądarki. Listę wyczyścisz też przyciskiem „Wyczyść”
            na stronie Start, a znika ona po wylogowaniu.
          </li>
          <li>
            Lista jest zapisana tylko w Twojej przeglądarce. Żeby pokazać karuzelę, przeglądarka pobiera z gooo dane tych
            rzeczy. Nie zapisujemy tej listy na naszym serwerze.
          </li>
          <li>Plik działa w całej domenie gooo.pl, także na stronach Organizacji.</li>
        </ul>
      </Section>

      <Section number={5} title="Pamięć przeglądarki">
        <p className={TEXT}>Zapisujemy tu ustawienia wygody. Nie trafiają one do nikogo poza Tobą.</p>
        <StorageTable
          caption="Pamięć przeglądarki"
          lifetime="Jak długo"
          rows={[
            [["auth_token"], "Kopia zalogowania dla aplikacji i dodatków", "do wylogowania albo wygaśnięcia sesji"],
            [["pendingActionSnooze:…"], "Odłożone przypomnienia „do zrobienia”", "do usunięcia danych przeglądarki"],
            [["hint_…_dismissed:…"], "Ukryte podpowiedzi na stronie Start", "do usunięcia danych przeglądarki"],
            [
              ["home.radius", "home.location.declined"],
              "Promień i wybór lokalizacji na stronie Start",
              "do usunięcia danych przeglądarki",
            ],
            [["search.lastLocality"], "Ostatnio wybrana miejscowość w wyszukiwarce", "do usunięcia danych przeglądarki"],
            [["search-scroll"], "Powrót do tego samego miejsca na liście wyników", "do zamknięcia karty"],
            [["pendingJoinCode:…"], "Kod dołączenia do grupy na czas logowania", "do zamknięcia karty, najwyżej 1 godzina"],
          ]}
        />
      </Section>

      <Section number={6} title="Usługi Google">
        <ul className={LIST}>
          <li>
            <b>Mapy Google</b> przy rzeczach, terminach i wydarzeniach pokazujemy <b>tylko za Twoją zgodą</b> (kategoria
            „Mapy i treści zewnętrzne (Google)”) albo gdy klikniesz „Pokaż mapę”. Po wczytaniu mapy Google może zapisać własne pliki
            cookie i otrzymuje Twój adres IP.
          </li>
          <li>
            <b>Formularz miejsca</b> (dodawanie i edycja adresu) korzysta z Map Google dopiero wtedy, gdy zaczniesz wpisywać
            adres albo klikniesz „Wskaż na mapie”. Bez zgody na mapy ani zapisana pinezka, ani wybrany z podpowiedzi adres
            nie otwierają mapy same.
          </li>
          <li>
            <b>Logowanie przez Google</b>: na ekranie logowania i rejestracji (także w okienku logowania na stronach
            spotkań i wydarzeń) wyświetlamy przycisk Google. Wczytuje on skrypt Google, gdy tylko ten ekran się pojawi,
            jeszcze zanim klikniesz przycisk. Google może przy tym zapisać własne pliki cookie i otrzymuje Twój adres IP.
          </li>
          <li>
            <b>Czcionki</b> serwujemy z naszego serwera — przy ich wczytywaniu nic nie trafia do Google.
          </li>
        </ul>
        <p className={TEXT}>
          Jak Google przetwarza dane, opisuje polityka prywatności Google:{" "}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className={TEXT_LINK}
          >
            policies.google.com/privacy
            <span className="sr-only"> (nowa karta)</span>
          </a>
          .
        </p>
      </Section>

      <Section number={7} title="Statystyki">
        <p className={TEXT}>
          Statystyki odwiedzin zbieramy bez plików cookie i bez zapisywania czegokolwiek na Twoim urządzeniu. Szczegóły
          opisuje{" "}
          <Link to={PRIVACY_PATH} className={TEXT_LINK}>
            Polityka prywatności
          </Link>
          .
        </p>
      </Section>

      <Section number={8} title="Jak zmienić zgodę i usunąć pliki cookie?">
        <ul className={LIST}>
          <li>
            Zgodę zmienisz albo wycofasz w każdej chwili przyciskiem w punkcie 1 albo w Konto → Informacje → Ustawienia
            plików cookie. Wycofanie zgody na mapy od razu ukrywa mapy Google. Wycofanie zgody na funkcjonalne pliki cookie
            od razu usuwa plik <code className={CODE}>recently_viewed</code>.
          </li>
          <li>
            Pliki cookie, które Google zapisało wcześniej, usuniesz w ustawieniach przeglądarki:
            <ul className={LIST}>
              <li>
                <b>Chrome</b>: Ustawienia → Prywatność i bezpieczeństwo → Pliki cookie i inne dane witryn → Wyświetl
                wszystkie dane i uprawnienia witryn → wyszukaj „google” → Usuń.
              </li>
              <li>
                <b>Firefox</b>: Ustawienia → Prywatność i bezpieczeństwo → Ciasteczka i dane witryn → Zarządzaj danymi →
                wyszukaj „google” → Usuń zaznaczone.
              </li>
              <li>
                <b>Safari</b>: Ustawienia → Prywatność → Zarządzaj danymi witryn → wyszukaj „google” → Usuń.
              </li>
              <li>
                <b>Edge</b>: Ustawienia → Pliki cookie i uprawnienia witryn → Zarządzaj plikami cookie i danymi witryn →
                Zobacz wszystkie pliki cookie i dane witryn → wyszukaj „google” → Usuń.
              </li>
            </ul>
          </li>
          <li>
            Plik <code className={CODE}>g_state</code> zapisuje skrypt Google, ale pod adresem gooo.pl, więc znajdziesz go,
            wyszukując „gooo”.
          </li>
          <li>
            Możesz też usunąć wszystkie dane gooo w przeglądarce. Wylogujesz się wtedy, a okno zgody pojawi się ponownie.
          </li>
        </ul>
      </Section>

      <Section number={9} title="Kontakt i zmiany">
        <p className={TEXT}>Pytania o pliki cookie wyślij na [E-MAIL]. Data ostatniej zmiany: [DATA OSTATNIEJ ZMIANY]</p>
      </Section>
    </article>
  );
}

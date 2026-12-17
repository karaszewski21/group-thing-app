import type { ReactNode } from "react";
import { Link } from "../../routing/navigation";
import { ABOUT_POINTS_PATH, COOKIES_PATH, PRIVACY_PATH } from "../../routing/paths";
import { ANCHOR_CARD, CARD, FOCUS_RING, HEADING, LEAD, LIST, PAGE, TEXT, TEXT_LINK, TITLE } from "./legalStyles";

const TITLES = [
  "Postanowienia ogólne",
  "Definicje",
  "Konto",
  "Rzeczy i ogłoszenia",
  "Rezerwacje, wymiany i przekazanie",
  "Punkty i reputacja",
  "Grupy, terminy i wydarzenia",
  "Organizacje",
  "Wiadomości i zgłoszenia",
  "Zakazane treści i rzeczy",
  "Odpowiedzialność",
  "Reklamacje",
  "Dane osobowe i cookies",
  "Zmiany Regulaminu",
];

function Section({ number, children }: { number: number; children: ReactNode }) {
  const id = `regulamin-${number}`;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={ANCHOR_CARD}>
      <h2 id={`${id}-title`} className={HEADING}>
        {`${number}. ${TITLES[number - 1]}`}
      </h2>
      {children}
    </section>
  );
}

/** The public terms of service (/regulamin). A draft: the bracketed
 * placeholders are filled in by the owner and a lawyer reviews it before launch. */
export function TermsOfServiceView() {
  return (
    <article className={PAGE}>
      <header className="px-1">
        <h1 className={TITLE}>Regulamin</h1>
        <p className={LEAD}>Zasady korzystania z gooo. Obowiązuje od [DATA WEJŚCIA W ŻYCIE].</p>
      </header>

      <nav aria-label="Spis treści" className={`${CARD} py-4`}>
        <b className="text-[15px] text-ink">Spis treści</b>
        <ol className="mt-2 mb-0 list-decimal pl-5 text-[14px] leading-relaxed font-bold text-primary-fg">
          {TITLES.map((title, index) => (
            <li key={title}>
              <a
                href={`#regulamin-${index + 1}`}
                className={`inline-flex min-h-8 items-center rounded text-primary-fg no-underline hover:underline ${FOCUS_RING}`}
              >
                {title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <Section number={1}>
        <p className={TEXT}>
          1.1. Serwis gooo (dalej „gooo” albo „Serwis”) prowadzi [NAZWA ADMINISTRATORA], [ADRES], NIP [NIP], e-mail:
          [E-MAIL] (dalej „Administrator”).
        </p>
        <p className={TEXT}>
          1.2. gooo pomaga ludziom oddawać sobie rzeczy za darmo, wymieniać się nimi i brać je za punkty, a grupom i
          Organizacjom — organizować spotkania i wydarzenia.
        </p>
        <p className={TEXT}>
          1.3. Korzystanie z gooo jest bezpłatne. W Serwisie nie ma płatności: nie kupujesz w nim niczego za pieniądze i
          nie płacisz Administratorowi.
        </p>
        <p className={TEXT}>
          1.4. Regulamin jest regulaminem świadczenia usług drogą elektroniczną. Określa zasady korzystania z gooo, prawa i
          obowiązki użytkowników i Administratora oraz tryb reklamacji.
        </p>
        <p className={TEXT}>
          1.5. Do korzystania z gooo potrzebujesz urządzenia z dostępem do internetu i aktualnej przeglądarki z włączoną
          obsługą JavaScriptu i plików cookie. Do założenia konta potrzebujesz adresu e-mail albo konta Google.
        </p>
        <p className={TEXT}>
          1.6. Każdy może przeglądać publiczne strony gooo bez konta. Pozostałe funkcje wymagają konta.
        </p>
      </Section>

      <Section number={2}>
        <p className={TEXT}>2.1. Pojęcia użyte w Regulaminie:</p>
        <ul className={LIST}>
          <li>
            <b>Użytkownik</b> — osoba, która korzysta z gooo, z kontem albo bez niego.
          </li>
          <li>
            <b>Konto</b> — indywidualne konto Użytkownika w gooo.
          </li>
          <li>
            <b>Rzecz</b> — przedmiot, który Użytkownik dodał do gooo.
          </li>
          <li>
            <b>Ogłoszenie</b> — Rzecz udostępniona innym w jednym z trybów: „Oddam”, „Zamienię” albo „Za punkty”.
          </li>
          <li>
            <b>Rezerwacja</b> — zgłoszenie chęci odebrania Rzeczy albo przyjęta propozycja zamiany.
          </li>
          <li>
            <b>Punkty</b> — wewnętrzne jednostki gooo przyznawane za aktywność, opisane w pkt 6.
          </li>
          <li>
            <b>Reputacja</b> — wskaźnik, który rośnie, gdy oddajesz rzeczy za darmo.
          </li>
          <li>
            <b>Grupa</b> — społeczność Użytkowników prowadzona przez organizatora.
          </li>
          <li>
            <b>Termin</b> — spotkanie Grupy w określonym dniu i miejscu.
          </li>
          <li>
            <b>Wydarzenie</b> — jednorazowe spotkanie ogłoszone w gooo przez osobę albo Organizację.
          </li>
          <li>
            <b>Organizacja</b> — profil podmiotu (np. stowarzyszenia, klubu, firmy) założony w gooo przez Użytkownika.
          </li>
          <li>
            <b>Szukam</b> — lista rzeczy, których Użytkownik szuka.
          </li>
        </ul>
      </Section>

      <Section number={3}>
        <p className={TEXT}>3.1. Konto może założyć osoba, która ukończyła 16 lat.</p>
        <p className={TEXT}>
          3.2. Konto zakładasz, podając adres e-mail i hasło albo logując się przez Google. Zakładając Konto, akceptujesz
          Regulamin. Umowa o świadczenie usług zostaje zawarta z chwilą założenia Konta, na czas nieoznaczony.
        </p>
        <p className={TEXT}>
          3.3. Podawaj prawdziwe dane. Nie udostępniaj nikomu swojego hasła. Jedna osoba może mieć jedno Konto.
        </p>
        <p className={TEXT}>
          3.4. Możesz w każdej chwili przestać korzystać z gooo i poprosić o usunięcie Konta, pisząc na [E-MAIL]. Usuniemy
          Konto w ciągu [TERMIN USUNIĘCIA KONTA].
        </p>
        <p className={TEXT}>
          3.5. Administrator może zawiesić albo usunąć Konto, które narusza Regulamin lub prawo. O decyzji i jej powodach
          informujemy Użytkownika, chyba że zabrania tego prawo. Od decyzji możesz się odwołać w trybie z pkt 12.
        </p>
      </Section>

      <Section number={4}>
        <p className={TEXT}>4.1. Możesz dodawać tylko rzeczy, które należą do Ciebie albo którymi możesz rozporządzać.</p>
        <p className={TEXT}>
          4.2. Opis i zdjęcia Rzeczy muszą być prawdziwe i pokazywać jej rzeczywisty stan. Zdjęcia muszą być Twoje albo
          musisz mieć prawo ich użyć.
        </p>
        <p className={TEXT}>4.3. Ogłoszenie ma jeden z trybów:</p>
        <ul className={LIST}>
          <li>
            <b>Oddam</b> — oddajesz Rzecz za darmo;
          </li>
          <li>
            <b>Zamienię</b> — oddajesz Rzecz w zamian za inną Rzecz;
          </li>
          <li>
            <b>Za punkty</b> — oddajesz Rzecz w zamian za Punkty.
          </li>
        </ul>
        <p className={TEXT}>
          4.4. Ogłoszenie publiczne widzą wszyscy, także osoby bez Konta. Ogłoszenie prywatne widzą tylko członkowie Twoich
          prywatnych Grup.
        </p>
        <p className={TEXT}>
          4.5. W „Szukam” możesz zapisać rzeczy, których szukasz. gooo powiadomi Cię, gdy ktoś doda pasującą Rzecz. Wpis
          wygasa po czasie podanym przy wpisie.
        </p>
        <p className={TEXT}>
          4.6. Administrator może ukryć albo usunąć Ogłoszenie lub zdjęcie, które narusza Regulamin lub prawo (pkt 10).
        </p>
      </Section>

      <Section number={5}>
        <p className={TEXT}>
          5.1. Rzecz w trybie „Oddam” albo „Za punkty” rezerwujesz na stronie Rzeczy. Na Rzecz w trybie „Zamienię”
          składasz propozycję zamiany, a właściciel wybiera jedną z propozycji.
        </p>
        <p className={TEXT}>
          5.2. Rzecz odbierasz na Terminie, na Wydarzeniu albo w miejscu wskazanym przez właściciela — zależnie od tego,
          co właściciel udostępnił.
        </p>
        <p className={TEXT}>
          5.3. Po przekazaniu Rzeczy potwierdź to w gooo. Rzecz oddaną za darmo albo za Punkty potwierdza odbiorca;
          wymianę może potwierdzić każda ze stron.
        </p>
        <p className={TEXT}>
          5.4. Rezerwację można anulować, dopóki nie zostanie potwierdzona. Propozycję zamiany możesz wycofać, dopóki
          właściciel jej nie przyjmie.
        </p>
        <p className={TEXT}>
          5.5. Przekazanie Rzeczy to umowa między Użytkownikami. Administrator nie jest jej stroną i nie odpowiada za
          stan, jakość ani legalność Rzeczy. Za zgodność Rzeczy z opisem odpowiada Użytkownik, który ją oddaje.
        </p>
        <p className={TEXT}>
          5.6. Na spotkanie w sprawie Rzeczy umawiaj się w bezpiecznym, publicznym miejscu. Nigdy nie płać nikomu z góry:
          w gooo nie ma płatności.
        </p>
      </Section>

      <Section number={6}>
        <p className={TEXT}>
          6.1. Punkty dostajesz m.in. za oddanie Rzeczy za darmo, za wymianę, za oddanie Rzeczy z listy „Szukam”
          odbiorcy i za obecność na Terminie, którą potwierdził organizator. Aktualne zasady opisuje strona „
          <Link to={ABOUT_POINTS_PATH} className={TEXT_LINK}>
            Punkty i reputacja
          </Link>
          ”.
        </p>
        <p className={TEXT}>
          6.2. Punkty możesz wydać tylko w gooo — na Rzeczy w trybie „Za punkty”. Gdy rezerwujesz taką Rzecz, Punkty są
          zablokowane, a po potwierdzeniu odbioru przechodzą do właściciela. Anulowanie Rezerwacji odblokowuje Punkty.
        </p>
        <p className={TEXT}>
          6.3. <b>Punkty nie są pieniędzmi</b> ani środkiem płatniczym. Nie można ich kupić, wymienić na gotówkę ani
          wypłacić.
        </p>
        <p className={TEXT}>
          6.4. Liczba Punktów przyznawanych za jedną parę osób jest ograniczona. Między członkami jednego domu (rodziny)
          Punkty nie są przyznawane.
        </p>
        <p className={TEXT}>
          6.5. Administrator może zmienić zasady przyznawania Punktów. O zmianach informuje na stronie „Punkty i
          reputacja”.
        </p>
      </Section>

      <Section number={7}>
        <p className={TEXT}>
          7.1. Grupę zakłada i prowadzi organizator. Organizator odpowiada za swoją Grupę, jej opis oraz za Terminy i
          Wydarzenia, które ogłasza.
        </p>
        <p className={TEXT}>
          7.2. Na Termin albo Wydarzenie zapisujesz się w gooo. Jeśli nie możesz przyjść, wypisz się.
        </p>
        <p className={TEXT}>
          7.3. Organizator może potwierdzić obecność uczestników Terminu. Za potwierdzoną obecność możesz dostać Punkty.
        </p>
        <p className={TEXT}>
          7.4. Termin może być płatny. Opłatę rozliczasz bezpośrednio z organizatorem, poza gooo — np. przez link do
          płatności podany przez organizatora. Administrator nie pośredniczy w płatnościach i nie odpowiada za nie.
        </p>
        <p className={TEXT}>
          7.5. Spotkania odbywają się na odpowiedzialność organizatora i uczestników. Administrator nie jest organizatorem
          spotkań, chyba że wyraźnie to zaznaczono.
        </p>
      </Section>

      <Section number={8}>
        <p className={TEXT}>8.1. Użytkownik może założyć Organizację, jeśli jest uprawniony do działania w jej imieniu.</p>
        <p className={TEXT}>
          8.2. Organizacja dostaje własną stronę w gooo, także pod adresem w subdomenie (np. nazwa.gooo.pl).
          Administrator może odmówić nazwy albo adresu, które wprowadzają w błąd lub naruszają prawa innych.
        </p>
        <p className={TEXT}>
          8.3. Limity (np. liczba Grup i wyróżnionych Rzeczy) zależą od planu Konta. Aktualny plan i limity widzisz w
          Konto → Mój plan. Plany są bezpłatne.
        </p>
      </Section>

      <Section number={9}>
        <p className={TEXT}>
          9.1. Wiadomości służą do ustaleń związanych z Rzeczami, Terminami i Wydarzeniami. Nie wysyłaj spamu, reklam ani
          natarczywych wiadomości.
        </p>
        <p className={TEXT}>9.2. Możesz zablokować osobę — nie napisze wtedy do Ciebie w rozmowie jeden na jeden.</p>
        <p className={TEXT}>
          9.3. Rozmowę możesz zgłosić Administratorowi (natarczywe wiadomości, bot albo konto automatyczne, spam lub
          oszustwo). Administrator może zablokować możliwość pisania wiadomości osobie, która narusza Regulamin.
        </p>
        <p className={TEXT}>
          9.4. Treść niezgodną z prawem (także Ogłoszenie, zdjęcie, opis Grupy) zgłoś na [E-MAIL]. W zgłoszeniu podaj
          adres strony, opis problemu i — jeśli możesz — swoje dane kontaktowe. Rozpatrujemy zgłoszenia bez zbędnej
          zwłoki i informujemy o decyzji.
        </p>
        <p className={TEXT}>9.5. Punkt kontaktowy dla Użytkowników i organów: [E-MAIL]. Kontaktujemy się po polsku.</p>
      </Section>

      <Section number={10}>
        <p className={TEXT}>10.1. W gooo nie wolno publikować treści, które:</p>
        <ul className={LIST}>
          <li>są niezgodne z prawem albo naruszają prawa innych osób (np. prawa autorskie, dobra osobiste);</li>
          <li>zawierają przemoc, nienawiść, dyskryminację albo treści seksualne;</li>
          <li>wprowadzają w błąd albo służą oszustwu;</li>
          <li>zawierają dane kontaktowe innych osób bez ich zgody;</li>
          <li>są reklamą lub spamem.</li>
        </ul>
        <p className={TEXT}>10.2. W gooo nie wolno oddawać, wymieniać ani oferować za Punkty:</p>
        <ul className={LIST}>
          <li>broni, amunicji i materiałów wybuchowych;</li>
          <li>narkotyków, dopalaczy i leków;</li>
          <li>alkoholu, wyrobów tytoniowych i papierosów elektronicznych;</li>
          <li>żywych zwierząt;</li>
          <li>podróbek i rzeczy kradzionych;</li>
          <li>dokumentów, kart płatniczych i danych osobowych;</li>
          <li>substancji niebezpiecznych oraz produktów wycofanych z obrotu;</li>
          <li>rzeczy, których obrót jest zakazany lub wymaga zezwolenia.</li>
        </ul>
        <p className={TEXT}>10.3. Administrator może usunąć takie treści i Rzeczy oraz zawiesić Konto (pkt 3.5).</p>
      </Section>

      <Section number={11}>
        <p className={TEXT}>
          11.1. Administrator dba o to, żeby gooo działało, ale może robić przerwy techniczne. O dłuższych przerwach
          informujemy z wyprzedzeniem, jeśli to możliwe.
        </p>
        <p className={TEXT}>
          11.2. Administrator nie odpowiada za treści dodane przez Użytkowników, za Rzeczy, za przebieg spotkań ani za
          rozliczenia między Użytkownikami. Odpowiada za usunięcie treści niezgodnej z prawem po jej zgłoszeniu, na
          zasadach z przepisów.
        </p>
        <p className={TEXT}>11.3. Użytkownik odpowiada za treści, które dodaje, i za swoje działania w gooo.</p>
        <p className={TEXT}>
          11.4. Postanowienia Regulaminu nie ograniczają praw konsumenta, które przysługują mu z mocy prawa.
        </p>
      </Section>

      <Section number={12}>
        <p className={TEXT}>
          12.1. Reklamację dotyczącą działania gooo albo decyzji Administratora (np. usunięcia treści, zawieszenia Konta)
          zgłoś na [E-MAIL] albo listownie na [ADRES].
        </p>
        <p className={TEXT}>12.2. Podaj adres e-mail Konta, opis problemu i to, czego oczekujesz.</p>
        <p className={TEXT}>
          12.3. Odpowiemy w ciągu 14 dni od otrzymania reklamacji, na adres e-mail, z którego ją wysłano.
        </p>
        <p className={TEXT}>
          12.4. Konsument może skorzystać z pozasądowych sposobów rozwiązywania sporów, np. z pomocy miejskiego lub
          powiatowego rzecznika konsumentów albo Inspekcji Handlowej.
        </p>
      </Section>

      <Section number={13}>
        <p className={TEXT}>
          13.1. Zasady przetwarzania danych osobowych opisuje{" "}
          <Link to={PRIVACY_PATH} className={TEXT_LINK}>
            Polityka prywatności
          </Link>
          .
        </p>
        <p className={TEXT}>
          13.2. Pliki cookie i pamięć przeglądarki opisuje{" "}
          <Link to={COOKIES_PATH} className={TEXT_LINK}>
            Polityka cookies
          </Link>
          . Ustawienia plików cookie zmienisz w Konto → Informacje.
        </p>
      </Section>

      <Section number={14}>
        <p className={TEXT}>
          14.1. Administrator może zmienić Regulamin z ważnych powodów, np. zmiany prawa albo funkcji gooo.
        </p>
        <p className={TEXT}>
          14.2. O zmianie informujemy co najmniej 14 dni wcześniej — w gooo i e-mailem. Jeśli nie zgadzasz się ze zmianą,
          możesz przed jej wejściem w życie poprosić o usunięcie Konta.
        </p>
        <p className={TEXT}>
          14.3. W sprawach nieuregulowanych stosuje się prawo polskie, z zachowaniem praw konsumenta wynikających z prawa
          jego kraju.
        </p>
        <p className={TEXT}>14.4. Regulamin obowiązuje od [DATA WEJŚCIA W ŻYCIE].</p>
      </Section>
    </article>
  );
}

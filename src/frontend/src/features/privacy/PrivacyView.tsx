const CARD = "rounded-[22px] border border-line bg-paper p-5";
const HEADING = "m-0 text-lg font-extrabold text-ink";
const TEXT = "mt-1.5 text-[14px] leading-relaxed text-ink";
const LIST = "mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-relaxed text-ink";

/** The public privacy policy (/privacy). The bracketed placeholders are
 * filled in by the owner before analytics is switched on in production. */
export function PrivacyView() {
  return (
    <article className="mx-auto flex w-full max-w-130 flex-col gap-3.5 px-4.5 pt-4 pb-8 font-sans text-ink">
      <header className="px-1">
        <h1 className="m-0 font-serif text-[28px] font-extrabold text-ink">Polityka prywatności</h1>
        <p className="mt-1 text-[14px] text-ink-soft">Jakie dane zbieramy, po co i jak długo je trzymamy.</p>
      </header>

      <section aria-labelledby="privacy-admin" className={CARD}>
        <h2 id="privacy-admin" className={HEADING}>
          1. Kto jest administratorem danych?
        </h2>
        <p className={TEXT}>
          Administratorem Twoich danych jest [NAZWA ADMINISTRATORA], [ADRES]. W sprawach danych osobowych napisz na
          adres [E-MAIL].
        </p>
      </section>

      <section aria-labelledby="privacy-account" className={CARD}>
        <h2 id="privacy-account" className={HEADING}>
          2. Dane konta i logi serwera
        </h2>
        <p className={TEXT}>
          Dane konta (adres e-mail, profil, rzeczy, grupy, spotkania i wiadomości) przetwarzamy, żeby świadczyć usługę,
          z której korzystasz (art. 6 ust. 1 lit. b RODO).
        </p>
        <p className={TEXT}>
          Serwer zapisuje krótkotrwałe logi techniczne (adres IP, przeglądarka) dla bezpieczeństwa. Trzymamy je przez
          [OKRES] (art. 6 ust. 1 lit. f RODO).
        </p>
      </section>

      <section aria-labelledby="privacy-stats" className={CARD}>
        <h2 id="privacy-stats" className={HEADING}>
          3. Statystyki
        </h2>
        <ul className={LIST}>
          <li>Nie używamy plików cookie do statystyk.</li>
          <li>Na potrzeby statystyk nic nie zapisujemy na Twoim urządzeniu.</li>
          <li>Statystyki nie przechowują adresu IP ani informacji o przeglądarce.</li>
          <li>
            Każde wyświetlenie strony trafia do naszego własnego serwera (<code>/api/visits</code>), nigdy do nikogo
            innego.
          </li>
          <li>
            Zapisujemy oglądane strony, domenę, z której przyszedłeś(-aś), i parametry kampanii, razem z losowym
            identyfikatorem wizyty, który istnieje tylko w otwartej karcie.
          </li>
          <li>Zapisujemy też aktywność zalogowanego konta.</li>
          <li>Pojedyncze zapisy usuwamy po 60 dniach; zostają tylko zbiorcze liczby.</li>
          <li>Podstawa prawna: nasz prawnie uzasadniony interes (art. 6 ust. 1 lit. f RODO).</li>
        </ul>
      </section>

      <section aria-labelledby="privacy-search" className={CARD}>
        <h2 id="privacy-search" className={HEADING}>
          4. Wyszukiwane frazy
        </h2>
        <p className={TEXT}>
          Wyszukiwane frazy przechowujemy do 60 dni razem z identyfikatorem wizyty. Dlatego można je powiązać z innymi
          stronami tej samej wizyty, a jeśli ktoś był wtedy zalogowany — także z jego kontem.
        </p>
        <p className={TEXT}>
          W statystykach pokazujemy tylko zbiorcze frazy. Fraza pojawia się w statystykach dopiero, gdy wystąpi w co
          najmniej 3 różnych wizytach. Frazy z ciągami cyfr albo ze znakiem „@” pomijamy.
        </p>
      </section>

      <section aria-labelledby="privacy-organizers" className={CARD}>
        <h2 id="privacy-organizers" className={HEADING}>
          5. Co widzą organizatorzy?
        </h2>
        <p className={TEXT}>Organizatorzy widzą tylko liczby dotyczące ich własnych grup i spotkań.</p>
      </section>

      <section aria-labelledby="privacy-services" className={CARD}>
        <h2 id="privacy-services" className={HEADING}>
          6. Usługi zewnętrzne
        </h2>
        <ul className={LIST}>
          <li>Google — logowanie, mapy i czcionki.</li>
          <li>Mailgun — wysyłka e-maili.</li>
          <li>DigitalOcean Spaces — przechowywanie zdjęć.</li>
          <li>[DOSTAWCA HOSTINGU] — hosting serwera; przetwarza też logi serwera.</li>
        </ul>
      </section>

      <section aria-labelledby="privacy-rights" className={CARD}>
        <h2 id="privacy-rights" className={HEADING}>
          7. Twoje prawa
        </h2>
        <p className={TEXT}>
          Masz prawo dostępu do swoich danych, ich sprostowania, usunięcia i wniesienia sprzeciwu. Napisz na [E-MAIL].
        </p>
        <p className={TEXT}>
          Sprzeciw zgłoś mailem — usuniemy wszystkie pojedyncze zapisy z wizyt, w których korzystano z Twojego konta,
          łącznie z wyszukiwaniami.
        </p>
      </section>

      <section aria-labelledby="privacy-changes" className={CARD}>
        <h2 id="privacy-changes" className={HEADING}>
          8. Zmiany
        </h2>
        <p className={TEXT}>Data ostatniej zmiany: [DATA OSTATNIEJ ZMIANY]</p>
      </section>
    </article>
  );
}

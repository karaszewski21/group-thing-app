# Changelog

## Unreleased

- sceny grup zastępują układy krąg, boisko i stół: organizator wybiera scenę dla grupy i może ją zmienić dla pojedynczego terminu; istniejące grupy nie mają sceny (ani wizualizacji), dopóki organizator jej nie wybierze albo admin nie ustawi domyślnej sceny
- wyszukiwarka pokazuje spotkania, grupy i organizacje jako kafelki 4:5 (scena, baner wydarzenia albo okładka i logo organizacji)
- sekcja „Spotkania” na stronie Start też pokazuje spotkania jako kafelki 4:5, tak jak wyszukiwarka
- admin ma plugin „Sceny” do tworzenia i edycji szablonów scen oraz, w ustawieniach (`/admin/settings`), domyślną scenę i awatar spotkania
- każdy zalogowany użytkownik ma własną bibliotekę scen: „Moje sceny” na koncie (`/scenes`) pokazuje jego sceny i sceny systemowe; „＋ Nowa scena” otwiera kreator na całą stronę (`/scenes/new`, potem `/scenes/<id>`), w którym układa miejsca, dodaje tło z kadrowaniem i awatar sceny; każda zmiana zapisuje się sama, a „Usuń scenę” pokazuje, ile grup i terminów jej używa
- własne sceny można wybrać w każdej swojej grupie i terminie: picker to jedna lista przewijana w poziomie (najpierw własne sceny, potem systemowe, bez podziału na sekcje) z linkiem „＋ Utwórz własną scenę” (wpisane dane formularza zostają po powrocie); zmiana sceny w kreatorze od razu zmienia wszystkie grupy i terminy, które jej używają; po usunięciu sceny termin pokazuje scenę grupy, a grupa scenę domyślną
- współorganizator może zostawić albo zmienić scenę innego organizatora przypisaną do wspólnej grupy, ale nie może jej edytować ani użyć gdzie indziej
- własne sceny nie są moderowane; admin widzi je w „User scenes” (`/admin/user-scenes`) i może je zablokować — zablokowana scena nigdzie się nie wyświetla (zamiast niej scena grupy albo domyślna), właściciel nie może jej edytować ani wybrać w nowej grupie, może ją tylko usunąć
- admin ustawia w `/admin/settings` „Limit scen na użytkownika” (0–100, domyślnie 20; 0 wyłącza dodawanie); obniżenie limitu zostawia istniejące sceny
- adres strony pluginu w panelu admina (`/admin/plugins/…`) podąża za ekranem pluginu, więc odświeżenie albo udostępniony link otwiera ten sam szablon sceny
- maile z Gooo: potwierdzenie adresu e-mail (link po rejestracji, baner na stronie Start i ponowna wysyłka w ustawieniach), reset hasła („Nie pamiętasz hasła?” przy logowaniu, także dla kont Google, które mogą tak ustawić pierwsze hasło) z potwierdzeniem zmiany hasła oraz powiadomienia o rezerwacjach, wymianach i rzeczach z listy „Szukam” (najwyżej jeden mail dziennie na jedno „Szukam”, bez wysyłki w nocy); maile przychodzą tylko na potwierdzony adres
- ustawienia powiadomień e-mail w `/settings` (pozycja „Powiadomienia e-mail” na stronie konta): przełącznik „Wszystkie powiadomienia e-mail”, osobne przełączniki dla „Rezerwacji i wymian” i „Szukam” oraz wypis jednym kliknięciem z każdego maila (`/unsubscribe`, z kategorii albo ze wszystkich)
- punkty i reputacja za oddawanie, wymiany i obecność: przedmiot oddany za darmo daje punkty i reputację równe jego wartości (20/40/60), wymiana daje punkty obu stronom, a oddanie rzeczy z listy „Szukam” odbiorcy daje premię; obowiązuje limit nagród na parę osób, a w obrębie rodziny punkty nie są przyznawane
- strona `/points` z saldem, reputacją i historią punktów, widoczna tylko dla właściciela (dwa kafelki „punktów” i „reputacji” nad menu strony konta prowadzą do niej)
- terminy za punkty mają plakietkę z liczbą punktów za obecność: „+N pkt” na kafelku w wyszukiwarce i „+N pkt za obecność” na publicznej stronie terminu
- publiczna strona `/about/points` wyjaśnia, czym są punkty i reputacja, jak je zdobyć i co będzie można z nimi zrobić
- klasa wielkości kategorii (mała, średnia, duża, domyślnie dziedziczona z kategorii nadrzędnej), z której wynika wartość punktowa przedmiotu
- konfiguracja punktów w panelu admina (`/admin/points`): wartości bazowe, mnożniki stanu, nagrody, poziomy punktów za obecność, limit miesięczny i ochrona przed nabijaniem
- potwierdzanie obecności przez organizatora z automatycznym zamknięciem listy: organizator wybiera poziom punktów za obecność, zaznacza obecnych i zatwierdza listę, a po kilku dniach (domyślnie 7) lista zamyka się sama; organizatorzy nie dostają punktów za własny termin
- organizator może deklarować przedmioty na terminy swojej grupy
- globalna wyszukiwarka `/search` (przedmioty oraz spotkania, grupy i organizacje), dostępna także dla gości; API `GET /api/public/search`
- opis grupy (do 500 znaków, moderowany)
- `GET /api/categories` jest publiczne (bez logowania); goście dostają `product_count` = 0
- `/api/products?search=` traktuje `%` i `_` dosłownie
- w wyszukiwarce filtry dat zawężają także grupy (do tych z najbliższym terminem w zakresie)
- data rezerwacji przedmiotu w wynikach wyszukiwania jest ukryta przed gośćmi
- wyszukiwarka zwraca najwyżej 50 stron wyników (`page` > 50 → 400); zbyt długie zapytanie kończy się po 3 s komunikatem 503
- nginx ogranicza `/api/public/search` i `/api/categories` do 5 zapytań/s na adres IP (z zapasem 20); po przekroczeniu zwraca 429 z polskim komunikatem
- analityka bez ciasteczek, włączana jednym przełącznikiem `ANALYTICS_ENABLED` (domyślnie wyłączona): przeglądarka wysyła odsłony stron na własny serwer (`POST /api/visits`, bez adresu IP i informacji o przeglądarce, z losowym identyfikatorem wizyty żyjącym tylko w otwartej karcie), a logowania, rejestracje i wyszukiwania są zapisywane po stronie serwera; pojedyncze zapisy są usuwane po 60 dniach, zostają tylko dzienne sumy
- admin ma stronę „Analityka” (`/admin/analytics`, w menu „Przegląd”): wskaźniki za 7, 30 albo 90 dni z porównaniem do poprzedniego okresu, aktywni użytkownicy, lejki aktywacji i wizyty, rynek (wystawione, zarezerwowane, przekazane), źródła ruchu, kampanie i najczęstsze frazy wyszukiwania (fraza pojawia się dopiero, gdy wystąpi w co najmniej 3 różnych wizytach)
- admin po wejściu na `/admin` (i po zalogowaniu) trafia na „Analitykę”; osoby z samym zarządzaniem pluginami nadal na „Produkty”
- prowadzący grupę widzi jej statystyki (`/groups/<id>/stats`, link „📊 Statystyki” na stronie grupy, „Statystyki” w „Moich grupach” i „Statystyki tego spotkania” na liście uczestników): odsłony, wizyty, zapisy, obecni, powracający uczestnicy, przekazane rzeczy i źródła ruchu, bez imion i nazwisk
- statystyki organizacji mają sekcję „Twoja strona (90 dni)” z odsłonami, wizytami i źródłami ruchu
- nowa strona „Polityka prywatności” (`/privacy`), link „Prywatność” w stopce i informacja pod przyciskiem rejestracji; adres `privacy` jest zarezerwowany dla organizacji

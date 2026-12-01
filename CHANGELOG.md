# Changelog

## Unreleased

- sceny grup zastępują układy krąg, boisko i stół: organizator wybiera scenę dla grupy i może ją zmienić dla pojedynczego terminu; istniejące grupy nie mają sceny (ani wizualizacji), dopóki organizator jej nie wybierze albo admin nie ustawi domyślnej sceny
- wyszukiwarka pokazuje spotkania, grupy i organizacje jako kafelki 4:5 (scena, baner wydarzenia albo okładka i logo organizacji)
- sekcja „Spotkania” na stronie Start też pokazuje spotkania jako kafelki 4:5, tak jak wyszukiwarka
- admin ma plugin „Sceny” do tworzenia i edycji szablonów scen oraz, w ustawieniach (`/admin/settings`), domyślną scenę i awatar spotkania
- organizator może dostosować scenę grupy albo pojedynczego terminu („🎨 Dostosuj scenę” w edycji grupy, „🎨 Dostosuj dla tego terminu” w edycji terminu): przestawia miejsca, zmienia liczbę osób, resztę i rozmiar awatarów, wgrywa własne tło z kadrowaniem i przyciemnieniem 0–60 % (miejsca dostają wtedy jasne podkładki) oraz własny awatar sceny na kafle; każda zmiana zapisuje się sama, a okno zamyka przycisk „Gotowe”
- pierwsza zmiana sceny terminu kopiuje scenę grupy (szablon, układ, tło i awatar), potem termin zmienia się niezależnie; „Przywróć szablon” usuwa dostosowanie od razu, „Jak w grupie” na dostosowanym terminie usuwa własny układ i obrazy terminu po „Zapisz”, a zmiana szablonu przy dostosowanym układzie zastępuje tylko układ miejsc (tło i awatar zostają)
- własne tło i awatar sceny widać od razu po wgraniu (bez czekania na moderację); admin może je zdjąć w `/admin/photos` (etykieta „Scene: <grupa>” albo „Scene: <grupa> · term <data>”), wtedy scena wraca do obrazu szablonu, a organizator widzi „Odrzucone” w kreatorze (bez powiadomienia); zdjęcie obrazu grupy nie zdejmuje jego kopii w terminach — admin odrzuca je osobno
- w grupie prywatnej własne tło i awatar sceny widzą tylko członkowie i organizatorzy; pozostali widzą obrazy szablonu z układem grupy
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

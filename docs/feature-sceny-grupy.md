# Sceny grupy: szablony admina, edytor miejsc i awatar spotkania

> Wejście dla `/maister:development`.
> **Faza 1 jest zrealizowana** (zadanie `.maister/tasks/development/2026-11-30-group-scenes/`). Decyzje podjęte w trakcie zmieniły pkt 2–9 tego dokumentu: bez startowych szablonów, scena grupy opcjonalna, domyślna scena admina, istniejące grupy bez mapowania, migracje 0115–0118. Wiążący opis fazy 1 to `implementation/spec.md` tego zadania. **Wejściem dla fazy 2 był pkt 10.**
> **Faza 2 (dostosowanie sceny grupy lub terminu przez organizatora) została zastąpiona fazą 3** — decyzja właściciela z 2026-12-01, przed wydaniem fazy 2. Faza 3 to **biblioteka scen użytkownika** (zadanie `.maister/tasks/development/2026-12-01-user-scene-library/`, migracje `0119_user_scene_library` i `0120_user_scene_indexes`); jej wiążący opis to `implementation/spec.md` tego zadania. Pkt 10–12 streszczają fazę 3; wszystko z fazy 2 usunięto z kodu.
> Makieta wyglądu scen i edytora: [docs/mockups/sceny-grupy.html](mockups/sceny-grupy.html). Rysunki i współrzędne startowych szablonów pochodzą z tej makiety (tam w formacie 16:10; tu przeliczamy je na 4:5, pkt 6.3). Model danych opisany niżej ma pierwszeństwo przed makietą.
> Projekt ekranów (edytor admina, awatar, picker, termin, kafel spotkania w wyszukiwarce): canvas „Sceny grupy”, <https://claude.ai/artifact/4q1zUhvwQqxXztdNDFddWo>

## 1. Cel

Wizualizacja grupy na ekranie **terminu spotkania** wygląda jak prawdziwe miejsce spotkania: ognisko, boisko, klasa, salon, choinka. Sceny dotyczą tylko terminów spotkań grup. Wydarzenia (`app/events`) nie mają scen. Zostają przy własnym banerze, a ta specyfikacja zmienia tylko ich kafel w wyszukiwarce (pkt 7.5), żeby pasował do siatki z terminami.

Sceny nie są zaszyte w kodzie:

- **Admin** tworzy i publikuje **szablony scen** w **kreatorze scen**: wgrywa tło i rozstawia punkty. Kreator jest pluginem (`plugins/scenes`), który aplikacja otwiera w iframe (pkt 2.1).
- **Organizator** wybiera szablon jako **scenę domyślną grupy**. **Termin może ją nadpisać** innym szablonem, np. ognisko tylko na wakacyjnym spotkaniu.
- W fazie 3 **każdy zalogowany użytkownik** tworzy w **tym samym kreatorze** własne sceny (z własnym tłem i awatarem) i wybiera je w swoich grupach i terminach.

**Scena** = tło + **układ punktów**:

| Punkt | Ile | Rola |
|---|---|---|
| **Organizator** (punkt główny) | dokładnie 1 | miejsce osoby prowadzącej |
| **Miejsca** | 1–100 | po jednej rodzinie na miejsce, w kolejności zapełniania |
| **Reszta** | dokładnie 1 | kółko „+N” z osobami, które nie zmieściły się na miejscach |

Wszystkie trzy rodzaje punktów przesuwa się przeciąganiem.

**Jeden format: 4:5** (szerokość : wysokość, pionowy). Scena ma te same proporcje na komputerze i na telefonie (układ współrzędnych 160 × 200). **Awatar sceny** też ma proporcje 4:5:
- domyślnie jest to tło sceny w jej kadrowaniu;
- admin może wgrać inny obraz awatara.

Awatar pokazujemy na kaflu terminu w wyszukiwarce (scena terminu, czyli nadpisana albo domyślna grupy) i na karcie grupy (scena domyślna grupy).

## 2. Zakres

**Faza 1, to zadanie:**
- szablony scen w bazie aplikacji (format 4:5);
- plugin `plugins/scenes` z kreatorem dla admina (tło, pola, suwaki, przeciąganie, awatar), otwierany w panelu admina przez punkt `menu.main`;
- seed startowych szablonów z makiety;
- wybór szablonu przez organizatora: scena domyślna grupy oraz opcjonalne nadpisanie w terminie (picker w formularzach aplikacji, bez iframe);
- renderer sceny w widoku terminu, widoku publicznym i miniaturze;
- awatar sceny na kaflu terminu w wyszukiwarce i na karcie grupy;
- migracja istniejących grup.

**Faza 3, osobne zadanie (pkt 10; zastąpiła niewydaną fazę 2):**
- biblioteka własnych scen każdego zalogowanego użytkownika (`/scenes`) i kreator na całą stronę (punkt rozszerzenia `scene.editor`), z autozapisem;
- własne sceny w pickerze grupy i terminu obok scen systemowych;
- limit scen na użytkownika i blokowanie scen przez admina (bez moderacji obrazów).

**Poza zakresem:**
- wydarzenia poza wyszukiwarką: ich baner, strona i formularz zostają bez zmian (baner wydarzenia jest tylko przycinany do 4:3 w kaflu);
- osobny układ na telefon;
- generowanie obrazów przez AI w aplikacji;
- przypisywanie konkretnej rodziny do konkretnego miejsca;
- ręczna zmiana kolejności zapełniania (kolejność = kolejność dodania punktów);
- animacje.

### 2.1 Podział: kreator w pluginie, reszta w aplikacji

| Część | Gdzie | Dlaczego |
|---|---|---|
| Kreator scen (edycja układu, tła, awatara) | **plugin** `plugins/scenes` w iframe | jedna duża strona naraz, iframe nie przeszkadza; kreator da się wymienić lub wyłączyć |
| Dane: szablony, przypisanie do grupy i terminu | **aplikacja**: tabela `scene_templates`, kolumny `groups.scene_template_id` i `terms.scene_template_id` | walidacja (`SceneLayout`), uprawnienia, klucze obce, jedno zapytanie w wyszukiwarce |
| Upload tła i awatara | **aplikacja** (`app/storage`; obrazy scen użytkowników w fazie 3 bez moderacji); plugin wysyła plik przez `uploadImage` | plugin nie ma dostępu do storage ani moderacji |
| Wybór sceny (picker) | **aplikacja**: formularz grupy i formularz terminu | to tylko wybór id; zapis razem z formularzem, pełna dostępność bez granicy iframe |
| Wyświetlanie (termin, widok publiczny, miniatura, kafel w wyszukiwarce, karta grupy) | **aplikacja** | w listach iframe odpada: N stron naraz, link na całej karcie, brak automatycznej wysokości |

**Komunikacja pluginu z aplikacją** (istniejące mechanizmy `plugins/host/PluginMessageHandler.ts`):
- `pluginFetch`: odczyt i zapis przez `/api/...` aplikacji z tokenem zalogowanej osoby; aplikacja sprawdza uprawnienia jak przy każdym innym wywołaniu;
- `uploadImage`: upload tła i awatara, tylko na adresy z `UPLOAD_IMAGE_RULES`;
- `done`: plugin kończy pracę (kreator scen go nie używa: u admina i na stronie `/scenes/<id>` z kreatora wychodzi się nawigacją aplikacji, pkt 10.3);
- **nowy** komunikat `saveState` (`{ state: "idle" | "saving" | "error" }`, fire-and-forget): aplikacja włącza `useNavigationGuard`, gdy zapis trwa albo się nie udał (pkt 5.4).

**Dlaczego nie `plugin_data` / `plugin_objects`:**
- `PUT /api/plugins/{id}/objects/*` i `…/products/{id}/data` wymagają tylko `EDIT` (wiersze 18–19 macierzy), więc każdy zalogowany mógłby zmienić scenę cudzej grupy;
- JSONB nie ma walidacji, a dane rysuje aplikacja (także w wyszukiwarce);
- grupa i termin muszą **wskazywać** szablon, żeby zmiana szablonu przez admina od razu działała (pkt 6.4); klucz obcy w kolumnie jest czytelniejszy niż id w JSON-ie;
- wyszukiwarka łączy szablon w tym samym zapytaniu (pkt 7.5).

**Wspólna geometria:** czyste funkcje (`seatFamilies`, kadrowanie `imageBox`, `addSlot`, nachodzenie, zmiana `total`/`rest`) leżą w jednym pliku aplikacji `src/frontend/src/features/scenes/sceneLayout.ts`. Plugin importuje go ścieżką względną (Vite), tak jak aplikacja importuje dziś `plugins/server-sdk.ts`, bez kopii. Podgląd w kreatorze korzysta z tego samego `SceneView` albo jego odpowiednika z tych funkcji (do ustalenia w analizie, pkt 12).

## 3. Stan obecny

- **Backend:** `GroupLayoutMode` (`CIRCLE` / `PITCH` / `TABLE`) i kolumna `groups.layout_mode` (`_enum_column(…, 10)`, `native_enum=False`, bez CHECK, migracja `0035`).
  - Pole jest w `GroupResponse` i `UpdateGroupRequest`. `UpdateGroupRequest` wymaga `name`, `layout_mode` / `visibility` stosuje, gdy są non-null, a resztę pól według `model_fields_set`.
  - Jest też w widoku publicznym (`groups/application/public_view.py`, `groups/schemas.py`) i w `pages/` (`organization_page.py`, `pages/schemas.py`).
- **Frontend:**
  - `features/terms/components/visualization/` (`GroupVisualization`, `CircleLayout`, `PitchLayout`, `TableLayout`, `FamilySlot`, `GhostSeat`, `OrganizerAvatar`);
  - `utils/layoutPositions.ts`;
  - `GroupFormFields.tsx` (select trybu), `CircleVisualMini.tsx`, `TermVisualization.tsx`, `termViewModel.ts` (`buildVisualizationFamilies`), `api/groups.ts`;
  - panel admina pod `src/app/admin/(shell)/` (categories, groups, photos, points…).
- **Wyszukiwarka:**
  - [MeetingResultTile.tsx](../src/frontend/src/features/search/MeetingResultTile.tsx) pokazuje dziś termin i wydarzenie jako wiersz z zieloną kartką kalendarza;
  - `TermMeta` (`starts_at`, `place`, `in_my_groups`, `attendance_points`) w [app/search/schemas.py](../src/backend/app/search/schemas.py);
  - limit ≤ 7 zapytań na tryb.
- **Media:**
  - `app/media/` (tabela `media` przypięta do `party_id`, sloty LOGO / AVATAR / COVER / GALLERY, moderacja PENDING → APPROVED, rendition `w1600.webp` / `w400.webp`);
  - `app/storage/` (`MAX_UPLOAD_BYTES` = 15 MB).
- **Pluginy:**
  - pluginy to osobne aplikacje Vite w `plugins/<id>/` z `manifest.json` (punkty rozszerzenia), uruchamiane w iframe przez `plugins/slots/PluginFrame.tsx`; przewodnik w `plugins/CLAUDE.md`;
  - punkty rozszerzenia w `plugins/extensionPoints.ts`: `menu.main` (strona pod `/admin/plugins/<id>/…`, `features/admin/PluginPageRoute.tsx`), `product.detail.tabs`, `product.detail.info`, `product.list.filters`, `add.event`;
  - komunikaty `pluginFetch` (tylko `/api/…`), `uploadImage` (lista `UPLOAD_IMAGE_RULES`, dziś tylko baner wydarzenia), `done`, `getToken`;
  - produkcyjny `docker-compose.yml` nie serwuje dziś żadnego pluginu (porty :3001–:3004 tylko w `npm run dev:all`).
- **Migracje:** ostatnia to `0114_featured_items`, więc sceny zaczynają od `0115`. Przed implementacją trzeba sprawdzić, czy numery są nadal wolne.
- **Do zachowania:**
  - `FamilySlot` z markerami „udostępnia / przynosi”;
  - `OrganizerAvatar`;
  - `GhostSeat`;
  - „Nikt się jeszcze nie zapisał”;
  - `ExchangeLegend`;
  - zaznaczanie rodziny (przewija do wpisu na liście uczestników).
- **Do usunięcia:**
  - trzy komponenty layoutów;
  - `layoutPositions.ts`;
  - `getStableSlotOrder`;
  - `GHOST_SEATS = 8`;
  - enum `GroupLayoutMode` (po migracji).

## 4. Układ punktów (wspólny format)

### 4.1 JSON

Ten sam kształt trzymamy w szablonie admina (faza 1) i we własnej scenie użytkownika (faza 3, ta sama tabela):

```json
{
  "total": 30,
  "rest": 10,
  "seat_size": 4.0,
  "organizer": [80, 72],
  "rest_point": [142, 138],
  "seats": [[91.0, 135.1], [69.0, 135.1], "… razem 20"]
}
```

| Pole | Znaczenie | Zakres |
|---|---|---|
| `total` | **„Liczba osób”**, czyli przewidywana wielkość grupy, dla której projektujemy scenę | 1–100 |
| `rest` | **„Reszta”**, czyli ile z `total` nie ma własnego miejsca i trafia do punktu reszty | 0 … `total − 1` |
| `seats` | pozycje miejsc w kolejności zapełniania; **długość = `total − rest`** | 1–100 elementów |
| `seat_size` | promień awatara w jednostkach sceny | 2,0–8,0 |
| `organizer`, `rest_point`, każdy element `seats` | `[x, y]` w układzie sceny 160 × 200 | x 4–156, y 4–196, zaokrąglenie do 0,1 |

Scena ma zawsze proporcje 4:5, a punkt (0, 0) to lewy górny róg. Współrzędne nie zależą od ekranu.

Walidacja jest w Pydantic (`SceneLayout`) i obejmuje wszystkie reguły z tabeli, łącznie z warunkiem `len(seats) == total − rest`. Odpowiedzi 400 są po polsku.

### 4.2 Jak układ działa przy wyświetlaniu

`S = len(seats)`, `n` = liczba zapisanych rodzin:
- **`n ≤ S`:** rodziny siadają na `seats[0…n−1]`, pozostałe miejsca to puste kółka (`GhostSeat`), a punkt reszty jest ukryty.
- **`n > S`:** wszystkie `S` miejsc jest zajętych, a punkt reszty pokazuje **„+(n − S)”**. Liczba wynika z faktycznie zapisanych osób, więc może być większa niż `rest`.
- **Kolejność pierwszeństwa** (czysta funkcja, `sceneLayout.ts::seatFamilies`):
  1. rodzina oglądającego;
  2. rodziny z `sharesItem || bringsItem`;
  3. reszta w kolejności zapisu.

  Pole `isViewer` dochodzi do `VisualizationFamily`. Źródło id party oglądającego trzeba ustalić w analizie, bo `buildVisualizationFamilies` dostaje dziś tylko `PublicCircleResponse`.
- **Punkt reszty** to `<button aria-label="Pokaż N kolejnych osób">`, który wywołuje `onShowAll()`. `TermVisualization` przewija wtedy do listy uczestników i ustawia na niej focus.

## 5. Kreator sceny (plugin `plugins/scenes`)

Plugin to aplikacja Vite według `plugins/CLAUDE.md` (style `plugin-ui.css`, SDK z `plugins/sdk.ts`), w dev na porcie **:3005** i z wpisem w `npm run dev:all`.

**Manifest:**

| Punkt | Ścieżka | Faza | Kontekst |
|---|---|---|---|
| `menu.main`, etykieta „Sceny” | `/` (lista), `/templates/:id` (edycja) | 1 | brak |
| `scene.editor` (nowy) | `/mine/new` (tworzy szkic), `/mine/:id` (edycja własnej sceny) | 3 | brak (id sceny w ścieżce) |

Komponent `plugins/scenes/src/components/SceneEditor.tsx` z propsami `value: SceneLayout`, `onChange` i `background`. Ten sam komponent działa u admina (faza 1) i we własnych scenach użytkownika (faza 3, `TemplateEditPage` w trybie `own`). Geometria pochodzi ze wspólnego `sceneLayout.ts` (pkt 2.1).

### 5.1 Pola i suwaki

| Kontrolka | Działanie |
|---|---|
| **Liczba osób** (pole, 1–100) | Zwiększenie podnosi `rest`, a miejsca się nie zmieniają. Zmniejszenie najpierw obniża `rest`; gdy `rest = 0`, usuwa miejsca od końca. |
| **Reszta** (pole, 0 … liczba osób − 1) | Ustawia podział wprost; miejsca dodają się lub usuwają jak przy suwaku 2. |
| **Suwak 1, „Rozmiar awatarów”** (2,0–8,0) | Zmienia `seat_size`. Pozycje się nie zmieniają. |
| **Suwak 2, „Miejsca ↔ reszta”** (0 … liczba osób − 1, w prawo = więcej miejsc) | Każdy krok w prawo dodaje jedno miejsce (`rest − 1`), w lewo usuwa ostatnie miejsce (`rest + 1`). `total` się nie zmienia. |

Pola i suwak 2 to dwa widoki tej samej wartości i są zawsze zsynchronizowane. Pod nimi jest podsumowanie: „20 miejsc na scenie + reszta 10 = 30 osób”.

**Gdzie trafia nowe miejsce:** w punkt siatki co 8 jednostek najbardziej oddalony od wszystkich istniejących punktów (miejsc, organizatora i reszty). Algorytm jest w makiecie, `addSlot`; zakres siatki to 12–148 × 12–188.

### 5.2 Przeciąganie

- Wszystkie punkty (organizator ★, miejsca z numerem kolejności i reszta „+”) są uchwytami.
- Przeciąganie myszą i dotykiem: pointer events, `setPointerCapture` na kontenerze, `touch-action: none`. Pozycje są ograniczone do zakresów z pkt 4.1.
- **Klawiatura:**
  - Tab do uchwytu, Enter / Spacja zaznacza;
  - strzałki przesuwają o 1, z Shift o 5;
  - Delete / Backspace usuwa zaznaczone miejsce (to samo co krok suwaka 2 w lewo, ale dla wybranego miejsca). Organizatora i reszty nie da się usunąć.
- **Ostrzeżenie** inline, gdy dwa punkty są bliżej niż `1,9 × seat_size`, np. „Nachodzą na siebie: 3 i 7”.
- **Podgląd** na żywo przełącza między trybem edycji (uchwyty) a podglądem z przykładowymi rodzinami (awatary, „+N”, puste miejsca), z suwakiem „Zapisanych w podglądzie”.

### 5.3 Tło w edytorze

Tło jest skalowane jak `cover` do 160 × 200 i mnożone przez `zoom`:
- `scale = max(160/w, 200/h) · zoom`;
- `x = 80 − w·scale/2 + fit.x · (w·scale − 160)/2`, analogicznie y ze 100 i 200.

Kadrowanie (`background_fit = {zoom 1–2,5, x −1…1, y −1…1}`) ustawia się przeciąganiem tła i suwakami „Powiększenie / Poziomo / Pionowo”. Formuła jest w makiecie, `imageBox`.

### 5.4 Zapis

Każda zmiana zapisuje się sama (hook pluginu `useSceneAutosave`, zapytania przez `pluginFetch`), w obu trybach:

| Akcja | Moment zapisu |
|---|---|
| przeciągnięcie punktu lub tła | po puszczeniu (`pointerup`), nigdy w trakcie ruchu |
| strzałki, suwaki, pola liczbowe | 600 ms po ostatniej zmianie (debounce) |
| dodanie lub usunięcie miejsca przyciskiem / Delete, „Przywróć”, upload i usunięcie awatara | od razu |

- **Kolejka:** najwyżej jedno zapytanie naraz; nowsze zmiany nadpisują oczekujące (*latest wins*). UI zmienia się od razu (optymistycznie).
- **Status** (`aria-live`):
  - „Zapisywanie…”, potem „Zapisano”;
  - przy błędzie „Nie udało się zapisać” + „Ponów”, bez utraty lokalnego stanu;
  - przy 409 „Ktoś inny zmienił tę scenę” + „Odśwież”.
- **Wersjonowanie:** każdy zapis wysyła `expected_updated_at`, a odpowiedź zwraca nowe `updated_at` do następnego zapisu.
- **„Cofnij”** i Ctrl+Z działają dla 20 ostatnich zmian w sesji. Cofnięcie też się zapisuje.
- **Ochrona przed wyjściem:** plugin wysyła `saveState` przy każdej zmianie stanu zapisu. Aplikacja (`PluginPageRoute`, w fazie 3 strona `/scenes/<id>`) włącza `useNavigationGuard` tylko wtedy, gdy zapis trwa albo się nie udał.

### 5.5 Awatar sceny w edytorze

Sekcja „Awatar” obok sceny:
- **Podgląd 4:5** w dwóch rozmiarach (jak na kaflu terminu i jak na karcie grupy) oraz podgląd całego kafla terminu w wyszukiwarce.
- **Domyślnie** awatar to tło sceny w jego kadrowaniu (`background_fit`). Zmiana kadrowania tła od razu zmienia awatar.
- **„Wgraj inny awatar”:** obraz w dowolnych proporcjach, pokazywany w ramce 4:5 jako `object-fit: cover`. Upload idzie od razu przez `uploadImage`, z tym samym statusem zapisu.
- **„Użyj tła sceny”** usuwa wgrany awatar i wraca do domyślnego.
- Bez tła i bez wgranego awatara (np. „Krąg”) podgląd pokazuje fallback z pkt 7.5.

## 6. Szablony scen (faza 1)

### 6.1 Tabela `scene_templates`

| Kolumna | Typ | Null | Opis |
|---|---|---|---|
| `id`, `created_at`, `updated_at` | `BaseEntity` | | `updated_at` = wersja do 409 |
| `key` | `String(40)`, unikalny | nie | stały slug, np. `campfire`; używany przez seed i migrację grup |
| `name` | `String(80)` | nie | „Ognisko” |
| `category` | `SceneCategory` (StrEnum, `_enum_column`) | nie | `BASIC`, `SPORT`, `PARTY`, `SCHOOL`, `PUBLIC`, `HOLIDAYS`, `TRIP` |
| `organizer_role` | `String(40)` | tak | podpis organizatora: „trener”, „gwiazda na czubku”… |
| `layout` | `JSONB` | nie | format z pkt 4.1 |
| `background_static` | `String(120)` | tak | ścieżka statycznego pliku frontendu, np. `/scenes/campfire.svg` (seed) |
| `background_media_key` | `String(255)` | tak | klucz pliku tła w storage (upload admina) |
| `background_fit` | `JSONB` | tak | kadrowanie (pkt 5.3) |
| `avatar_media_key` | `String(255)` | tak | klucz wgranego awatara; `NULL` = awatar z tła |
| `dark` | `Boolean` | nie | ciemne tło, czyli jasne obrysy pustych miejsc |
| `is_published` | `Boolean` | nie | widoczny dla organizatorów |
| `sort_order` | `SmallInteger` | nie | kolejność w kategorii |

- CHECK pilnuje, że ustawione jest najwyżej jedno z `background_static` / `background_media_key`. Gdy oba są puste, tło jest neutralne.
- Nazwy kategorii w UI: Podstawowe, Sport, Przyjęcia, Szkoła, Miejsca publiczne, Święta, Wyjazdy i plener.

### 6.2 Tło i awatar szablonu

- **Upload tła:** `POST /api/admin/scene-templates/{id}/background`.
- **Upload awatara:** `POST /api/admin/scene-templates/{id}/avatar`. **„Użyj tła sceny”:** `DELETE /api/admin/scene-templates/{id}/avatar`.
- Oba uploady są multipart, z limitem `MAX_UPLOAD_BYTES`. Kreator wysyła je przez `uploadImage`, więc oba adresy trafiają do `UPLOAD_IMAGE_RULES` (JPEG / PNG / WebP, limit jak w backendzie).
- Pliki przechodzą przez `app/storage` (`images`, rendition `w1600.webp` + `w400.webp`). **Bez moderacji**, bo admin to zaufany autor.
- Stary plik jest usuwany przez outbox `storage.objects_delete`, tak jak przy podmianie mediów.
- **Seed** korzysta z plików SVG w `src/frontend/public/scenes/<key>.svg` (viewBox 160 × 200), więc migracja nie musi niczego wgrywać do storage.

### 6.3 Startowe szablony (seed)

Seedujemy 18 opublikowanych szablonów: 17 scen z makiety oraz neutralny **„Krąg”** (kategoria `BASIC`, bez tła) dla dzisiejszych grup `CIRCLE`.

- **Przejście z makiety (16:10) na 4:5:**
  - rysunki z makiety (funkcje `draw`) eksportujemy do SVG z viewBox `0 0 160 176`, dorysowując po 50 jednostek tła u góry i u dołu (niebo, podłoga, trawa), bez rozciągania. Warto przy tym rozsunąć rysunek w pionie tam, gdzie pusta przestrzeń wygląda źle;
  - punkty z makiety przesuwamy o +50 w osi y (`y' = y + 50`); admin może je potem rozsunąć w edytorze.
- **Wartości układów** (punkty, organizator, kolejność) bierzemy z makiety (`LAYOUTS` + `ARTS`) w formacie z pkt 4.1, z `rest = 0` i `total = len(seats)`.
- **Punkt reszty** dla każdego szablonu ustawiamy w prawym dolnym rogu wolnej przestrzeni sceny. Konkretne pozycje ustala implementujący, sprawdzając nachodzenie (pkt 5.2).
- **Awatary seedów** to ich tła (bez wgranych plików).
- **Dane** leżą w `src/backend/alembic/data/scene_templates.json` (zgodnie ze standardem seedów: plik danych + README ze źródłem).

| key | Nazwa | Kategoria | Miejsc | Organizator |
|---|---|---|---|---|
| `ring` | Krąg | BASIC | 12 | — |
| `football` | Boisko piłkarskie | SPORT | 12 | trener |
| `tennis` | Kort tenisowy | SPORT | 12 | sędzia |
| `volleyball` | Siatkówka | SPORT | 12 | sędzia |
| `basketball` | Koszykówka | SPORT | 12 | trener |
| `pool` | Basen | SPORT | 12 | ratownik |
| `round_table` | Stół okrągły | PARTY | 12 | gospodarz |
| `feast` | Stół biesiadny | PARTY | 17 | gospodarz |
| `living_room` | Salon | PARTY | 12 | gospodarz |
| `classroom` | Klasa | SCHOOL | 40 | nauczyciel |
| `aula` | Aula | SCHOOL | 40 | prowadzący |
| `concert` | Sala koncertowa | PUBLIC | 40 | dyrygent |
| `garden` | Ogród | PUBLIC | 12 | gospodarz |
| `campfire` | Ognisko | PUBLIC | 12 | prowadzący |
| `christmas_tree` | Choinka | HOLIDAYS | 20 | gwiazda na czubku |
| `easter` | Pisanki w koszyku | HOLIDAYS | 22 | zajączek |
| `bus` | Autobus | TRIP | 28 | przewodnik |
| `picnic` | Piknik | TRIP | 16 | gospodarz |

### 6.4 Edycja szablonu a grupy

Grupa wskazuje szablon (`groups.scene_template_id`), a termin może wskazać inny (`terms.scene_template_id`, pkt 7.1). **Grupa i termin zawsze pokazują aktualną wersję szablonu**, łącznie z awatarem. Zmiana szablonu przez admina od razu zmienia wszystkie grupy i terminy, które go używają (także terminy dziedziczące scenę grupy). Kreator informuje o tym: „Ten szablon ma N grup i M terminów z nadpisaną sceną”.

Szablonu nie usuwamy, tylko go odpublikowujemy (`is_published = false`):
- znika z pickera;
- grupy i terminy, które go używają, dalej go pokazują;
- FK `RESTRICT`, w fazie 1 bez endpointu DELETE.

### 6.5 Kreator w panelu admina

- Plugin `scenes` jest zarejestrowany w aplikacji (manifest, pkt 5) i pokazuje się w panelu admina jako „Sceny” pod `/admin/plugins/scenes/…` (`PluginPageRoute`, punkt `menu.main`). Aplikacja nie ma własnych tras `admin/(shell)/scenes`.
- Wszystkie odczyty i zapisy idą przez `pluginFetch` do `/api/admin/scene-templates*` z tokenem admina. Nie-admin dostaje 403 z backendu, nawet gdyby otworzył adres pluginu bezpośrednio.
- **Lista (`/`):** szablony pogrupowane w kategorie, z awatarem 4:5 jako miniaturą, liczbą miejsc, liczbą grup i terminów oraz stanem „Opublikowany / Szkic”. Przycisk „Nowy szablon” tworzy szkic z 12 miejscami w kręgu.
- **Edycja (`/templates/:id`):**
  - nazwa, kategoria, rola organizatora, `sort_order`, przełącznik „Opublikowany”, „Ciemne tło”;
  - upload tła;
  - `SceneEditor` w trybie `admin`;
  - sekcja „Awatar” (pkt 5.5).
- Metadane zapisują się tym samym autozapisem co układ.

## 7. Grupa i termin (faza 1)

### 7.1 Dane i migracje

**Dziedziczenie sceny:**

| Gdzie | Kolumna | Znaczenie |
|---|---|---|
| `groups` | `scene_template_id` (po `0117` NOT NULL) | scena domyślna grupy |
| `terms` | `scene_template_id` (nullable) | `NULL` = jak w grupie; wartość = nadpisanie tylko dla tego terminu |

- **Scena, którą widać na terminie** = szablon terminu, a gdy go nie ma, scena grupy. Liczy to jedna funkcja backendu `resolve_scene(term, group)` w `app/groups` i nigdzie indziej. API zwraca gotowy obiekt `scene`, więc frontend niczego nie wybiera.
- **Nowy termin dostaje `NULL`, a nie kopię sceny grupy** (inaczej niż cena terminu, którą kopiuje migracja 0106). Zmiana sceny grupy działa więc od razu we wszystkich terminach, które jej nie nadpisały, **także w minionych**. To tylko wygląd, nie historia, więc sceny przeszłych terminów nie zamrażamy.
- Karta grupy i widok grupy zawsze pokazują scenę domyślną grupy.

**Migracje:**

- **`0115_scene_templates` (schemat):** tabela `scene_templates`, nullable `groups.scene_template_id` (FK `fk_groups_scene_template_id_scene_templates`, `RESTRICT`) i nullable `terms.scene_template_id` (FK `fk_terms_scene_template_id_scene_templates`, `RESTRICT`, bez uzupełniania danych: wszystkie dzisiejsze terminy dziedziczą scenę grupy).
- **`0116_seed_scene_templates` (dane):**
  - wstawia 18 szablonów z `scene_templates.json` (walidacja całości przed insertem);
  - mapuje grupy: `CIRCLE` → `ring`, `PITCH` → `football`, `TABLE` → `round_table`.
  - Downgrade: `UPDATE terms SET scene_template_id = NULL`, `UPDATE groups SET scene_template_id = NULL`, a potem `DELETE` seedów po `key`.
- **`0117_drop_group_layout_mode` (schemat):**
  - `scene_template_id` staje się NOT NULL z domyślnym szablonem ustawianym w kodzie przy tworzeniu grupy (`ring`);
  - usuwa `layout_mode`.
  - Downgrade odtwarza `layout_mode`: `football` → `PITCH`, `round_table` → `TABLE`, reszta → `CIRCLE`.

Wszystkie trzy migracje mają test downgrade → upgrade head. W `CHANGELOG.md` trzeba odnotować, że grupy `CIRCLE` mają po zmianie organizatora u góry kręgu, a nie na środku, i że kafel terminu w wyszukiwarce ma nowy wygląd.

### 7.2 API

| Metoda | Ścieżka | Kto | Opis |
|---|---|---|---|
| GET | `/api/admin/scene-templates` | ADMIN | wszystkie, z `group_count` |
| POST | `/api/admin/scene-templates` | ADMIN | nowy szkic |
| GET / PUT | `/api/admin/scene-templates/{id}` | ADMIN | pełny stan (metadane + `layout` + `background_fit`) z `expected_updated_at`, 409 przy konflikcie |
| POST | `/api/admin/scene-templates/{id}/background` | ADMIN | upload tła |
| POST / DELETE | `/api/admin/scene-templates/{id}/avatar` | ADMIN | upload innego awatara / powrót do tła sceny |
| GET | `/api/public/scene-templates` | PUBLIC | opublikowane, do pickera: `id`, `key`, `name`, `category`, `layout`, `background_url`, `background_fit`, `avatar`, `dark`, `organizer_role` |

- `UpdateGroupRequest` dostaje opcjonalne `scene_template_id`, stosowane gdy jest w `model_fields_set`. Musi wskazywać szablon opublikowany albo ten, który grupa już ma, w przeciwnym razie 400.
- **Termin:** żądania tworzenia i edycji terminu dostają opcjonalne `scene_template_id`:
  - pominięte = bez zmian (przy tworzeniu `NULL`);
  - `null` = „Jak w grupie”;
  - id = nadpisanie; ta sama reguła co dla grupy (opublikowany albo ten, który termin już ma), w przeciwnym razie 400.
  - Zapisuje ten, kto dziś może edytować termin (organizator); bez nowych wierszy macierzy.
- `GroupResponse`, widok publiczny i `pages/schemas.py` dostają rozwinięty obiekt **`scene`** (`template_id`, układ, tło, kadrowanie, `avatar`, `dark`, `organizer_role`) ze sceną domyślną grupy.
- Odpowiedzi terminu (dla organizatora i publiczna) dostają **`scene`** już rozstrzygnięte przez `resolve_scene` oraz **`scene_template_id`** samego terminu (`null` = dziedziczy), żeby formularz wiedział, czy zaznaczyć „Jak w grupie”. Widok terminu nie robi osobnego zapytania.
- Odczyt to jeden batched lookup szablonów po id terminów i grup razem (bez N+1).
- **Macierz uprawnień:** nowe wiersze dla `/api/admin/scene-templates*` (ADMIN) i `/api/public/scene-templates` (PUBLIC), zgodnie z kolejnością first-match-wins. Plugin wywołuje te same adresy przez `pluginFetch`, więc nie potrzebuje osobnych wierszy.

### 7.3 Picker organizatora (aplikacja, bez iframe)

Jeden komponent aplikacji `features/scenes/ScenePicker.tsx` w dwóch miejscach. Kafelki opublikowanych szablonów z `GET /api/public/scene-templates` w kategoriach, każdy z awatarem 4:5, nazwą i podpisem „12 miejsc”.

- **Grupa:** w `GroupFormFields` w miejsce selecta trybu pojawia się sekcja „Wygląd grupy” z podglądem na żywo (liczba rodzin z najbliższego terminu). Wybór zapisuje `groups.scene_template_id` razem z grupą.
- **Termin:** w formularzach terminu (`TermEditForm`, `FirstTermStepperOrganizer` i tworzenie terminu; pełną listę ustala analiza) sekcja „Wygląd spotkania”:
  - pierwsza opcja **„Jak w grupie (Ognisko)”** z awatarem sceny grupy; domyślnie zaznaczona i zapisuje `null`;
  - pod nią kafelki szablonów; wybór zapisuje `terms.scene_template_id` razem z terminem;
  - przy nadpisanej scenie krótka informacja „Ten termin ma inną scenę niż grupa”.
- Picker to grupa radio (`role="radiogroup"`), obsługiwana strzałkami, z widoczną etykietą sekcji.

### 7.4 Renderer

`features/scenes/SceneView.tsx` rysuje kolejno:
1. tło (`<img>` / SVG z kadrowaniem albo neutralne `#EEE8DC`);
2. `GhostSeat`;
3. `FamilySlot`;
4. punkt reszty;
5. `OrganizerAvatar` z `title` = rola.

**Pozycjonowanie:**
- procentowe: `left = x/160`, `top = y/200`;
- średnica = `2·seat_size/160` szerokości kontenera;
- kontener ma `aspect-ratio: 4/5` na każdej szerokości ekranu. Na telefonie scena jest po prostu węższa; `seat_size` dobiera admin tak, żeby awatary były czytelne także przy ok. 360 px.

Widok terminu i widok publiczny terminu rysują `scene` terminu (rozstrzygniętą, pkt 7.1).

`GroupVisualization` zostaje kontenerem (scena + legenda + pusty stan). `CircleVisualMini` używa tego samego `SceneView` w trybie miniatury: kropki, bez reszty, bez interakcji.

### 7.5 Awatar sceny i kafel terminu

**Kształt w API** (`SceneAvatar`, wspólny dla szablonu, grupy i wyszukiwarki):

```json
{ "url": "/scenes/campfire.svg", "thumb_url": "/scenes/campfire.svg", "fit": { "zoom": 1, "x": 0, "y": 0 } }
```

| Źródło | `url` / `thumb_url` | `fit` |
|---|---|---|
| wgrany awatar | `w1600.webp` / `w400.webp` | `null` (środek obrazu) |
| tło z uploadu | `w1600.webp` / `w400.webp` tła | `background_fit` |
| tło z seedu | ścieżka SVG (oba pola takie same) | `background_fit` |
| brak tła i awatara | cały obiekt `null` | |

**Komponent `SceneAvatar.tsx`:**
- ramka 4:5;
- obraz `thumb_url` jako `object-fit: cover`;
- `object-position` wyliczone z `fit`;
- `alt=""`, bo obraz jest dekoracyjny;
- dla `null` fallback: pole 4:5 w kolorze marki z ikoną sceny albo inicjałem grupy.

**Kafel terminu w wyszukiwarce** (`TermCard`, zastępuje gałąź „term” w [MeetingResultTile.tsx](../src/frontend/src/features/search/MeetingResultTile.tsx)) to **jedno zdjęcie 4:5**: awatar sceny wypełnia cały kafel, a informacje leżą na nim. Nie ma osobnego paska z tekstem pod zdjęciem.

| Warstwa | Zawartość |
|---|---|
| Tło kafla | `SceneAvatar` sceny terminu (nadpisanej albo domyślnej grupy) na cały kafel 4:5 (`object-fit: cover`) |
| Gradient | od przezroczystego (ok. 35 % wysokości) do `rgba(10,20,15,.88)` na dole, żeby tekst był czytelny na każdym zdjęciu |
| Lewy górny róg | biały chip z datą: dzień tygodnia, dzień, miesiąc („SOB 30 LIS”) |
| Prawy górny róg | „+N pkt”, gdy termin ma punkty za obecność |
| Dół, na gradiencie | etykieta „Spotkanie”, tytuł (najwyżej 2 linie, potem wielokropek), „godzina · miejsce” (1 linia), a dla `in_my_groups` mała pigułka „W Twoich grupach” |

- **Nazwa grupy** nie mieści się w małym kaflu, więc trafia do ukrytej linii czytanej przez czytnik ekranu i do `title` linku.
- **Układ listy:**
  - telefon (< 720 px): **2 kolumny**;
  - od 720 px: 3 kolumny;
  - od 1100 px: 4 kolumny.

  Kafle mają stałe proporcje 4:5, więc rzędy są równe.
- **Fallback bez awatara:** kafel w kolorze marki (gradient zieleni) z ikoną kręgu na środku i tym samym tekstem na dole.
- **Kafel wydarzenia** (`EventCard`, zastępuje gałąź „event” w `MeetingResultTile`) stoi w tej samej siatce i ma te same zewnętrzne proporcje 4:5, więc rzędy są równe:
  - **góra:** baner wydarzenia przycięty do **4:3** (`w400.webp`, `object-fit: cover`, środek obrazu; tylko APPROVED), z białym chipem daty w lewym górnym rogu;
  - **dół: biały pasek** (pozostała wysokość kafla) z etykietą „Wydarzenie” (w odróżniającym kolorze, np. fiolet `#6B4FB0`, kontrast ≥ 4.5:1 na białym), tytułem (najwyżej 2 linie) i „godzina · miejsce” (1 linia);
  - **organizator** trafia do ukrytej linii i do `title` linku, jak nazwa grupy w kaflu terminu;
  - **bez banera:** górna część 4:3 w kolorze marki z ikoną kalendarza, a biały pasek bez zmian;
  - baner na stronie wydarzenia i w formularzu zostaje bez zmian (16:7). W kaflu pokazujemy tylko jego środkowy wycinek 4:3.
- **Dostępność:**
  - cała karta to jeden `Link`;
  - data jest czytana z ukrytej linii z pełną datą, jak dziś;
  - biały tekst na dolnym gradiencie ma kontrast co najmniej 4.5:1 (ciemność gradientu dobrana do najjaśniejszych teł; test wizualny na scenach „Klasa” i „Salon”);
  - chip z datą stoi na białym podkładzie;
  - przy `prefers-reduced-transparency` gradient staje się jednolitym ciemnym pasem.

**Wyszukiwarka (backend):**
- `TermMeta` i `GroupMeta` w [app/search/schemas.py](../src/backend/app/search/schemas.py) dostają `scene_avatar: SceneAvatar | None`.
- Dane pobiera `app/search/infrastructure/groups_acl.py` **w tym samym zapytaniu**, które już łączy termin z grupą, żeby nie przekroczyć limitu ≤ 7 zapytań na tryb. Test `count_queries` musi to potwierdzić.
  - `TermMeta`: `JOIN scene_templates ON scene_templates.id = COALESCE(terms.scene_template_id, groups.scene_template_id)` (ta sama reguła co `resolve_scene`; test porównuje oba wyniki);
  - `GroupMeta`: `JOIN` po `groups.scene_template_id`.
- Nagłówki cache bez zmian, bo awatar jest publiczny, jak nazwa grupy.

**Karta grupy** (`GroupCard` na stronie organizacji i wyniki `kind: "group"`): awatar 4:5 jako miniatura obok nazwy.

## 8. Dostępność

- Uchwyty edytora, miejsca z rodzinami i punkt reszty są fokusowalne i mają `aria-label`. Kolejność tabulacji odpowiada kolejności miejsc.
- Suwaki i pola mają widoczne etykiety. Podsumowanie „20 miejsc + reszta 10” jest w `aria-live`.
- Edytor jest w pełni obsługiwany z klawiatury (pkt 5.2).
- Kafel terminu: pkt 7.5.

## 9. Testy (faza 1)

**Backend:**
- `SceneLayout`:
  - granice `total` (0 / 1 / 100 / 101) i `rest`;
  - `len(seats) != total − rest` → 400;
  - współrzędne poza 160 × 200;
  - `seat_size` poza zakresem;
- migracje 0115–0117: mapowanie grup w obie strony, seed waliduje plik w całości;
- admin API:
  - CRUD bez DELETE;
  - 409 przy nieaktualnym `expected_updated_at`;
  - nowe `updated_at` w odpowiedzi;
  - upload tła i awatara usuwa stary plik przez outbox;
  - DELETE awatara wraca do tła;
  - nie-admin → 403;
- `PATCH /groups/{id}`:
  - opublikowany szablon OK;
  - nieopublikowany, który nie jest bieżący → 400;
  - nie-organizator → 403;
- termin:
  - tworzenie bez `scene_template_id` → `NULL`, scena = scena grupy;
  - nadpisanie opublikowanym szablonem OK; nieopublikowany, który nie jest bieżący → 400;
  - `null` wraca do sceny grupy;
  - zmiana sceny grupy zmienia terminy z `NULL`, a terminy z nadpisaniem zostają bez zmian;
  - nie-organizator → 403;
- `resolve_scene`: termin z nadpisaniem, termin bez nadpisania;
- odpowiedzi grupy, terminu i widoku publicznego zawierają `scene` z `avatar` (dokładne zestawy kluczy), a odpowiedź terminu także `scene_template_id`;
- `SceneAvatar`: wgrany awatar ma pierwszeństwo przed tłem; `fit` z tła; `null` bez tła i awatara;
- wyszukiwarka:
  - `scene_avatar` w `TermMeta` (nadpisana scena terminu albo scena grupy) i `GroupMeta` (zawsze scena grupy);
  - `EventMeta` dostaje `banner_thumb_url: str | None` (`w400.webp`, tylko APPROVED; PENDING / REJECTED → `null`), pobierane w tym samym zapytaniu co wydarzenie (`JOIN event_banners`);
  - liczba zapytań na tryb bez zmian (≤ 7);
- `count_queries` nie rośnie z liczbą grup na liście.

**Frontend (Vitest):**
- `sceneLayout.test.ts`:
  - `seatFamilies` (pierwszeństwo, `n ≤ S`, `n > S` → „+(n−S)”);
  - zmiana `total` w górę i w dół;
  - suwak 2 (dodaj / usuń, `total` stałe);
  - wybór punktu dla nowego miejsca;
  - wykrywanie nachodzenia;
  - funkcja kadrowania 160 × 200;
- `ScenePicker.test.tsx`: w formularzu grupy wybór zapisuje id; w formularzu terminu „Jak w grupie” jest pierwsze i zaznaczone dla `null`, wybór kafelka zapisuje id, powrót do „Jak w grupie” zapisuje `null`; obsługa strzałkami;
- host pluginu: `uploadImage` przyjmuje adresy tła i awatara szablonu, odrzuca inne; `saveState` włącza i wyłącza ochronę przed wyjściem w `PluginPageRoute`.

**Plugin `plugins/scenes`** (Vitest dopisany do pluginu, bo dzisiejsze pluginy Vite nie mają testów):
- `SceneEditor.test.tsx`:
  - pola i suwak 2 są zsynchronizowane;
  - Delete usuwa zaznaczone miejsce;
  - strzałki przesuwają;
  - organizatora i reszty nie da się usunąć;
  - „Cofnij”;
  - sekcja awatara: domyślny z tła, „Wgraj inny awatar”, „Użyj tła sceny”;
- `useSceneAutosave.test.ts` (`pluginFetch` zamockowany):
  - jeden zapis na przeciągnięcie;
  - debounce suwaków i strzałek;
  - *latest wins*;
  - „Ponów” po błędzie;
  - „Odśwież” po 409;
  - `saveState` wysyłany przy każdej zmianie stanu;

**Aplikacja (Vitest):**
- `SceneView.test.tsx`: ghost seats, „+N”, `onShowAll`, neutralne tło bez pliku, rola organizatora, proporcje 4:5;
- `SceneAvatar.test.tsx`: wgrany awatar, tło z `object-position` z kadrowania, fallback dla `null`;
- `TermCard`: awatar na cały kafel 4:5, tekst na gradiencie (etykieta, tytuł skracany do 2 linii, godzina i miejsce), chip daty, „+N pkt”, „W Twoich grupach”, nazwa grupy w ukrytej linii, fallback bez awatara, jeden link na kartę; nie dotyczy wydarzeń;
- `EventCard`: baner 4:3 przycięty ze środka, biały pasek z etykietą „Wydarzenie”, tytułem (2 linie) i „godzina · miejsce”, organizator w ukrytej linii, fallback bez banera, kafel 4:5 jak kafel terminu;
- do aktualizacji: `GroupVisualization.test.tsx`, `themeDefects.test.tsx`, `CircleVisualMini`, `GroupFormFields`, formularze terminu, `PublicKragGrupyPage` i testy wyszukiwarki dla terminów.

## 10. Faza 3: biblioteka scen użytkownika (zastępuje fazę 2)

### 10.0 Co się stało z fazą 2

Faza 2 (dostosowanie sceny pojedynczej grupy albo terminu przez organizatora, zadanie `.maister/tasks/development/2026-11-30-group-scene-customization/`, commit `514546b`) została zbudowana, ale **nie trafiła na produkcję**. Właściciel zdecydował 2026-12-01, że zastępuje ją **faza 3**: biblioteka własnych scen każdego zalogowanego użytkownika. Całą fazę 2 usunięto: migracje, kolumny dostosowania w `groups`/`terms`, obrazy sceny w `app/media`, API organizatora, okno kreatora w formularzu, kopiowanie sceny grupy do terminu, przyciemnienie i podkładki pod miejscami. Nowa migracja nosi numer **`0119_user_scene_library`** (po `0118`).

**Wiążący opis fazy 3** to `implementation/spec.md` zadania `.maister/tasks/development/2026-12-01-user-scene-library/`. Ten punkt tylko streszcza decyzje.

### 10.1 Zakres (decyzje właściciela)

| Pytanie | Decyzja |
|---|---|
| Kto tworzy sceny | **Każdy zalogowany użytkownik**, we własnej bibliotece. Sceny są prywatne: widzi je i edytuje tylko właściciel. |
| Gdzie ich używa | W **każdej swojej grupie i terminie**, obok scen systemowych admina. Zmiana sceny od razu zmienia wszystkie grupy i terminy, które jej używają (bez kopiowania). |
| Moderacja | **Brak** (świadome ryzyko). Admin może scenę **zablokować** po fakcie. |
| Limit | `app_settings.max_user_scenes`, 0–100, domyślnie 20, ustawiany w `/admin/settings`. 0 wyłącza dodawanie. Obniżenie limitu zostawia istniejące sceny. |
| Usuwanie | Właściciel usuwa scenę. Grupy i terminy, które jej używały, tracą ją automatycznie: termin pokazuje scenę grupy, grupa scenę domyślną. |
| Link w pickerze | Zwykły link „＋ Utwórz własną scenę” do `/scenes/new`, **bez okna „Odrzucić zmiany?”** (decyzja z 2026-12-01). Wpisane dane formularza grupy i terminu zostają w `AppDataContext` i są na miejscu po powrocie. |
| Poza zakresem | Moderacja obrazów, udostępnianie scen innym, sceny organizacji, edycja scen użytkowników przez admina, powiadomienia o blokadzie, dostęp `mcp:*`. |

### 10.2 Dane (migracje `0119_user_scene_library` i `0120_user_scene_indexes`)

- `scene_templates.owner_party_id` (nullable, FK do `parties` bez akcji `ON DELETE`, indeks): `NULL` = scena systemowa admina, inaczej własna scena użytkownika. Usuwanie konta, gdy powstanie, musi to obsłużyć.
- `scene_templates.blocked_at` (nullable, naive UTC) z CHECK `ck_scene_templates_blocked_user_scene`: zablokować można tylko scenę użytkownika.
- Sceny użytkowników są zawsze nieopublikowane (`is_published = false`, `sort_order = 0`).
- FK `groups.scene_template_id` i `terms.scene_template_id` mają teraz `ON DELETE SET NULL`. Domyślna scena w `app_settings` zostaje przy RESTRICT, bo scena użytkownika nie może być domyślna.
- Częściowe indeksy `ix_groups_scene_template_id` i `ix_terms_scene_template_id` (`WHERE scene_template_id IS NOT NULL`, budowane `CONCURRENTLY` w osobnej migracji 0120, więc nieudana budowa nie zostawia 0119 w połowie).
- `app_settings.max_user_scenes` z CHECK 0–100.
- Downgrade jest **chroniony**: odmawia, dopóki istnieje choć jedna scena użytkownika. Wyjście: przywrócić zrzut sprzed 0119 albo w jednej transakcji SQL zlecić przez outbox usunięcie plików tych scen i je skasować. Runbook jest w `architecture.md`.

### 10.3 Zachowanie

- **Strona „Sceny” (`/scenes`)**, wejście z konta („Moje sceny”):
  - sekcja „Moje sceny” z licznikiem „{n} z {max}”, kafelkiem „＋ Nowa scena” i kafelkami własnych scen (awatar 4:5, nazwa, liczba miejsc, znacznik „Używana: …” albo „Nieużywana”);
  - zablokowana scena jest wyszarzona i ma znacznik „Zablokowana przez administratora”;
  - stan pusty i stan limitu (przycisk „＋ Nowa scena” nieaktywny z komunikatem);
  - sekcja „Systemowe” tylko do podglądu, według kategorii.
- **Kreator na całą stronę (`/scenes/new`, `/scenes/<id>`):**
  - górny pasek aplikacji: „‹ Sceny”, nazwa sceny, status zapisu („Zapisywanie…”, „Zapisano”, „Nie zapisano”) i „Usuń scenę”;
  - pod nim iframe pluginu w punkcie `scene.editor` (ścieżka `/mine`). Plugin na `/mine/new` sam tworzy szkic (jeden POST) i przechodzi na `/mine/<id>`; aplikacja zmienia adres na `/scenes/<id>` bez przeładowania ramki, więc powstaje dokładnie jeden szkic;
  - w pluginie grupy pól „Dane sceny”, „Układ”, „Tło” (kadrowanie, „Ciemne tło”) i „Awatar sceny”, na telefonie zakładki; autozapis jak u admina;
  - gdy zapis trwa albo się nie udał, aplikacja pyta przed wyjściem;
  - „Usuń scenę” pokazuje, w ilu grupach i terminach scena jest używana, i ostrzega, że pokażą scenę grupy albo domyślną;
  - zablokowana scena nie otwiera kreatora, tylko kartę z wyjaśnieniem; można ją usunąć.
- **Picker w grupie i terminie:** jedna lista przewijana w poziomie, bez podziału na sekcje: pierwsza opcja (domyślna scena albo „Jak w grupie”), potem własne sceny, potem sceny systemowe w kolejności kategorii. Jedna grupa radiowa; link „＋ Utwórz własną scenę” pod listą (zmiana z 2026-12-02).
  - Współorganizator widzi przypisaną scenę innego organizatora ze znacznikiem „Scena innego organizatora”: może ją zostawić albo zmienić, ale nie edytować ani użyć gdzie indziej.
  - Serwer przyjmuje scenę systemową opublikowaną, własną niezablokowaną albo bieżącą wartość; inaczej 400 „Wybierz scenę systemową albo jedną ze swoich scen.”.
- **Wyświetlanie:** reguła termin → grupa → domyślna admina zostaje jedna, w SQL (`effective_template_id`). Zablokowana scena jest w niej pomijana podzapytaniem, więc liczba zapytań wyszukiwarki, strony organizacji i terminu się nie zmienia.
- **API:** `/api/scenes` tylko dla zalogowanych (lista z użyciem i limitem, tworzenie z limitem i blokadą wiersza `parties`, odczyt, zapis z tokenem `updated_at`, tło i awatar, usuwanie), wiersze 86–87 macierzy; obca, systemowa albo brakująca scena to 404 „Nie znaleziono sceny.”. Nazwa i rola przechodzą sprawdzenie tekstu (`SCENE_NAME`, `SCENE_ORGANIZER_ROLE`).
- **Admin:** strona „User scenes” (`/admin/user-scenes`, `/api/admin/user-scenes`, wiersz 85) z filtrami All/Active/Blocked, licznikami, właścicielem i użyciem; „Block” z potwierdzeniem, „Unblock” od razu.
- **Plugin i host:** kontekst SDK wraca do kształtu z fazy 1 (bez pól sceny), upload z pluginu tylko na `/api/scenes/{uuid}/(background|avatar)`, nginx ogranicza te uploady (6 na minutę na adres). Wdrożenie: backend, web, nginx i plugin razem, ponowna rejestracja manifestu w każdym środowisku.

### 10.4 Testy fazy 3

Lista testów jest w specyfikacji zadania (część „Testing Approach”): migracja i jej chroniony downgrade, API użytkownika (limit także przy dwóch równoczesnych żądaniach), uploady, usuwanie z odpięciem (także wyścig z zapisem grupy), przypisywanie, blokowanie i pomijanie zablokowanej sceny, niezmienione budżety zapytań; po stronie aplikacji `/scenes`, kreator na stronie (jeden szkic, iframe bez ponownego montowania), picker i strona admina; w pluginie `/mine/new` i tryb własnej sceny.

## 11. Kryteria akceptacji

**Faza 1:**
1. Admin tworzy szablon: wgrywa tło, ustawia liczbę osób i resztę, rozmiar awatarów, przeciąga organizatora, miejsca i punkt reszty, a potem publikuje. Każda zmiana zapisuje się sama i jest widoczna po odświeżeniu.
2. Suwak 2 dokłada (w prawo) i odejmuje (w lewo) miejsca bez zmiany liczby osób. Pola i suwak zawsze pokazują ten sam podział.
3. Scena ma proporcje 4:5 na komputerze i na telefonie.
4. Organizator wybiera opublikowany szablon. Widok terminu, widok publiczny i miniatura pokazują tę samą scenę.
5. Przy 0 rodzinach widać same puste miejsca. Przy `n ≤ S` widać zajęte i puste miejsca, przy `n > S` wszystkie miejsca są zajęte, a punkt reszty pokazuje „+(n − S)” i przewija do listy uczestników.
6. Rodzina oglądającego zawsze jest na scenie. Rodziny z markerami mają pierwszeństwo.
7. Zmiana opublikowanego szablonu przez admina od razu zmienia wygląd grup, które go używają (w fazie 1 wszystkich).
8. Istniejące grupy po migracji nie mają sceny (bez mapowania `CIRCLE`/`PITCH`/`TABLE`). Dopóki admin nie ustawi domyślnej sceny, ich terminy nie mają sekcji sceny.
9. Nie-admin nie ma dostępu do panelu scen (403). Uczestnik nie widzi pickera i dostaje 403 przy PATCH.
10. Edytor działa myszą, dotykiem i klawiaturą. Przy błędzie zapisu pokazuje „Ponów” bez utraty zmian, a przy konflikcie „Odśwież”.
11. Awatar sceny (4:5) to domyślnie tło sceny w jej kadrowaniu. Admin może wgrać inny awatar i wrócić do tła jednym kliknięciem.
12. Kafel terminu w wyszukiwarce to jedno zdjęcie 4:5 (awatar sceny) z datą, tytułem, godziną i miejscem na gradiencie, bez paska pod spodem. Na telefonie wyniki są w 2 kolumnach. Bez awatara kafel ma fallback w kolorze marki. Kafel wydarzenia w tej samej siatce ma baner 4:3 na górze i tekst na białym pasku, a cały kafel też ma proporcje 4:5. Kafel terminu pokazuje scenę terminu (nadpisaną albo domyślną grupy).
13. Organizator może nadpisać scenę w pojedynczym terminie. Ten termin (widok, widok publiczny, kafel w wyszukiwarce) pokazuje nadpisaną scenę, a karta grupy i pozostałe terminy scenę grupy. „Jak w grupie” wraca do sceny grupy.
14. Zmiana sceny grupy od razu zmienia wszystkie jej terminy bez nadpisania. Terminy z nadpisaniem zostają bez zmian.
15. Kreator działa jako plugin w panelu admina („Sceny”). Wybór sceny w formularzach grupy i terminu działa bez iframe.

**Faza 3** (pełna lista: kryteria w specyfikacji zadania):

16. Zalogowany użytkownik na `/scenes` tworzy scenę („＋ Nowa scena”), układa ją w kreatorze na całą stronę i każda zmiana zapisuje się sama. Adres zmienia się raz z `/scenes/new` na `/scenes/<id>` i powstaje jedna scena.
17. Własna scena pojawia się w pickerze grupy i terminu, na wspólnej liście przed scenami systemowymi. Po jej wyborze widok terminu, widok publiczny i kafle pokazują tę scenę. Zmiana sceny w kreatorze od razu zmienia wszystkie miejsca, w których jest używana.
18. Link „＋ Utwórz własną scenę” prowadzi do `/scenes/new` bez pytania. Po powrocie formularz ma wpisane wcześniej dane, a nowa scena jest do wyboru.
19. Po usunięciu sceny (potwierdzenie z liczbą grup i terminów) termin pokazuje scenę grupy, a grupa scenę domyślną. Nieaktualny formularz, który zapisze usuniętą scenę, dostaje 400, nigdy błąd 500.
20. Przy limicie użytkownik dostaje komunikat „Masz już {N} … — to limit. …” (przy limicie 0: „Dodawanie własnych scen jest wyłączone.”), także przy dwóch równoczesnych próbach.
21. Współorganizator może zostawić albo zmienić scenę innego organizatora, ale nie może jej edytować ani użyć w innej grupie lub terminie.
22. Admin blokuje scenę w „User scenes”: znika ona ze wszystkich grup, terminów, wyszukiwarki i strony organizacji (zamiast niej scena grupy albo domyślna), właściciel widzi „Zablokowana przez administratora”, nie może jej edytować ani wybrać na nowo, może ją usunąć. „Unblock” przywraca ją.
23. Ścieżki admina, publiczna lista szablonów i domyślna scena w ustawieniach nigdy nie pokazują ani nie przyjmują sceny użytkownika.
24. Wyszukiwarka zostaje przy ≤ 7 zapytaniach na tryb, a budżety strony organizacji i odczytów scen grup i terminów się nie zmieniają.

## 12. Do ustalenia w analizie

**Faza 3 (rozstrzygnięte):**
- **Gdzie trzymać sceny użytkowników:** w tej samej tabeli `scene_templates` z kolumną `owner_party_id`, a nie w nowej tabeli. Dzięki temu reguła wyboru i zapytania z kolumnami sceny są jedne.
- **Blokada:** jedna kolumna `blocked_at`, bez powodu, autora i powiadomienia. Zablokowana scena jest pomijana w regule wyboru, nie da się jej przypisać na nowo i jest tylko do odczytu dla właściciela.
- **Odpięcie przy usuwaniu:** robi to baza (`ON DELETE SET NULL`). Usuwanie blokuje najpierw grupy, potem terminy, potem samą scenę, a zapisy grup i terminów są w `mapped_transaction_conflicts`, więc wyścig kończy się 400 albo 409.
- **Kto tworzy szkic:** plugin (`/mine/new`), a aplikacja tylko odzwierciedla adres. Przycisk „Usuń scenę” jest w pasku aplikacji, nie w pluginie.
- **Picker:** zwykły link bez okna pytania; dane formularzy trzyma `AppDataContext`.
- **Brak sprawdzenia przy starcie** dla baz deweloperskich ze starą migracją fazy 2. Takie bazy trzeba ręcznie cofnąć do `0118` starym kodem (zapytanie wykrywające i kroki są w runbooku w `architecture.md`).

**Faza 1 (rozstrzygnięte, dla porządku):**

- **Hosting pluginu na produkcji.** Dziś `docker-compose.yml` nie serwuje żadnego pluginu. Do wyboru: statyczny `plugins/scenes/dist` z nginx pod osobną domeną/portem albo pod tą samą domeną (np. `/plugins/scenes/`). Przy tej samej domenie sandbox `allow-scripts allow-same-origin` przestaje izolować plugin od aplikacji; dla własnego, zaufanego pluginu to akceptowalne, ale trzeba to zapisać jako świadome ryzyko.
- **Rejestracja manifestu** na produkcji (`PUT /api/plugins/scenes/manifest`) jako krok runbooka, z adresem `url` środowiska.
- **Podgląd w kreatorze:** import `SceneView` z aplikacji do pluginu (zależności React/Tailwind aplikacji w buildzie Vite pluginu) albo osobny lekki podgląd z tych samych funkcji `sceneLayout.ts`.
- **Gdy plugin jest wyłączony:** sceny dalej się wyświetlają i da się je wybierać (to aplikacja); znika tylko kreator. Analiza potwierdza, że nic w aplikacji nie zależy od włączonego pluginu.

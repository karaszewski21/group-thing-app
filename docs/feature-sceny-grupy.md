# Sceny grupy: szablony admina, edytor miejsc i awatar spotkania

> Wejście dla `/maister:development`.
> **Faza 1 jest zrealizowana** (zadanie `.maister/tasks/development/2026-11-30-group-scenes/`). Decyzje podjęte w trakcie zmieniły pkt 2–9 tego dokumentu: bez startowych szablonów, scena grupy opcjonalna, domyślna scena admina, istniejące grupy bez mapowania, migracje 0115–0118. Wiążący opis fazy 1 to `implementation/spec.md` tego zadania. **Wejściem dla fazy 2 był pkt 10.**
> **Faza 2 jest zrealizowana** (zadanie `.maister/tasks/development/2026-11-30-group-scene-customization/`, migracje 0119–0120). Wiążący opis fazy 2 to `implementation/spec.md` tego zadania. Decyzje podjęte w trakcie zmieniły pkt 10–12: obrazy sceny są **moderowane po fakcie** (APPROVED od razu, bez skanu AI, admin może je zdjąć w `/admin/photos`) zamiast czekać jako PENDING; okno kreatora zamyka przycisk **„Gotowe” w aplikacji**, nie komunikat `done` z pluginu; organizator **nie dostaje powiadomienia** o odrzuceniu; odrzucenie obrazu grupy **nie odrzuca kopii** w terminach (decyzja właściciela z 2026-12-01).
> Makieta wyglądu scen i edytora: [docs/mockups/sceny-grupy.html](mockups/sceny-grupy.html). Rysunki i współrzędne startowych szablonów pochodzą z tej makiety (tam w formacie 16:10; tu przeliczamy je na 4:5, pkt 6.3). Model danych opisany niżej ma pierwszeństwo przed makietą.
> Projekt ekranów (edytor admina, awatar, picker, termin, kafel spotkania w wyszukiwarce): canvas „Sceny grupy”, <https://claude.ai/artifact/4q1zUhvwQqxXztdNDFddWo>

## 1. Cel

Wizualizacja grupy na ekranie **terminu spotkania** wygląda jak prawdziwe miejsce spotkania: ognisko, boisko, klasa, salon, choinka. Sceny dotyczą tylko terminów spotkań grup. Wydarzenia (`app/events`) nie mają scen. Zostają przy własnym banerze, a ta specyfikacja zmienia tylko ich kafel w wyszukiwarce (pkt 7.5), żeby pasował do siatki z terminami.

Sceny nie są zaszyte w kodzie:

- **Admin** tworzy i publikuje **szablony scen** w **kreatorze scen**: wgrywa tło i rozstawia punkty. Kreator jest pluginem (`plugins/scenes`), który aplikacja otwiera w iframe (pkt 2.1).
- **Organizator** wybiera szablon jako **scenę domyślną grupy**. **Termin może ją nadpisać** innym szablonem, np. ognisko tylko na wakacyjnym spotkaniu.
- W fazie 2 organizator może dostosować scenę grupy lub terminu w **tym samym kreatorze** albo podłożyć własne tło.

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

**Faza 2, osobne zadanie (pkt 10):**
- dostosowanie układu grupy lub terminu przez organizatora w tym samym kreatorze (nowy punkt rozszerzenia `scene.editor`), z autozapisem;
- własne tło grupy lub terminu (upload z moderacją, kadrowanie, przyciemnienie);
- własny awatar sceny grupy lub terminu (upload z moderacją).

Generator promptu do AI wypadł z fazy 2 (decyzja użytkownika).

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
| Upload tła i awatara | **aplikacja** (`app/storage`, moderacja w fazie 2); plugin wysyła plik przez `uploadImage` | plugin nie ma dostępu do storage ani moderacji |
| Wybór sceny (picker) | **aplikacja**: formularz grupy i formularz terminu | to tylko wybór id; zapis razem z formularzem, pełna dostępność bez granicy iframe |
| Wyświetlanie (termin, widok publiczny, miniatura, kafel w wyszukiwarce, karta grupy) | **aplikacja** | w listach iframe odpada: N stron naraz, link na całej karcie, brak automatycznej wysokości |

**Komunikacja pluginu z aplikacją** (istniejące mechanizmy `plugins/host/PluginMessageHandler.ts`):
- `pluginFetch`: odczyt i zapis przez `/api/...` aplikacji z tokenem zalogowanej osoby; aplikacja sprawdza uprawnienia jak przy każdym innym wywołaniu;
- `uploadImage`: upload tła i awatara, tylko na adresy z `UPLOAD_IMAGE_RULES`;
- `done`: plugin kończy pracę (w fazie 2 okno kreatora zamyka jednak przycisk „Gotowe” w aplikacji, pkt 10.3);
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

Ten sam kształt trzymamy w szablonie (faza 1) i w dostosowanym układzie grupy (faza 2):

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
| `scene.editor` (nowy) | `/customize` | 2 | `{ target: "group" \| "term", id }` |

Komponent `plugins/scenes/src/components/SceneEditor.tsx` z propsami `value: SceneLayout`, `onChange`, `background` i `mode: "admin" | "organizer"`. Ten sam komponent działa u admina (faza 1) i u organizatora (faza 2). Geometria pochodzi ze wspólnego `sceneLayout.ts` (pkt 2.1).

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
- **Ochrona przed wyjściem:** plugin wysyła `saveState` przy każdej zmianie stanu zapisu. Aplikacja (`PluginPageRoute`, w fazie 2 okno `scene.editor`) włącza `useNavigationGuard` tylko wtedy, gdy zapis trwa albo się nie udał.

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

Grupa wskazuje szablon (`groups.scene_template_id`), a termin może wskazać inny (`terms.scene_template_id`, pkt 7.1). Dopóki organizator nie dostosuje układu (faza 2), **grupa i termin zawsze pokazują aktualną wersję szablonu**, łącznie z awatarem. Zmiana szablonu przez admina od razu zmienia wszystkie grupy i terminy, które go używają (także terminy dziedziczące scenę grupy). Kreator informuje o tym: „Ten szablon ma N grup i M terminów z nadpisaną sceną”.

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

## 10. Faza 2: dostosowanie sceny przez organizatora

### 10.0 Punkt wyjścia (stan po fazie 1)

- **Backend:**
  - `app/scenes`: tabela `scene_templates`, API admina, uploady z renditionami `w1600`/`w400` i outboxem;
  - jedna reguła wyboru szablonu w `scenes/queries.py::effective_template_id`: `COALESCE(termin, grupa, domyślna admina)`, z której korzystają grupy, strona organizacji i wyszukiwarka;
  - nullable `groups.scene_template_id` i `terms.scene_template_id`;
  - `app_settings.default_scene_template_id` i `meeting_avatar_key`;
  - ostatnia migracja to `0118`, więc faza 2 zaczyna od **`0119`** (sprawdzić przed implementacją).
- **Frontend:**
  - `features/scenes` (`sceneLayout.ts` bez zależności, `SceneView`, `SceneAvatar` z łańcuchem awatarów, `ScenePicker` w wariantach grupa i termin);
  - picker jest w edycji grupy i we wszystkich trzech formularzach terminu.
- **Plugin `plugins/scenes`:** `SceneEditor` (jeden tryb, bez propsa `mode`), `Stage`, `AvatarSection`, `useSceneAutosave` (kolejka, token `updated_at`, `saveState`).
- **Host pluginów:**
  - komunikat `saveState`, `UPLOAD_IMAGE_RULES` dla `/api/admin/scene-templates/<uuid>/(background|avatar)`;
  - `PluginFrame` zachowuje ścieżkę bazową manifestu.
  - **`PluginProvider` (jedyny nasłuch komunikatów) jest zamontowany tylko w `app/admin/(shell)/layout.tsx`.** Formularze organizatora leżą w panelu, więc faza 2 musi zamontować obsługę komunikatów także tam. Nadal musi być jeden nasłuch na stronę, bo drugi wykonałby `pluginFetch`/`uploadImage` dwa razy.
- **Media:** `app/media` (tabela `media` przypięta do `owner_party_id`, sloty LOGO / AVATAR / COVER / GALLERY, moderacja PENDING → APPROVED przez cron na VPS B i panel `/admin/photos`; pliki prywatne do czasu akceptacji).

### 10.1 Zakres (decyzje użytkownika)

| Pytanie | Decyzja |
|---|---|
| Kto dostosowuje | **Aktywny organizator grupy** (`holds_active_leadership`). Uczestnicy i goście tylko oglądają. |
| Co | **Układ miejsc** (organizator, miejsca, punkt reszty, liczba osób, reszta, rozmiar awatarów), **własne tło** z kadrowaniem i przyciemnieniem, **własny awatar sceny**. Tło i awatar przechodzą moderację. |
| Gdzie | **Grupa i termin**. Termin może mieć własny układ, tło i awatar. |
| Poza zakresem | Generator promptu do AI. Kreator dla zwykłych użytkowników. Sceny wydarzeń. |

### 10.2 Dane (migracje `0119_custom_scene_columns` i `0120_scene_media`)

**0119:** te same kolumny dostają **`groups` i `terms`** (nullable, bez uzupełniania istniejących wierszy):

| Kolumna | Typ | Opis |
|---|---|---|
| `custom_layout` | `JSONB` null | dostosowany układ (format z pkt 4.1, walidacja `domain/layout.py`); `NULL` = układ z szablonu |
| `custom_background_fit` | `JSONB` null | kadrowanie własnego tła; `NULL` = `{1, 0, 0}` |
| `custom_background_dim` | `SmallInteger` null | przyciemnienie 0–60 %, `NULL` czytane jako 30; CHECK `ck_groups_custom_background_dim_range` / `ck_terms_custom_background_dim_range` |
| `scene_updated_at` | `DateTime` (naive UTC) null | token kreatora (409 przy konflikcie); `NULL` = jeszcze nie zapisano |

Obie kolumny JSONB używają `none_as_null`, więc wyczyszczony układ to SQL `NULL`, a nie JSON `null`. Zapisy sceny idą przez Core `update()` i nie podbijają `updated_at`, więc formularze grupy i terminu nie dostają fałszywego 409.

**0120: własne tło i własny awatar w `app/media`** (wariant (a)):
- nowe `MediaKind`: `SCENE_BACKGROUND` i `SCENE_AVATAR`; `media.kind` poszerzone do `VARCHAR(20)`;
- nullable `media.scene_group_id` / `media.scene_term_id` (FK **`ON DELETE RESTRICT`**, częściowe indeksy) z CHECK `ck_media_scene_target`: rodzaje sceny mają dokładnie jeden cel, pozostałe rodzaje żaden;
- unikalność z celem: `uq_media_owner_party_id_kind_scene_target_content_sha256` (`NULLS NOT DISTINCT`) i przebudowany `uq_media_one_pending_per_slot`;
- `owner_party_id` = party grupy (ta sama blokada właściciela szereguje grupę i wszystkie jej terminy);
- slot = najnowszy APPROVED dla danego celu i rodzaju; starszy plik usuwany przez outbox, jak przy zdjęciach profilu;
- **moderacja po fakcie:** obraz sceny trafia do bazy od razu jako APPROVED z publicznymi plikami (bez względu na `MODERATION_IMAGE_ENABLED`). Cron na VPS B bierze tylko wiersze PENDING, więc obrazów sceny nie skanuje. Admin widzi je w `/admin/photos` (filtry „All” i „Approved”) z etykietą „Scene: <grupa>” albo „Scene: <grupa> · term RRRR-MM-DD” i może je odrzucić;
- trasy zdjęć profilu i organizacji nie przyjmują rodzajów sceny (400 „Nieobsługiwany rodzaj zdjęcia.”).

**Zasady rozstrzygania:**
- **Szablon:** bez zmian, `effective_template_id` = termin → grupa → domyślna admina.
- **Właściciel sceny:**
  1. Termin ma cokolwiek własnego (`scene_template_id`, `custom_*` albo własne media) → scena terminu.
  2. W przeciwnym razie → scena grupy.
- **Elementy sceny u właściciela:**
  - **Układ:** `custom_layout` → układ szablonu.
  - **Tło:** własne tło APPROVED i widoczne dla oglądającego → tło szablonu → neutralne.
  - **Kadrowanie i przyciemnienie:** tylko dla własnego tła.
  - **Awatar (kafle):** własny awatar APPROVED → własne tło APPROVED (w jego kadrowaniu) → łańcuch z fazy 1 (awatar szablonu → tło szablonu → awatar systemowy → kolor marki).
- **Scena bez szablonu:** dozwolona, gdy właściciel ma `custom_layout`. Pokazuje własne tło albo neutralne.
- **Stan REJECTED** (po zdjęciu przez admina): pokazujemy tło lub awatar szablonu. Organizator widzi w kreatorze i w podsumowaniu znacznik „Odrzucone” (bez powiadomienia). „W weryfikacji” (PENDING) przy moderacji po fakcie nie występuje, ale zostaje w mapowaniu statusów.
- **Reguła właściciela** jest jedna, w SQL: `app/scenes/queries.py::owner_scene_columns`, obok `effective_template_id`; wchodzi do istniejących zapytań, więc liczba zapytań się nie zmienia.
- **Prywatność:** w grupie PRIVATE własne tło i awatar widzą tylko członkowie i organizatorzy (predykat `groups/infrastructure/visibility.py::own_scene_media_visible_to`). Inni widzą obrazy szablonu z własnym układem grupy; układ nie jest ukrywany. Pliki są publiczne pod nieodgadywalnym adresem, ukrywane są tylko odpowiedzi API (świadome ryzyko).
- **Wyszukiwarka i strona organizacji:** nadal jedno zapytanie UNION i limit ≤ 7 zapytań na tryb. Własne media wchodzą skorelowanymi podzapytaniami z warunkiem `status = APPROVED`. Wyszukiwarka pokazuje wiersz PRIVATE tylko jego członkom, a strona organizacji tylko grupy PUBLIC, więc nie potrzebują osobnego warunku widoczności.

### 10.3 Zachowanie

- **„Dostosuj”**
  - Przycisk stoi obok pickera w edycji grupy i w **edycji** terminu. Przy tworzeniu terminu go nie ma, bo termin jeszcze nie istnieje.
  - Otwiera `SceneEditorModal` (`ModalSheet size="wide"`) z iframe pluginu w nowym punkcie rozszerzenia **`scene.editor`**: stała `SCENE_EDITOR` w `extensionPoints.ts`, prefiks `RENDER` w `CONTEXT_TYPE_PREFIX`, ścieżka pluginu `/customize`, kontekst `{ target: "group" | "term", id }`. Manifest `plugins/scenes` dostaje ten punkt.
  - Przycisk jest widoczny tylko dla aktywnego organizatora i tylko wtedy, gdy włączony plugin deklaruje `scene.editor`. Bez pluginu sceny, picker i kafle działają dalej.
- **Start edycji (*copy-on-write*):**
  - Kreator otwiera się na rozstrzygniętej scenie właściciela.
  - Termin bez własnej sceny przy pierwszym zapisie dostaje `scene_template_id` = bieżący szablon efektywny (z grupy albo domyślny), kopię rozstrzygniętego układu, kadrowanie i przyciemnienie grupy oraz **kopie obrazów grupy jako nowe pliki** (osobne wiersze `media` terminu). Potem termin zmienia się niezależnie od grupy.
  - Gdy nie ma żadnego szablonu, start następuje z `defaultLayout()` i neutralnego tła.
- **Po dostosowaniu:**
  - Zmiana układu szablonu przez admina nie dotyczy już tego właściciela.
  - Tło i awatar szablonu dalej działają, dopóki nie ma własnych.
  - Formularz pokazuje podsumowanie „<szablon> ✓ Dostosowano” (`CustomSceneSummary`) ze statusem obrazów („Odrzucone”, „W weryfikacji”, nic dla APPROVED).
- **„Przywróć szablon”** (`DELETE …/scene/custom`, po potwierdzeniu, od razu, bez „Zapisz”) czyści `custom_layout`, `custom_background_*` i usuwa własne media. Pliki są usuwane przez outbox. Termin zostaje przy swoim przypiętym szablonie.
- **„Jak w grupie”** na dostosowanym terminie to **pełny reset** po potwierdzeniu i „Zapisz”: szablon, kolumny `custom_*`, własne obrazy i token. Termin wraca do sceny grupy.
- **Zmiana szablonu przy dostosowanym układzie** wymaga potwierdzenia przez `ConfirmDeleteDialog` („Zmienić szablon?”) i czyści tylko `custom_layout`; własne tło i awatar zostają.
- **Formularz terminu** wysyła `scene_template_id` tylko po jawnym wyborze w pickerze, więc zwykłe „Zapisz” po pracy w kreatorze nie cofa dostosowania.
- **Przyciemnienie:**
  - warstwa `rgba(10,20,15, dim/100)` nad własnym tłem;
  - jasna podkładka pod każdym miejscem (`seat_size × 1,32`, biel 32 %).
  - Rysuje to `SceneView` (aplikacja) i `Stage` (plugin).
- **Kreator w trybie organizatora:**
  - Te same pola, suwaki, przeciąganie, klawiatura, cofanie i autozapis co u admina.
  - Bez metadanych szablonu (nazwa, kategoria, publikacja, kolejność).
  - Dochodzą sekcje „Tło” (upload, kadrowanie, przyciemnienie, status) i „Awatar sceny” (upload, „Użyj tła sceny”, status).
  - Tryb organizatora to osobna strona pluginu `/customize` złożona z `SceneEditor`, `Stage`, `AvatarSection` i nowego `BackgroundSection`; `useSceneAutosave` dostaje wstrzykiwany adapter. Strona admina działa jak wcześniej.
- **Zamknięcie okna:**
  - Okno zamyka przycisk **„Gotowe” w aplikacji** (obok statusu zapisu: w nagłówku na komputerze, na dole na telefonie). Plugin nie wysyła `done`.
  - „Gotowe”, ✕, kliknięcie w tło i Esc z elementów aplikacji idą tą samą drogą: gdy zapis trwa albo się nie udał, aplikacja pyta („Wróć do edycji” / „Zamknij mimo to”). Esc wewnątrz iframe nie dociera do aplikacji (świadome ograniczenie).
  - Po zamknięciu aplikacja unieważnia zapytania `organizer-scene`, `term`, `groupAccess`, `groupTerms`, `organizationGroupTerms`, `group` i `search`, więc nową scenę widać bez przeładowania.
- **API organizatora** (autoryzacja: aktywny organizator grupy, dla terminu organizator jego grupy, inaczej 403; kolejność 404 → 403 → 400 → 409; token `scene_updated_at` w treści `PUT`, 409 „Ktoś inny zmienił tę scenę. Odśwież stronę.”; polskie 400 z serwisu; każda trasa odpowiada 200 z `OrganizerSceneResponse`):
  - `GET` i `PUT /api/groups/{id}/scene`, `GET` i `PUT /api/terms/{id}/scene`: układ, kadrowanie, przyciemnienie, obrazy ze statusami, `inherits`, `scene_updated_at` i `own_template_id` (własny `scene_template_id` grupy lub terminu; `null` dla terminu, który tylko dziedziczy szablon grupy — wtedy potwierdzenie „Przywróć szablon” we wtyczce mówi „Termin wróci do sceny grupy.”);
  - `POST` i `DELETE .../scene/background`, `POST` i `DELETE .../scene/avatar` (upload ≤ 15 MB, JPEG/PNG/WebP);
  - `DELETE .../scene/custom` = „Przywróć szablon”;
  - wiersz 85 macierzy uprawnień (`PUT`/`DELETE`, EDIT/`mcp:edit`); `GET` i uploady `POST` są w wierszach 26/27/32/33; nowy wzorzec w `UPLOAD_IMAGE_RULES`.
  - Osobne endpointy są potrzebne, bo `UpdateGroupRequest` wymaga `name`.
- **Host pluginu w panelu:** jedyny nasłuch komunikatów (`usePluginMessageHandler` z `onSaveState`) żyje w `SceneEditorModal`, tylko gdy okno jest otwarte. Okno ignoruje `routeChange`, więc nie zmienia adresu strony.

### 10.4 Testy fazy 2

- **Backend:**
  - migracja `0119+`: round-trip, outbox przy downgrade dla plików;
  - `GET`/`PUT /scene` grupy i terminu: walidacja, 409, 403 dla nie-organizatora i dla organizatora innej grupy;
  - copy-on-write: zmiana układu szablonu nie rusza dostosowanego właściciela;
  - „Dostosuj” na terminie bez nadpisania przypina szablon efektywny;
  - rozstrzyganie: dostosowany termin, termin dziedziczący po dostosowanej grupie, własne tło APPROVED / REJECTED (moderacja po fakcie), własny awatar przed tłem;
  - prywatność: grupa PRIVATE, członek kontra anonim kontra wyszukiwarka;
  - `DELETE /scene/custom` z outboxem;
  - budżet zapytań wyszukiwarki i strony organizacji bez zmian (`count_queries`).
- **Frontend (aplikacja):**
  - przycisk „Dostosuj” (tylko edycja), okno `scene.editor` z kontekstem, zamknięcie przyciskiem „Gotowe” z ochroną przed utratą zmian, unieważnienie zapytań;
  - znacznik „Dostosowano” i potwierdzenie przy zmianie szablonu;
  - przyciemnienie i podkładki w `SceneView`;
  - jeden nasłuch komunikatów w panelu.
- **Plugin:**
  - trasa `/customize` dla grupy i terminu;
  - sekcje tła i awatara ze statusem moderacji;
  - autozapis do endpointów organizatora;
  - `saveState` (bez `done`).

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

**Faza 2:**

16. Organizator klika „🎨 Dostosuj scenę” w edycji grupy albo „🎨 Dostosuj dla tego terminu” w edycji terminu. W oknie z kreatorem przestawia miejsca, zmienia liczbę osób, resztę i rozmiar awatarów. Każda zmiana zapisuje się sama. Od tej chwili zmiany układu szablonu przez admina go nie dotyczą. „Przywróć szablon” (po potwierdzeniu) od razu wraca do szablonu, bez „Zapisz”.
17. Organizator wgrywa własne tło, kadruje je i ustawia przyciemnienie 0–60 %. Tło widać **od razu** z tym kadrem, przyciemnieniem i jasnymi podkładkami pod miejscami: wszystkim w grupie PUBLIC, a w grupie PRIVATE tylko członkom i organizatorom. Nie-członkowie, goście i anonimowi w grupie PRIVATE widzą obrazy szablonu z własnym układem grupy. Gdy admin odrzuci obraz w `/admin/photos`, grupa lub termin tego obrazu znów pokazuje wszystkim tło szablonu, a organizator widzi „Odrzucone” w kreatorze i w podsumowaniu (bez powiadomienia). Kopie, które terminy dostały przy copy-on-write, to osobne wiersze z etykietą terminu i admin odrzuca je osobno (świadome ryzyko).
18. Organizator wgrywa własny awatar sceny. Od razu pokazuje się on na kaflach terminu i grupy (wyszukiwarka, strona organizacji) tym, którzy mogą go widzieć. „Użyj tła sceny” wraca do tła. Po odrzuceniu kafel wraca po łańcuchu: własne tło → awatar szablonu → tło szablonu → awatar systemowy → kolor marki.
19. Termin może mieć własny układ, tło i awatar. Jego pierwsza zmiana kopiuje scenę grupy (szablon, układ, kadr, przyciemnienie, obrazy jako nowe pliki). Pozostałe terminy dalej dziedziczą po grupie. „Jak w grupie” na dostosowanym terminie najpierw pyta, a przy „Zapisz” usuwa własny układ i obrazy terminu.
20. Uczestnik, gość, organizator innej grupy i admin, który nie jest organizatorem, nie widzą „Dostosuj” i dostają 403 z każdego endpointu sceny (404 dla brakującej albo usuniętej grupy lub terminu).
21. Wybór innego szablonu przy dostosowanej scenie pyta „Zmienić szablon?” i zastępuje tylko układ miejsc. Własne tło i awatar zostają.
22. Zamknięcie kreatora („Gotowe”, ✕, tło albo Esc z elementów aplikacji), gdy zapis trwa albo się nie udał, pyta „Odrzucić zmiany?” („Wróć do edycji” / „Zamknij mimo to”). Tab nie wychodzi poza okno. Po zamknięciu unieważniane są prefiksy `organizer-scene`, `term`, `groupAccess`, `groupTerms`, `organizationGroupTerms`, `group` i `search`, więc formularz, strona terminu, widoki grupy i kafle wyszukiwarki pokazują nową scenę bez przeładowania. Zwykłe „Zapisz” formularza terminu potem zachowuje dostosowanie. Nieaktualny kreator dostaje „Ktoś inny zmienił tę scenę. Odśwież”.
23. Wyszukiwarka zostaje przy ≤ 7 zapytaniach na tryb. Budżety strony organizacji i wsadowe odczyty scen grup i terminów mają tyle samo zapytań co wcześniej.
24. Bez pluginu deklarującego `scene.editor` przycisk „Dostosuj” jest ukryty, a sceny, picker i kafle działają dalej.

## 12. Do ustalenia w analizie

**Faza 2 (rozstrzygnięte):**
- **Model mediów:** rozszerzenie `app/media` (wariant (a)) o `SCENE_BACKGROUND`/`SCENE_AVATAR` z celem `scene_group_id`/`scene_term_id`, FK `ON DELETE RESTRICT` (grupy i terminy są usuwane miękko). Obrazy sceny są moderowane po fakcie: APPROVED od razu, cron na VPS B ich nie skanuje (bierze tylko PENDING), admin zdejmuje je w `/admin/photos`. Bez powiadomienia organizatora. Odrzucenie nie przechodzi na kopie w terminach (decyzja właściciela z 2026-12-01).
- **Obsługa komunikatów pluginu w panelu:** w samym oknie `scene.editor` (`SceneEditorModal`), tylko gdy jest otwarte; jeden nasłuch na stronę. Okno zamyka „Gotowe” w aplikacji, a `routeChange` jest ignorowany.
- **Tryb organizatora w kreatorze:** osobna strona `/customize` złożona z istniejących części, bez propsa `mode`.
- **Wyszukiwarka a PRIVATE:** bez osobnego warunku. Wyszukiwarka pokazuje wiersz PRIVATE tylko jego członkom, więc własne obrazy wchodzą bez personalizacji i limit ≤ 7 zapytań zostaje.

**Faza 1 (rozstrzygnięte, dla porządku):**

- **Hosting pluginu na produkcji.** Dziś `docker-compose.yml` nie serwuje żadnego pluginu. Do wyboru: statyczny `plugins/scenes/dist` z nginx pod osobną domeną/portem albo pod tą samą domeną (np. `/plugins/scenes/`). Przy tej samej domenie sandbox `allow-scripts allow-same-origin` przestaje izolować plugin od aplikacji; dla własnego, zaufanego pluginu to akceptowalne, ale trzeba to zapisać jako świadome ryzyko.
- **Rejestracja manifestu** na produkcji (`PUT /api/plugins/scenes/manifest`) jako krok runbooka, z adresem `url` środowiska.
- **Podgląd w kreatorze:** import `SceneView` z aplikacji do pluginu (zależności React/Tailwind aplikacji w buildzie Vite pluginu) albo osobny lekki podgląd z tych samych funkcji `sceneLayout.ts`.
- **Gdy plugin jest wyłączony:** sceny dalej się wyświetlają i da się je wybierać (to aplikacja); znika tylko kreator. Analiza potwierdza, że nic w aplikacji nie zależy od włączonego pluginu.

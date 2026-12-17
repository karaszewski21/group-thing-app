# Wdrożenie gooo.pl na VPS (obok eduservice)

gooo.pl działa na tym samym serwerze co eduservice i jest wdrażane tak samo: **serwer sam buduje obrazy** z pobranego kodu.

Po `git push` do `main` dzieje się kolejno:

1. GitHub loguje się na VPS przez SSH (`appleboy/ssh-action`, jak w eduservice) i w `/var/www/education/gooo.pl` robi `git pull`.
2. Przez `sudo` uruchamia `deploy/remote-deploy.sh`, który:
   - buduje 4 obrazy (`gooo-backend`, `gooo-matcher`, `gooo-web`, `gooo-frontend`) **po jednym**, żeby zużycie pamięci przy budowie było jak najmniejsze; w tym czasie stara wersja dalej działa;
   - robi zrzut bazy;
   - restartuje kontenery;
   - czeka, aż backend odpowie na `/api/health`.

Jeśli budowa się nie uda, nic nie zostaje zrestartowane i działa poprzednia wersja.

**Pamięć przy budowie.** Najcięższy krok to eksport modelu moderacji tekstów (Bielik) w obrazie backendu: potrzebuje ok. 2–3 GB RAM. Wykonuje się w całości tylko przy pierwszej budowie. Później Docker bierze go z cache, dopóki nie zmienią się zależności backendu. Model „Powiązanych rzeczy” (embeddingi) nie jest w ogóle budowany (`WITH_EMBED_MODEL=false`). Pierwsze wdrożenie najlepiej uruchomić poza godzinami pracy eduservice i obserwować `free -h` (krok 7).

**Jak to wygląda na serwerze:**

```
internet ──▶ nginx na serwerze (porty 80/443, certyfikaty, też dla eduservice)
               ├─ education.metropolitan.pl ──▶ eduservice (3000/4000)
               └─ gooo.pl, *.gooo.pl ─────────▶ 127.0.0.1:8180 ──▶ kontenery „gooo”:
                                                  nginx → web (Next.js) / backend (API)
                                                  postgres, matcher (bez portów)
```

Kontenery gooo.pl mają nazwy z przedrostkiem `gooo-` i limity pamięci (łącznie ok. 3 GB), żeby nie zabrały RAM-u eduservice. Z internetu nie widać żadnego ich portu. Port `127.0.0.1:8180` jest dostępny tylko z samego serwera.

Pliki:

| Plik | Do czego |
|---|---|
| `.github/workflows/deploy.yml` | pipeline: SSH na serwer, `git pull`, uruchomienie skryptu |
| `deploy/docker-compose.prod.yml` | kontenery gooo.pl na serwerze |
| `deploy/remote-deploy.sh` | skrypt na serwerze: budowa, zrzut bazy, restart, kontrola |
| `deploy/host-nginx-gooo.pl.conf` | wpis dla nginx na serwerze (vhost) |
| `deploy/env.prod.example` | wzór `.env` (w katalogu głównym `gooo.pl`) z sekretami serwera |

Wszystkie polecenia `docker` na serwerze wymagają `sudo`, tak jak w eduservice.

## 0. Sprawdź przed startem (na serwerze)

```bash
free -h                          # ile RAM jest wolne; gooo.pl potrzebuje ok. 1,5–2 GB
df -h /                          # potrzeba ok. 15 GB wolnego miejsca (obrazy + cache budowy)
swapon --show                    # pusto = brak swapu; przy budowie na serwerze dodaj 2 GB (niżej)
sudo ss -tlnp | grep ':8180 '    # pusto = port 8180 wolny (inaczej zmień GOOO_HTTP_PORT i vhost)
nginx -v                         # wersja nginx na serwerze
```

Budowa obrazu `web` (`next build`) pobiera czcionki przez `next/font/google`, więc maszyna, na której się buduje, musi mieć wychodzący dostęp HTTPS do `fonts.googleapis.com` i `fonts.gstatic.com` (`curl -sI https://fonts.gstatic.com | head -1` zwraca kod HTTP). Odwiedzający potem z Google Fonts się nie łączą, bo czcionki są serwowane z naszego serwera.

Jeśli serwer nie ma swapu, dodaj go. Swap to zapas pamięci na dysku: chroni eduservice, gdy budowa chwilowo zużyje więcej RAM-u.

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Jeśli wolnego RAM-u jest mniej niż ok. 1,5 GB, ustaw w `.env` `MODERATION_TEXT_ENABLED=false`. Oszczędza to ok. 0,5 GB, ale wyłącza automatyczną moderację tekstów.

## 1. Kod na serwerze (raz)

Twój użytkownik na serwerze, ten sam co w `VPS_USER` eduservice, potrzebuje dostępu do repozytorium `group-thing-app` na GitHubie. Najprościej dodać jego klucz publiczny jako *Deploy key* (tylko odczyt): *Settings → Deploy keys → Add deploy key* w repo `group-thing-app`.

```bash
cat ~/.ssh/id_rsa.pub        # skopiuj do Deploy keys

sudo mkdir -p /var/www/education/gooo.pl
sudo chown "$USER": /var/www/education/gooo.pl
git clone git@github.com:karaszewski21/group-thing-app.git /var/www/education/gooo.pl
```

Jeśli GitHub odrzuci klucz, bo ten sam klucz jest już deploy key w repo eduservice (GitHub na to nie pozwala), wygeneruj osobny klucz i dodaj go do `~/.ssh/config` jako alias hosta. Wtedy pomogę zmienić adres repo.

## 2. Ustawienia w GitHubie (raz)

W repo `group-thing-app` otwórz *Settings → Environments → New environment*, nazwij je `production` i dodaj **Environment secrets**. Wartości są takie same jak w eduservice:

| Nazwa | Wartość |
|---|---|
| `VPS_HOST` | IP serwera |
| `VPS_USER` | użytkownik SSH |
| `SSH_KEY` | klucz prywatny, którym GitHub loguje się na serwer |
| `SUDO_PASSWORD` | hasło `sudo` tego użytkownika |

Nic więcej w GitHubie nie jest potrzebne. Token Hugging Face i klucze Google leżą na serwerze (krok 6). Jeśli wcześniej dodałeś w GitHubie `HF_TOKEN` albo zmienne `NEXT_PUBLIC_*`, możesz je usunąć.

W ustawieniach środowiska `production` możesz włączyć *Required reviewers*. Wtedy każde wdrożenie czeka na Twoje „Approve”. Przydaje się to przy wydaniach z migracją, które wymagają wcześniejszych kroków z runbooka w `architecture.md`.

## 3. DNS

W panelu domeny `gooo.pl` dodaj dwa rekordy A wskazujące na IP serwera, tego samego co eduservice:

| Nazwa | Typ | Wartość |
|---|---|---|
| `gooo.pl` (`@`) | A | `<IP>` |
| `*.gooo.pl` (`*`) | A | `<IP>` |

Rekord `*` obsługuje subdomeny organizacji (`<slug>.gooo.pl`). Inne nazwy w strefie, np. `mg` od Mailguna, trzeba dopisać do zarezerwowanych slugów (`architecture.md`, sekcja „Organization subdomains”, krok 1).

## 4. Certyfikat HTTPS (raz)

W eduservice certyfikat wystawia `certbot --nginx`. Tu potrzebny jest certyfikat *wildcard* (`*.gooo.pl`), a ten Let's Encrypt wydaje tylko po potwierdzeniu przez DNS: certbot tymczasowo dodaje rekord TXT w strefie domeny. Do tego potrzebuje wtyczki dla dostawcy DNS. Przykład dla **Cloudflare**:

```bash
sudo apt install -y python3-certbot-dns-cloudflare
sudo mkdir -p /root/.secrets
sudo nano /root/.secrets/cloudflare.ini   # dns_cloudflare_api_token = <token z uprawnieniem Zone:DNS:Edit>
sudo chmod 600 /root/.secrets/cloudflare.ini

sudo certbot certonly --dns-cloudflare --dns-cloudflare-credentials /root/.secrets/cloudflare.ini \
  -d gooo.pl -d '*.gooo.pl' \
  --deploy-hook 'systemctl reload nginx'
sudo certbot renew --dry-run
```

Jeśli certbot jest zainstalowany przez snap (`snap list | grep certbot`), wtyczkę instaluje się też przez snap: `sudo snap install certbot-dns-cloudflare` i `sudo snap connect certbot:plugin certbot-dns-cloudflare`.

Dla innych dostawców jest inna wtyczka, np. `python3-certbot-dns-ovh` albo `python3-certbot-dns-digitalocean`. Bez wtyczki zostaje `--manual --preferred-challenges dns`, ale wtedy co 90 dni trzeba ręcznie powtarzać odnowienie.

Certbot przy eduservice zostaje bez zmian. Odnawia certyfikaty obu aplikacji jednym `certbot renew`.

## 5. nginx na serwerze (raz)

```bash
cd /var/www/education/gooo.pl
sudo cp deploy/host-nginx-gooo.pl.conf /etc/nginx/sites-available/gooo.pl
sudo ln -s /etc/nginx/sites-available/gooo.pl /etc/nginx/sites-enabled/gooo.pl
sudo nginx -t && sudo systemctl reload nginx
```

`nginx -t` sprawdza całą konfigurację, także eduservice. Jeśli zgłosi błąd, nie przeładowuj nginx, tylko pokaż mi komunikat. Do czasu pierwszego wdrożenia `https://gooo.pl` zwraca błąd 502, bo kontenery jeszcze nie działają. To normalne.

## 6. Plik `.env` w katalogu głównym `gooo.pl` (raz)

```bash
cd /var/www/education/gooo.pl
sudo cp deploy/env.prod.example .env
sudo chmod 600 .env
sudo nano .env
```

Skrypt i polecenia `docker compose` w tym README czytają go przez `--env-file ../.env` (uruchamiane z katalogu `deploy/`). Plik musi mieć nazwy zmiennych z `deploy/env.prod.example`, a nie z lokalnego `.env` do developmentu.

- `POSTGRES_PASSWORD` i `JWT_SECRET` wygeneruj poleceniem `openssl rand -hex 32`.
- Klucze `SPACES_*` (zdjęcia) przepisz ze swojego lokalnego `.env`. Bez nich dodawanie zdjęć jest wyłączone.
- `GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` i `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` przepisz z lokalnego `.env`. To wartości publiczne, wbudowywane w obraz `gooo-web` przy budowie.

Token Hugging Face (do eksportu modelu moderacji przy budowie) trzymaj w osobnym pliku, dostępnym tylko dla roota i leżącym poza repozytorium:

```bash
sudo install -d -m 700 /root/.secrets
sudo nano /root/.secrets/hf_token       # sam token, jedna linia
sudo chmod 600 /root/.secrets/hf_token
```

Nie zapisuj tych wartości w repo ani w czacie. Git ignoruje plik `.env`, więc `git pull` go nie ruszy.

## 7. Pierwsze wdrożenie

Pierwsze wdrożenie uruchom **poza godzinami pracy eduservice**: pushem do `main` albo przyciskiem *Run workflow*. W tym czasie obserwuj pamięć na serwerze:

```bash
watch -n 5 free -h                         # wolny RAM i swap
```

Możesz też uruchomić je ręcznie na serwerze, żeby widzieć postęp na bieżąco: `cd /var/www/education/gooo.pl && git pull && sudo bash deploy/remote-deploy.sh`. Nie rób tego jednak, gdy w GitHubie trwa wdrożenie, bo dwie budowy naraz zużyją podwójną ilość pamięci.

Trwa to ok. 20–40 minut, a najdłużej eksport modelu w `=== build backend ===`. Jeśli wolny RAM i swap zaczną się kończyć, przerwij budowę klawiszami `Ctrl+C`. Stara wersja i eduservice działają dalej.

Kolejne wdrożenia idą już przez pipeline, po pushu do `main` (*Actions → Deploy to VPS*), i korzystają z cache, więc są dużo krótsze.

1. Krok *Deploy* kończy się komunikatem `=== DEPLOY OK ===`.
2. Przy pierwszym starcie backend zakłada schemat bazy i wgrywa słowniki, czyli kategorie i ok. 54 tys. miejscowości. Może to potrwać kilka minut, a skrypt czeka do 10.

Sprawdzenie na serwerze:

```bash
cd /var/www/education/gooo.pl/deploy
sudo docker compose --env-file ../.env -f docker-compose.prod.yml ps
sudo docker compose --env-file ../.env -f docker-compose.prod.yml logs frontend | grep 40-public-host.sh
# oczekiwane: "client address from X-Forwarded-For" i "subdomains on for *.gooo.pl"
# ("TLS off" jest tu poprawne, bo HTTPS obsługuje nginx na serwerze)
sudo docker stats --no-stream      # zużycie RAM przez kontenery gooo-* i eduservice
```

## 8. Zabezpiecz konta testowe — OBOWIĄZKOWO, po pierwszym wdrożeniu

Migracje zakładają trzy konta deweloperskie, `admin`, `editor` i `viewer`, a ich hasła są zapisane w repozytorium. Ustaw nowe hasło dla `admin` i wyłącz logowanie na pozostałe dwa:

```bash
cd /var/www/education/gooo.pl/deploy
sudo docker compose --env-file ../.env -f docker-compose.prod.yml exec backend python -c '
import asyncio, getpass, os, asyncpg
from app.core.security import hash_password
h = hash_password(getpass.getpass("Nowe haslo admina: "))
async def main():
    c = await asyncpg.connect(os.environ["DATABASE_URL"].replace("+asyncpg", ""))
    print(await c.execute("UPDATE users SET password_hash = $1 WHERE username = $2", h, "admin"))
    print(await c.execute("UPDATE users SET password_hash = NULL WHERE username IN ($1, $2)", "viewer", "editor"))
    await c.close()
asyncio.run(main())
'
```

Oczekiwany wynik: `UPDATE 1` i `UPDATE 2`.

**Własne konto administratora.** Wpisz swój adres w `.env`, np. `BOOTSTRAP_ADMIN_EMAILS=ty@example.com` (kilka adresów rozdziel przecinkami), i uruchom `compose up -d backend`. Konto z tym adresem dostaje uprawnienie ADMIN przy najbliższym logowaniu, ale tylko wtedy, gdy adres jest potwierdzony: przez Google albo linkiem z maila. Ustawienie działa też na zupełnie nowej bazie, więc po odtworzeniu serwera nie trzeba nic robić ręcznie. Usunięcie adresu z listy nie odbiera uprawnienia, które konto już dostało.

## 9. Sprawdzenie

- `https://gooo.pl` otwiera stronę główną z kłódką.
- `http://gooo.pl` przekierowuje na `https://`.
- Rejestracja i logowanie działają.
- Po założeniu organizacji działa `https://<slug>.gooo.pl`.
- eduservice dalej działa: otwórz `https://education.metropolitan.pl`.
- W Google Cloud Console: origin logowania Google ustaw tylko na `https://gooo.pl`. Klucz Map dopuść dla `https://gooo.pl/*` i `https://*.gooo.pl/*`.

## 10. Kopie zapasowe

Każde wdrożenie robi zrzut bazy do `/var/backups/gooo/pre-deploy-*.dump`, poza katalogiem `/var/www`. Dodatkowo ustaw codzienny zrzut o 3:30, trzymany 14 dni:

```bash
sudo tee /etc/cron.d/gooo-backup >/dev/null <<'EOF'
30 3 * * * root cd /var/www/education/gooo.pl/deploy && docker compose --env-file ../.env -f docker-compose.prod.yml exec -T postgres pg_dump -U aj -Fc aj > /var/backups/gooo/gooo-$(date +\%F).dump && find /var/backups/gooo -name '*.dump' -mtime +14 -delete
EOF
```

Kopie leżą na tym samym serwerze, więc raz na jakiś czas pobierz je do siebie.

## 11. Kolejne wydania i wycofanie

- **Wydanie:** `git push` do `main` i gotowe. Zrzut bazy robi się automatycznie. Jeśli wydanie dodaje migrację z runbookiem w `architecture.md`, wykonaj jego wcześniejsze kroki **przed** pushem albo włącz *Required reviewers* (krok 2).
- **Ponowne wdrożenie bez nowego commita:** *Actions → Deploy to VPS → Run workflow*.
- **Wycofanie, gdy wydanie nie miało migracji:** przed każdą budową skrypt zapisuje działające obrazy pod nazwą `:previous`. Żeby do nich wrócić:
  ```bash
  cd /var/www/education/gooo.pl/deploy
  for s in backend matcher web frontend; do sudo docker tag gooo-$s:previous gooo-$s:latest; done
  sudo docker compose --env-file ../.env -f docker-compose.prod.yml up -d
  ```
  Następny push zbuduje obrazy od nowa z aktualnego kodu.
- **Miejsce na dysku:** cache budowy rośnie z czasem. Sprawdzisz go poleceniem `sudo docker system df`. W razie potrzeby usuń go: `sudo docker builder prune` (następna budowa znowu wyeksportuje model, więc potrwa dłużej).
- **Wycofanie wydania z migracją:** według runbooka w `architecture.md` albo przez przywrócenie zrzutu `pre-deploy-*.dump`.

Bazę obejrzysz bez otwierania portu: `sudo docker compose --env-file ../.env -f docker-compose.prod.yml exec postgres psql -U aj -d aj`.

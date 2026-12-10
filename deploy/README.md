# Wdrożenie gooo.pl na VPS (obok eduservice)

gooo.pl działa na tym samym serwerze co eduservice, według tego samego schematu, z jedną różnicą: **obrazy buduje GitHub, a nie serwer**.

Po `git push` do `main` dzieje się kolejno:

1. **GitHub Actions** buduje 4 obrazy (`aj-backend`, `aj-matcher`, `aj-web`, `aj-frontend`) i zapisuje je w **GitHub Container Registry** (`ghcr.io`), czyli prywatnym magazynie obrazów przy repozytorium.
2. GitHub loguje się na VPS przez SSH (`appleboy/ssh-action`, jak w eduservice) i w `/var/www/education/gooo.pl` robi `git pull`.
3. Przez `sudo` uruchamia `deploy/remote-deploy.sh`, który:
   - pobiera nowe obrazy,
   - robi zrzut bazy,
   - restartuje kontenery,
   - czeka, aż backend odpowie na `/api/health`,
   - usuwa obrazy starsze niż poprzednie wydanie.

**Dlaczego nie budujemy na serwerze:** budowanie backendu obejmuje eksport modeli AI i potrzebuje kilku GB RAM. Na współdzielonym VPS mogłoby zabraknąć pamięci, a wtedy system zabija procesy, także te należące do eduservice.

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
| `.github/workflows/deploy.yml` | pipeline: budowa obrazów i wdrożenie |
| `deploy/docker-compose.prod.yml` | kontenery gooo.pl na serwerze |
| `deploy/remote-deploy.sh` | skrypt uruchamiany na serwerze przy każdym wdrożeniu |
| `deploy/host-nginx-gooo.pl.conf` | wpis dla nginx na serwerze (vhost) |
| `deploy/env.prod.example` | wzór `deploy/.env` z sekretami serwera |

Wszystkie polecenia `docker` na serwerze wymagają `sudo`, tak jak w eduservice.

## 0. Sprawdź przed startem (na serwerze)

```bash
free -h                          # ile RAM jest wolne; gooo.pl potrzebuje ok. 1,5–2 GB
df -h /                          # potrzeba ok. 10 GB wolnego miejsca
sudo ss -tlnp | grep ':8180 '    # pusto = port 8180 wolny (inaczej zmień GOOO_HTTP_PORT i vhost)
nginx -v                         # wersja nginx na serwerze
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

W *Settings → Secrets and variables → Actions* dodaj:

- **Repository secret** `HF_TOKEN`: token Hugging Face z dostępem do `speakleash/Bielik-Guard-0.1B-v1.1` (potrzebny przy budowie obrazu backendu).
- **Repository variables** (opcjonalnie) `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` i `NEXT_PUBLIC_GOOGLE_CLIENT_ID`. To wartości publiczne, wbudowywane w obraz `aj-web`.

W ustawieniach środowiska `production` możesz włączyć *Required reviewers*. Wtedy obrazy budują się po każdym pushu, ale wdrożenie czeka na Twoje „Approve”. Przydaje się to przy wydaniach z migracją, które wymagają wcześniejszych kroków z runbooka w `architecture.md`.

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

## 6. Plik `deploy/.env` (raz)

```bash
cd /var/www/education/gooo.pl/deploy
sudo cp env.prod.example .env
sudo chmod 600 .env
sudo nano .env
```

- `POSTGRES_PASSWORD` i `JWT_SECRET` wygeneruj poleceniem `openssl rand -hex 32`.
- Klucze `SPACES_*` (zdjęcia) przepisz ze swojego lokalnego `.env`. Bez nich dodawanie zdjęć jest wyłączone.
- Linie `IMAGE_PREFIX` i `IMAGE_TAG` dopisze pipeline.

Nie zapisuj tych wartości w repo ani w czacie. Git ignoruje plik `.env`, więc `git pull` go nie ruszy.

## 7. Pierwsze wdrożenie

1. Zacommituj i wypchnij kod razem z folderem `deploy/` i plikiem `.github/workflows/deploy.yml`.
2. Push do `main` uruchamia pipeline. Postęp widać w zakładce *Actions → Deploy to VPS*.
3. Pierwsza budowa trwa ok. 15–30 minut, bo przygotowuje modele AI. Kolejne korzystają z cache.
4. Krok *Deploy* kończy się komunikatem `=== DEPLOY OK ===`. Przy pierwszym starcie backend zakłada schemat bazy i wgrywa słowniki, czyli kategorie i ok. 54 tys. miejscowości. Może to potrwać kilka minut, a skrypt czeka do 10.

Sprawdzenie na serwerze:

```bash
cd /var/www/education/gooo.pl/deploy
sudo docker compose -f docker-compose.prod.yml ps
sudo docker compose -f docker-compose.prod.yml logs frontend | grep 40-public-host.sh
# oczekiwane: "client address from X-Forwarded-For" i "subdomains on for *.gooo.pl"
# ("TLS off" jest tu poprawne, bo HTTPS obsługuje nginx na serwerze)
sudo docker stats --no-stream      # zużycie RAM przez kontenery gooo-* i eduservice
```

## 8. Zabezpiecz konta testowe — OBOWIĄZKOWO, po pierwszym wdrożeniu

Migracje zakładają trzy konta deweloperskie, `admin`, `editor` i `viewer`, a ich hasła są zapisane w repozytorium. Ustaw nowe hasło dla `admin` i wyłącz logowanie na pozostałe dwa:

```bash
cd /var/www/education/gooo.pl/deploy
sudo docker compose -f docker-compose.prod.yml exec backend python -c '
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
30 3 * * * root cd /var/www/education/gooo.pl/deploy && docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U aj -Fc aj > /var/backups/gooo/gooo-$(date +\%F).dump && find /var/backups/gooo -name '*.dump' -mtime +14 -delete
EOF
```

Kopie leżą na tym samym serwerze, więc raz na jakiś czas pobierz je do siebie.

## 11. Kolejne wydania i wycofanie

- **Wydanie:** `git push` do `main` i gotowe. Zrzut bazy robi się automatycznie. Jeśli wydanie dodaje migrację z runbookiem w `architecture.md`, wykonaj jego wcześniejsze kroki **przed** pushem albo włącz *Required reviewers* (krok 2).
- **Ponowne wdrożenie bez nowego commita:** *Actions → Deploy to VPS → Run workflow*.
- **Wycofanie, gdy wydanie nie miało migracji:** w `deploy/.env` ustaw `IMAGE_TAG` na poprzedni SHA (skrypt wypisuje go w logu jako `previous`) i uruchom `sudo docker compose -f docker-compose.prod.yml up -d`. Serwer trzyma obrazy bieżącego i poprzedniego wydania.
- **Wycofanie wydania z migracją:** według runbooka w `architecture.md` albo przez przywrócenie zrzutu `pre-deploy-*.dump`.

Bazę obejrzysz bez otwierania portu: `sudo docker compose -f docker-compose.prod.yml exec postgres psql -U aj -d aj`.

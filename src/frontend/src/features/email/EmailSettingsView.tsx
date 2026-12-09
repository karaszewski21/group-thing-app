import { Info, Mail } from "lucide-react";
import type { ReactNode } from "react";
import type { EmailCategory, EmailPreferencesResponse } from "../../api/email";
import { FOCUS_CLASS } from "../../components/shared/chipStyles";
import { useEmailPreferences } from "../../hooks/useEmailPreferences";
import { useEmailVerificationRequest } from "../../hooks/useEmailVerificationRequest";
import { AccountSubPageHeader } from "../account/AccountSubPageHeader";
import { ACCOUNT_SECTION_LABEL } from "../account/accountPageStyles";
import { EmailCategoryToggle } from "./EmailCategoryToggle";
import { EMAIL_CATEGORY_LABELS } from "./unsubscribeToken";
import {
  resolveEmailSettingsView,
  type EmailAddressState,
  type EmailSettingsView as View,
} from "./emailSettingsViewState";

const INTRO = "Wybierz, o czym chcesz dostawać maile. Powiadomienia w aplikacji działają zawsze.";

const CATEGORY_ICONS: Record<EmailCategory, { glyph: string; tone: string }> = {
  RESERVATIONS: { glyph: "🔁", tone: "bg-primary-soft" },
  WANTS: { glyph: "🔎", tone: "bg-accent-soft" },
};

const CATEGORY_HINTS: Record<EmailCategory, string> = {
  RESERVATIONS: "Ktoś wziął Twoją rzecz, propozycje wymian, potwierdzenie po terminie",
  WANTS: "Nowe rzeczy pasujące do tego, czego szukasz (najwyżej 1 mail dziennie na wpis)",
};

const BADGES: Partial<Record<EmailAddressState, { label: string; tone: string }>> = {
  verified: { label: "Potwierdzony", tone: "bg-primary-soft text-primary-fg" },
  unverified: {
    label: "Niepotwierdzony",
    tone: "bg-accent-soft text-accent-fg",
  },
  sent: { label: "Niepotwierdzony", tone: "bg-accent-soft text-accent-fg" },
  bounce: { label: "Wstrzymane", tone: "bg-danger-soft text-danger" },
  complaint: { label: "Wstrzymane", tone: "bg-danger-soft text-danger" },
};

const SECTION_HEADING = ACCOUNT_SECTION_LABEL;
const CARD = "rounded-[22px] border border-line bg-paper px-3.5 py-1";
const BUTTON = `inline-flex min-h-10 items-center justify-center rounded-full bg-primary px-3.5 text-[13px] font-extrabold text-on-primary disabled:opacity-60 aria-disabled:opacity-60 ${FOCUS_CLASS}`;
const NOTE = "my-2.5 rounded-2xl px-3.5 py-2.5 text-[13px]";

/** `/settings`: the account's mail address state and the notification mail
 * switches. Account mail (verification, password) cannot be turned off. */
export function EmailSettingsView() {
  const { data, loading, error, refetch, update } = useEmailPreferences();
  const verification = useEmailVerificationRequest();
  const view = resolveEmailSettingsView({
    preferences: data,
    loading,
    error,
    sent: verification.sent,
  });

  return (
    <div>
      <AccountSubPageHeader title="Powiadomienia e-mail" intro={INTRO} />
      <Body view={view} refetch={refetch} update={update} verification={verification} />
    </div>
  );
}

function Body({
  view,
  refetch,
  update,
  verification,
}: {
  view: View;
  refetch: () => Promise<void>;
  update: ReturnType<typeof useEmailPreferences>["update"];
  verification: ReturnType<typeof useEmailVerificationRequest>;
}) {
  switch (view.kind) {
    case "loading":
      return <SettingsSkeleton />;
    case "error":
      return (
        <div role="alert" className="rounded-2xl bg-danger-soft px-3.5 py-3 text-sm text-danger">
          <p>Nie udało się wczytać ustawień powiadomień.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className={`mt-2 font-extrabold underline ${FOCUS_CLASS}`}
          >
            Spróbuj ponownie
          </button>
        </div>
      );
    case "ready":
      return (
        <>
          <AddressCard view={view} verification={verification} />
          <Switches preferences={view.preferences} disabled={view.togglesDisabled} update={update} />
        </>
      );
  }
}

function AddressCard({
  view,
  verification,
}: {
  view: Extract<View, { kind: "ready" }>;
  verification: ReturnType<typeof useEmailVerificationRequest>;
}) {
  const { preferences, address } = view;
  const badge = BADGES[address];
  let detail: ReactNode = null;
  switch (address) {
    case "unverified":
      detail = (
        <ResendBlock verification={verification}>
          <p className="mb-2.5 text-[14px] leading-snug text-ink">
            Potwierdź adres, żeby maile zaczęły przychodzić. Do tego czasu nic nie wysyłamy.
          </p>
        </ResendBlock>
      );
      break;
    case "bounce":
      detail = (
        <ResendBlock verification={verification}>
          <p className="mb-2.5 text-[13px] text-ink-soft">
            Maile na ten adres nie dochodziły, więc przestaliśmy je wysyłać. Potwierdź adres jeszcze raz, żeby je
            wznowić.
          </p>
        </ResendBlock>
      );
      break;
    case "sent":
      detail = (
        <ResendBlock verification={verification}>
          <p role="status" className={`${NOTE} mt-0 bg-primary-soft font-bold text-primary-fg`}>
            Wysłaliśmy link na {preferences.email}. Sprawdź skrzynkę (także spam).
          </p>
        </ResendBlock>
      );
      break;
    case "complaint":
      detail = (
        <p role="status" className={`${NOTE} mt-0 mb-3.5 bg-danger-soft text-sm text-danger`}>
          Twój adres oznaczył nasz mail jako spam, więc przestaliśmy wysyłać powiadomienia. Jeśli to pomyłka, napisz do
          nas: {preferences.support_address}.
        </p>
      );
      break;
    case "unknown":
    case "verified":
      break;
  }

  return (
    <section aria-labelledby="email-address-heading" className={CARD}>
      <div className="flex items-center gap-3 py-3.5">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-primary-soft text-primary-fg"
        >
          <Mail className="h-5 w-5" strokeWidth={2.2} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 id="email-address-heading" className="text-[12.5px] font-extrabold text-ink-soft">
            Maile wysyłamy na
          </h2>
          <span className="text-base font-extrabold break-all text-ink">{preferences.email ?? "Brak adresu e-mail"}</span>
        </div>
        {badge && (
          <span className={`flex-none rounded-full px-2.5 py-0.5 text-xs font-extrabold ${badge.tone}`}>
            {badge.label}
          </span>
        )}
      </div>
      {detail}
    </section>
  );
}

function ResendBlock({
  verification,
  children,
}: {
  verification: ReturnType<typeof useEmailVerificationRequest>;
  children: ReactNode;
}) {
  const { request, sending, sent, secondsLeft, error } = verification;
  const coolingDown = secondsLeft > 0;
  let label = "Wyślij link weryfikacyjny";
  if (sending) label = "Wysyłanie…";
  else if (coolingDown) label = `Wyślij ponownie za ${secondsLeft} s`;
  else if (sent) label = "Wyślij ponownie";

  return (
    <>
      {children}
      <div className="pb-3.5">
        <button
          type="button"
          disabled={sending}
          aria-disabled={coolingDown || undefined}
          onClick={() => {
            if (coolingDown) return;
            void request();
          }}
          className={BUTTON}
        >
          {label}
        </button>
        {error && (
          <p role="alert" className={`${NOTE} mb-0 bg-danger-soft text-sm text-danger`}>
            {error}
          </p>
        )}
      </div>
    </>
  );
}

function Switches({
  preferences,
  disabled,
  update,
}: {
  preferences: EmailPreferencesResponse;
  disabled: boolean;
  update: ReturnType<typeof useEmailPreferences>["update"];
}) {
  const allOn = preferences.all_enabled;
  return (
    <>
      {!preferences.notifications_live && (
        <p role="status" className={`${NOTE} flex gap-2 bg-cream text-[13.5px] leading-snug text-ink-soft`}>
          <Info aria-hidden="true" className="mt-px h-[17px] w-[17px] flex-none" strokeWidth={2.2} />
          Powiadomienia e-mail ruszają wkrótce. Twoje ustawienia zapiszemy już teraz.
        </p>
      )}
      <section aria-label="Wszystkie powiadomienia e-mail" className={`${CARD} mt-3.5`}>
        <EmailCategoryToggle
          main
          label="Wszystkie powiadomienia e-mail"
          hint={
            allOn
              ? "Wyłącz, żeby nie dostawać żadnych maili z powiadomieniami"
              : "Wyłączone — nie wyślemy żadnego maila z powiadomieniem"
          }
          checked={allOn}
          disabled={disabled}
          onSave={(enabled) => update("ALL", enabled)}
        />
      </section>
      <section aria-labelledby="email-notifications-heading" className="mt-4">
        <h2 id="email-notifications-heading" className={SECTION_HEADING}>
          O czym piszemy
        </h2>
        <div className={CARD}>
          {preferences.categories.map(({ category, enabled }) => (
            <div key={category} className={`border-t border-line first:border-t-0 ${allOn ? "" : "opacity-60"}`}>
              <EmailCategoryToggle
                icon={<span className={`flex h-10 w-10 items-center justify-center rounded-xl ${CATEGORY_ICONS[category].tone}`}>{CATEGORY_ICONS[category].glyph}</span>}
                label={EMAIL_CATEGORY_LABELS[category]}
                hint={CATEGORY_HINTS[category]}
                checked={allOn && enabled}
                disabled={disabled || !allOn}
                onSave={(on) => update(category, on)}
              />
            </div>
          ))}
          <div className="flex items-center gap-3 border-t border-line py-3.5">
            <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-cream text-lg">
              🔐
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <strong className="text-[15.5px] font-extrabold text-ink">Wiadomości o koncie</strong>
              <small className="text-[13px] leading-snug text-ink-soft">Weryfikacja adresu, reset i zmiana hasła</small>
            </div>
            <span className="flex-none rounded-full bg-cream px-2.5 py-1 text-xs font-extrabold text-ink-soft">
              Zawsze włączone
            </span>
          </div>
        </div>
      </section>
    </>
  );
}

function SettingsSkeleton() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Wczytywanie ustawień…</span>
      <div aria-hidden="true" className="animate-pulse">
        <div className={`${SECTION_HEADING} h-3 w-24 rounded bg-line`} />
        <div className={`${CARD} py-4`}>
          <div className="h-4 w-2/3 rounded bg-line" />
        </div>
        <div className={`${SECTION_HEADING} h-3 w-28 rounded bg-line`} />
        <div className={CARD}>
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-3 border-t border-line py-3.5 first:border-t-0"
            >
              <div className="flex-1">
                <div className="h-3.5 w-1/2 rounded bg-line" />
                <div className="mt-1.5 h-3 w-3/4 rounded bg-line" />
              </div>
              <div className="h-[26px] w-11 rounded-full bg-line" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { useId, type ReactNode } from "react";
import { CAPACITY_ERROR, parseCapacity, parsePrice } from "../../utils/appHelpers";
import { PaymentUrlField, PriceField, Switch } from "./appComponents";

const NEW_LIMIT = "10";
const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

function Segment({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-12 rounded-xl text-[15px] font-extrabold ${FOCUS_RING} ${
        on ? "bg-paper text-ink shadow-[0_2px_6px_-3px_rgba(19,38,29,0.45)]" : "text-ink-soft"
      }`}
    >
      {children}
    </button>
  );
}

/** „Wstęp”: free or paid, and for paid the price and the payment link. */
export function EntrySheetBody({
  paid,
  price,
  paymentUrl,
  onFree,
  onPaid,
  onPrice,
  onPaymentUrl,
  note,
}: {
  paid: boolean;
  price: string;
  paymentUrl: string;
  onFree: () => void;
  onPaid: () => void;
  onPrice: (raw: string) => void;
  onPaymentUrl: (raw: string) => void;
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Wstęp" className="grid grid-cols-2 gap-1 rounded-2xl bg-cream p-1">
        <Segment on={!paid} onClick={onFree}>
          Za darmo
        </Segment>
        <Segment on={paid} onClick={onPaid}>
          Płatne
        </Segment>
      </div>
      {paid && (
        <>
          <PriceField label="Cena za osobę (zł)" value={price} onChange={onPrice} />
          <PaymentUrlField
            label="Link do płatności (opcjonalnie)"
            value={paymentUrl}
            onChange={onPaymentUrl}
            priceMissing={parsePrice(price) === null}
          />
          {note && <p className="text-[13px] text-ink-soft">{note}</p>}
        </>
      )}
    </div>
  );
}

/** „Ile osób?”: a − / + stepper around the typed number and „Bez limitu”
 * (a blank value). The value stays the raw text `parseCapacity` reads. */
export function CapacitySheetBody({ value, onChange }: { value: string; onChange: (raw: string) => void }) {
  const errorId = useId();
  const parsed = parseCapacity(value);
  const noLimit = value.trim() === "";
  const step = (delta: number) => {
    const base = typeof parsed === "number" ? parsed : Number(NEW_LIMIT);
    onChange(String(Math.min(10_000, Math.max(1, base + delta))));
  };
  const stepButton = `size-11 rounded-full bg-paper text-xl font-extrabold text-ink disabled:opacity-40 ${FOCUS_RING}`;

  return (
    <div className="flex flex-col gap-4">
      <div className={`flex items-center justify-between gap-3 ${noLimit ? "opacity-45" : ""}`}>
        <span className="text-[15px] font-extrabold text-ink">
          Ile osób może przyjść?
          <span className="block text-[13px] font-semibold text-ink-soft">Bez organizatora</span>
        </span>
        <div className="flex flex-none items-center gap-1 rounded-full bg-cream p-1">
          <button type="button" aria-label="Mniej osób" disabled={noLimit} onClick={() => step(-1)} className={stepButton}>
            −
          </button>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label="Ile osób"
            aria-invalid={parsed === undefined || undefined}
            aria-describedby={parsed === undefined ? errorId : undefined}
            disabled={noLimit}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-14 bg-transparent text-center text-xl font-extrabold text-ink"
          />
          <button type="button" aria-label="Więcej osób" disabled={noLimit} onClick={() => step(1)} className={stepButton}>
            +
          </button>
        </div>
      </div>
      {parsed === undefined && (
        <p id={errorId} role="alert" className="text-[12.5px] font-semibold text-danger">
          {CAPACITY_ERROR}
        </p>
      )}
      <div className="flex min-h-12 items-center justify-between gap-3">
        <span className="text-[15px] font-extrabold text-ink">
          Bez limitu
          <span className="block text-[13px] font-semibold text-ink-soft">Każdy może się zapisać</span>
        </span>
        <Switch checked={noLimit} label="Bez limitu" onChange={() => onChange(noLimit ? NEW_LIMIT : "")} />
      </div>
    </div>
  );
}

import { BringsIcon, SharesIcon } from "../../../../components/shared/Icons";
import { SceneView, type SceneViewProps } from "../../../scenes/SceneView";

/** Two-entry exchange-status legend, rendered once beneath the scene
 * (`component:exchange-legend`). */
function ExchangeLegend() {
  return (
    <div className="flex gap-3.5 justify-center text-[11px] text-ink-soft mt-2.5 mx-5 mb-1" data-testid="exchange-legend">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-flex h-3 w-3 items-center justify-center rounded-full bg-accent text-ink">
          <SharesIcon size={8} strokeWidth={3} />
        </span>
        udostępnia rzecz
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-3 h-3 rounded-full bg-teal inline-flex items-center justify-center text-ink">
          <BringsIcon size={8} strokeWidth={3} />
        </span>
        przynosi na zajęcia
      </span>
    </div>
  );
}

/** The term's resolved scene with its signed-up families, the empty pill
 * while nobody signed up, and the exchange legend. */
export function GroupVisualization(props: SceneViewProps) {
  return (
    <>
      <SceneView {...props} />
      {props.families.length === 0 && (
        <p className="mx-auto mt-2.5 w-max rounded-full bg-paper px-3.5 py-1.5 text-[13px] font-bold text-primary-fg">
          Nikt się jeszcze nie zapisał
        </p>
      )}
      <ExchangeLegend />
    </>
  );
}

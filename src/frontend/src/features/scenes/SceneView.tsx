"use client";

import type { CSSProperties, ReactNode } from "react";
import type { SceneResponse } from "../../api/scenes";
import { FamilySlot } from "../terms/components/visualization/FamilySlot";
import { GhostSeat } from "../terms/components/visualization/GhostSeat";
import { OrganizerAvatar } from "../terms/components/visualization/OrganizerAvatar";
import type { VisualizationFamily } from "../terms/components/visualization/visualizationTypes";
import { FittedImage } from "./SceneAvatar";
import { SCENE_HEIGHT, SCENE_WIDTH, seatFamilies, type ScenePoint } from "./sceneLayout";

/** The stage colour without a background image (mockup `#EEE8DC`). */
const NEUTRAL_STAGE = "#EEE8DC";
/** A ghost seat is drawn smaller than an avatar, as in the mockup. */
const GHOST_SCALE = 0.82;
/** The light pad under a seat on a dimmed own background is wider than the seat. */
const PAD_SCALE = 1.32;

export interface SceneViewProps {
  scene: SceneResponse;
  families: VisualizationFamily[];
  organizerName: string;
  activeFamilyId: string | null;
  onSelectFamily: (familyId: string) => void;
  /** The "+N" rest point: show every signed-up family. */
  onShowAll: () => void;
}

/** A point's wrapper: centred on `[x, y]`, `diameter` a percentage of the
 * stage width; the font size follows it through the `@container` units. */
function Spot({ point, diameter, children, title }: { point: ScenePoint; diameter: number; children: ReactNode; title?: string }) {
  const style: CSSProperties = {
    left: `${(point[0] / SCENE_WIDTH) * 100}%`,
    top: `${(point[1] / SCENE_HEIGHT) * 100}%`,
    width: `${diameter}%`,
    fontSize: `${diameter * 0.4}cqw`,
  };
  return (
    <div className="absolute aspect-square -translate-x-1/2 -translate-y-1/2" style={style} title={title}>
      {children}
    </div>
  );
}

/** The light pad that keeps a seat readable on a dimmed own background. */
function SeatPad({ point, diameter }: { point: ScenePoint; diameter: number }) {
  const style: CSSProperties = {
    left: `${(point[0] / SCENE_WIDTH) * 100}%`,
    top: `${(point[1] / SCENE_HEIGHT) * 100}%`,
    width: `${diameter}%`,
  };
  return (
    <div
      data-seat-pad
      aria-hidden="true"
      className="absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/32"
      style={style}
    />
  );
}

/**
 * A scene filled with the term's families on a 4:5 stage. Layers:
 * background, the dim and seat pads (only with `background_dim` > 0),
 * ghost seats, families, the "+N" rest point, the organizer.
 * Positions are percentages of the 160 × 200 scene, so it fits any width.
 */
export function SceneView({ scene, families, organizerName, activeFamilyId, onSelectFamily, onShowAll }: SceneViewProps) {
  const { layout } = scene;
  const { seated, rest } = seatFamilies(families, layout.seats.length);
  const diameter = ((2 * layout.seat_size) / SCENE_WIDTH) * 100;
  const role = scene.organizer_role ?? "Organizator";
  const dim = scene.background_dim;

  return (
    <div
      className="@container relative aspect-[4/5] w-full overflow-hidden rounded-[18px]"
      style={{ backgroundColor: NEUTRAL_STAGE }}
    >
      {scene.background && <FittedImage src={scene.background.url} fit={scene.background_fit} />}

      {dim > 0 && (
        <>
          <div
            data-scene-dim
            aria-hidden="true"
            className="absolute inset-0"
            style={{ backgroundColor: `rgba(10, 20, 15, ${dim / 100})` }}
          />
          {layout.seats.map((point, i) => (
            <SeatPad key={`pad-${i}`} point={point} diameter={diameter * PAD_SCALE} />
          ))}
        </>
      )}

      {layout.seats.slice(seated.length).map((point, i) => (
        <Spot key={`ghost-${seated.length + i}`} point={point} diameter={diameter * GHOST_SCALE}>
          <GhostSeat dark={scene.dark} />
        </Spot>
      ))}

      {seated.map((family, i) => (
        <Spot key={family.familyId} point={layout.seats[i]} diameter={diameter}>
          <FamilySlot
            family={family}
            active={activeFamilyId === family.familyId}
            onSelectFamily={onSelectFamily}
          />
        </Spot>
      ))}

      {rest > 0 && (
        <Spot point={layout.rest_point} diameter={diameter}>
          <button
            type="button"
            onClick={onShowAll}
            aria-label={`Pokaż ${rest} kolejnych osób`}
            className="flex h-full w-full items-center justify-center rounded-full border-[0.1em] border-paper bg-ink font-bold text-on-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            +{rest}
          </button>
        </Spot>
      )}

      <Spot point={layout.organizer} diameter={diameter} title={role}>
        <div role="img" aria-label={organizerName ? `Organizator: ${organizerName}` : "Organizator"} className="h-full w-full">
          <OrganizerAvatar name={organizerName} />
        </div>
      </Spot>
    </div>
  );
}

/** One avatar in the visualization — a person signed up for the Term. */
export interface VisualizationFamily {
  familyId: string;
  name: string;
  /** Renders the "udostępnia rzecz" (shares) marker on the avatar. */
  sharesItem?: boolean;
  /** Renders the "przynosi na zajęcia" (brings) marker on the avatar. */
  bringsItem?: boolean;
  /** The viewer's own sign-up, seated first on a scene. */
  isViewer?: boolean;
}

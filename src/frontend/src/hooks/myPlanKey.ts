/** Query-key prefix of the caller's own plan (`GET /api/plans/me`). A leaf
 * module (imports nothing), so writers that change the usage or the limits
 * can invalidate it without importing the hook. */
export const MY_PLAN_KEY = "my-plan";

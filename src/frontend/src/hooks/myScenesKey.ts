/** Query-key prefix of the caller's own scenes: `[MY_SCENES_KEY]` is the
 * list, `[MY_SCENES_KEY, id]` one scene. A leaf module (imports nothing), so
 * `invalidateSceneQueries` can read it at module load. */
export const MY_SCENES_KEY = "my-scenes";

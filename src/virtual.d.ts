declare module "virtual:notice-ids" {
  /** The id of every post in shared/notices.ts, newest first. Written by the build (vite.config.ts). */
  const ids: readonly string[];
  export default ids;
}

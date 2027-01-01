import ids from "virtual:notice-ids";

/** The bell on the home screen needs only how many posts are unread. The posts themselves (shared/notices.ts) are
 * about 100 KB and grow with every patch, so the build hands over their ids alone (vite.config.ts) and the posts
 * arrive with the notification screen. What an operator wrote (shared/posts.ts) comes with the reader's own data. */
export const unreadNoticeCount = (read: readonly string[], posts: readonly { id: string }[] = []): number =>
  [...ids, ...posts.map(post => post.id)].filter(id => !read.includes(id)).length;

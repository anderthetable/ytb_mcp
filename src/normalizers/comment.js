import { parseStatisticCount } from "./common.js";

function normalizeSingleComment(comment) {
  const snippet = comment?.snippet ?? {};
  return {
    id: comment?.id ?? null,
    author: snippet.authorDisplayName ?? null,
    authorChannelId: snippet.authorChannelId?.value ?? null,
    text: snippet.textDisplay ?? snippet.textOriginal ?? null,
    publishedAt: snippet.publishedAt ?? null,
    updatedAt: snippet.updatedAt ?? null,
    likes: parseStatisticCount(snippet.likeCount)
  };
}

/**
 * Normalizes a YouTube commentThread resource, distinguishing partial inline
 * replies from complete reply threads.
 *
 * @param {Record<string, any>} thread
 * @param {boolean} [includeReplies=false]
 */
export function normalizeCommentThread(thread, includeReplies = false) {
  const snippet = thread?.snippet ?? {};
  const topLevel = normalizeSingleComment(snippet.topLevelComment);
  const replyCount = parseStatisticCount(snippet.totalReplyCount);

  const base = {
    threadId: thread?.id ?? null,
    ...topLevel,
    replyCount,
    isPublic: typeof snippet.isPublic === "boolean" ? snippet.isPublic : null
  };

  if (!includeReplies) {
    return base;
  }

  const inlineReplies = Array.isArray(thread?.replies?.comments)
    ? thread.replies.comments.map(normalizeSingleComment)
    : [];

  const repliesTruncated =
    replyCount !== null ? inlineReplies.length < replyCount : inlineReplies.length > 0;

  return {
    ...base,
    replies: inlineReplies,
    repliesIncludedCount: inlineReplies.length,
    repliesTruncated
  };
}

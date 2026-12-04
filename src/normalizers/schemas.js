import { z } from "zod";

export const DETAIL_LEVELS = ["minimal", "standard", "full"];

export const READ_ONLY_TOOL_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true
});

export const durationSchema = z.object({
  iso: z.string().nullable(),
  seconds: z.number().nullable(),
  formatted: z.string().nullable()
});

export const videoStatisticsSchema = z.object({
  views: z.number().nullable(),
  likes: z.number().nullable(),
  comments: z.number().nullable()
});

export const videoOutputSchema = z.object({
  id: z.string().nullable(),
  title: z.string().nullable(),
  url: z.string().nullable(),
  channel: z.string().nullable(),
  channelId: z.string().nullable(),
  publishedAt: z.string().nullable(),
  description: z.string().nullable().optional(),
  thumbnail: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  duration: durationSchema.optional(),
  statistics: videoStatisticsSchema
});

export const channelOutputSchema = z.object({
  id: z.string().nullable(),
  title: z.string().nullable(),
  description: z.string().nullable().optional(),
  customUrl: z.string().nullable(),
  publishedAt: z.string().nullable(),
  thumbnails: z
    .object({
      default: z.string().nullable(),
      medium: z.string().nullable(),
      high: z.string().nullable()
    })
    .optional(),
  statistics: z.object({
    subscribers: z.number().nullable(),
    hiddenSubscriberCount: z.boolean().nullable(),
    views: z.number().nullable(),
    videos: z.number().nullable()
  }),
  uploadsPlaylistId: z.string().nullable()
});

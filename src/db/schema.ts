import { pgTable, serial, text, integer, timestamp, boolean, jsonb, index } from "drizzle-orm/pg-core";

export const apiRequestLogs = pgTable(
  "api_request_logs",
  {
    id: serial("id").primaryKey(),
    api: text("api").notNull().default("music"),
    endpoint: text("endpoint").notNull(),
    method: text("method").notNull().default("GET"),
    path: text("path").notNull(),
    query: jsonb("query").$type<Record<string, string>>(),
    status: integer("status").notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
    rateLimited: boolean("rate_limited").notNull().default(false),
    error: text("error").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("api_request_logs_created_idx").on(table.createdAt),
    index("api_request_logs_endpoint_idx").on(table.endpoint),
  ]
);

export const trackComments = pgTable(
  "track_comments",
  {
    id: text("id").primaryKey(),
    trackId: text("track_id").notNull(),
    author: text("author").notNull().default("You"),
    text: text("text").notNull(),
    likes: integer("likes").notNull().default(0),
    parentId: text("parent_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("track_comments_track_idx").on(table.trackId)]
);

export type ApiRequestLog = typeof apiRequestLogs.$inferSelect;
export type TrackComment = typeof trackComments.$inferSelect;

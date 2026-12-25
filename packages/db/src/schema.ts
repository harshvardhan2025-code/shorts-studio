import { sql } from 'drizzle-orm'
import {
  bigint, boolean, check, customType, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, timestamp, unique, uuid, vector,
} from 'drizzle-orm/pg-core'
import type { ShortSettingsInput } from '@shorts/core'

export const platformEnum = pgEnum('platform', ['youtube', 'instagram'])
/** `disconnected`: the user removed the link. Tokens are wiped, but the profile they filled in is kept for reconnecting. */
export const accountStatusEnum = pgEnum('account_status', ['connected', 'reconnect_needed', 'disconnected'])

/** Login and billing only. Everything creative hangs off a connected account. */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  plan: text('plan').notNull().default('free'),
  creditsBalance: integer('credits_balance').notNull().default(0),
  name: text('name').notNull().default(''),
  /** Google account id. Null only for the pre-sign-in local user. */
  googleSub: text('google_sub').unique(),
  /** scrypt hash ("salt:key", hex) for email + password sign-in. Null for Google-only users. */
  passwordHash: text('password_hash'),
  /** Which optional notifications the user wants. Needs-attention and access problems are always sent. */
  notifyPrefs: jsonb('notify_prefs').$type<{ ready?: boolean; posted?: boolean }>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** One row per YouTube channel or Instagram account. A user can have any number. */
export const connectedAccounts = pgTable('connected_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  platform: platformEnum('platform').notNull(),
  externalId: text('external_id').notNull(),
  handle: text('handle'),
  title: text('title').notNull(),
  accessTokenEnc: text('access_token_enc'),
  refreshTokenEnc: text('refresh_token_enc'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  scopes: text('scopes').array().notNull().default(sql`'{}'::text[]`),
  status: accountStatusEnum('status').notNull().default('connected'),
  /** Platform stats snapshot (subscribers, videos, views, avatar, description). */
  info: jsonb('info').$type<Record<string, unknown>>().notNull().default({}),
  linkedAt: timestamp('linked_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique('uq_account_per_user').on(t.userId, t.platform, t.externalId), index('ix_accounts_user').on(t.userId)])

export interface Schedule { cadencePerWeek?: number; slots?: { day: number; hour: number; minute?: number }[]; tz?: string }

/** Exactly one profile per connected account (unique FK). Holds everything the user fills in. */
export const channelProfiles = pgTable('channel_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  connectedAccountId: uuid('connected_account_id').notNull().unique().references(() => connectedAccounts.id, { onDelete: 'cascade' }),
  name: text('name').notNull().default(''),
  niche: text('niche').notNull().default(''),
  audience: text('audience').notNull().default(''),
  tone: text('tone').notNull().default(''),
  language: text('language').notNull().default('en'),
  keywords: text('keywords').array().notNull().default(sql`'{}'::text[]`),
  bannedTopics: text('banned_topics').array().notNull().default(sql`'{}'::text[]`),
  shortsPerRun: integer('shorts_per_run').notNull().default(1),
  /** Which fields came from the platform rather than the user, so the UI can say so. */
  autofilledFields: text('autofilled_fields').array().notNull().default(sql`'{}'::text[]`),
  /** Niche embedding for similar-topic search. Filled once an embedding provider exists. */
  embedding: vector('embedding', { dimensions: 1536 }),
  schedule: jsonb('schedule').$type<Schedule>().notNull().default({}),
  /** The run settings this channel starts from (any subset of ShortSettings). A run's own choices win over these. */
  defaultSettings: jsonb('default_settings').$type<ShortSettingsInput>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** What a user chose in their last run, so the next run's settings start from it. One row per user, removed with the user. */
export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  lastSettings: jsonb('last_settings').$type<ShortSettingsInput>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** A binary column: `bytea` in, `Uint8Array` out. */
const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: (v) => Buffer.from(v),
  fromDriver: (v) => new Uint8Array(v),
})

/**
 * A user's own voice, used to narrate their shorts. One row per user and language (a voice recorded in one language
 * cannot narrate the other: tested 23 Dec 2026, the result is gibberish), removed with the user. The clip is stored here
 * (mono 24 kHz mp3, about 100 KB to 500 KB), not on disk, so it moves with the database. `consentAt` is when the user
 * confirmed the voice is theirs or they may use it. `enabled` and `useWhere` (the user's own words for where to use the voice) are one setting for the user, kept equal on all their rows.
 */
export const voiceSamples = pgTable('voice_samples', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  audio: bytea('audio').notNull(),
  mime: text('mime').notNull(),
  seconds: real('seconds').notNull(),
  lang: text('lang').$type<'en' | 'hi'>().notNull(),
  /** Read aloud in the app, or a file the user uploaded. */
  source: text('source').$type<'recorded' | 'uploaded'>().notNull(),
  enabled: boolean('enabled').notNull().default(true),
  useWhere: text('use_where').notNull().default(''),
  consentAt: timestamp('consent_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.lang] })])

/** Topics already made for a profile, used to avoid repeating them. */
export const pastTopics = pgTable('past_topics', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id').notNull().references(() => channelProfiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  fingerprint: text('fingerprint').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('ix_past_topics_profile_fp').on(t.profileId, t.fingerprint), unique('uq_topic_once').on(t.profileId, t.fingerprint)])

/** Every short a pipeline run produced, kept until used. Posts reference these. */
export const generatedShorts = pgTable('generated_shorts', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** The channel the short belongs to. Null for a test short, made before any channel was linked: `userId` owns it then. */
  connectedAccountId: uuid('connected_account_id').references(() => connectedAccounts.id, { onDelete: 'cascade' }),
  /** Set only while the short has no channel (a test run). Cleared when the first channel is linked. */
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  /** The in-memory run this came from, e.g. "run-mxool6aj". Groups shorts by run. */
  runId: text('run_id').notNull(),
  /** True when made by sample (fake) providers. */
  sample: boolean('sample').notNull().default(false),
  topicTitle: text('topic_title').notNull(),
  state: text('state').notNull(),
  title: text('title').notNull(),
  hook: text('hook').notNull().default(''),
  description: text('description').notNull().default(''),
  hashtags: text('hashtags').array().notNull().default(sql`'{}'::text[]`),
  aiGenerated: boolean('ai_generated').notNull().default(true),
  durationS: real('duration_s'),
  costUsd: real('cost_usd').notNull().default(0),
  checks: jsonb('checks').$type<{ check: string; level: string; detail: string }[]>().notNull().default([]),
  error: text('error'),
  /** File name inside the video folder. Null when no video was produced. */
  videoFile: text('video_file'),
  /** The script and topic it was made from: shown to the user and needed to remake it. */
  script: jsonb('script').$type<Record<string, unknown>>(),
  topic: jsonb('topic').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('ix_shorts_account').on(t.connectedAccountId, t.createdAt), index('ix_shorts_run').on(t.runId), index('ix_shorts_user').on(t.userId), check('ck_shorts_owner', sql`${t.connectedAccountId} is not null or ${t.userId} is not null`)])

export const postStatusEnum = pgEnum('post_status', ['queued', 'uploading', 'scheduled', 'published', 'failed', 'deleted_on_platform'])

/**
 * A short the user chose to post. It carries its own copy of the title/description and the video file name.
 * "queued" waits in our database and can be moved or cancelled; it is uploaded shortly before its time. "scheduled"
 * means the video is already on YouTube as private with a publish time.
 */
export const scheduledPosts = pgTable('scheduled_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  connectedAccountId: uuid('connected_account_id').notNull().references(() => connectedAccounts.id, { onDelete: 'cascade' }),
  /** The generated short this post was made from. */
  generatedShortId: uuid('generated_short_id').references(() => generatedShorts.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  hashtags: text('hashtags').array().notNull().default(sql`'{}'::text[]`),
  aiGenerated: boolean('ai_generated').notNull().default(true),
  /** File name inside the video folder. */
  videoFile: text('video_file').notNull(),
  publishAt: timestamp('publish_at', { withTimezone: true }).notNull(),
  status: postStatusEnum('status').notNull().default('uploading'),
  platformVideoId: text('platform_video_id'),
  error: text('error'),
  /** Set when YouTube's daily limit pushed the post to a later day. */
  delayed: boolean('delayed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('ix_posts_account').on(t.connectedAccountId, t.publishAt)])

/**
 * One row per paid model call (voice, picture, timings, Gemini). The id is the pipeline's usage id, so saving the same
 * call again (runs are saved at every step) never charges twice. Keeps the price it was charged at.
 * Money is in micro-dollars: 1 credit = $1 = 1,000,000.
 */
export const usageEvents = pgTable('usage_events', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  connectedAccountId: uuid('connected_account_id').references(() => connectedAccounts.id, { onDelete: 'set null' }),
  runId: text('run_id'),
  /** The pipeline's short key (e.g. "short-t1") and topic, so per-short cost survives deleting the short. */
  shortKey: text('short_key'),
  shortTitle: text('short_title'),
  step: text('step').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  units: real('units').notNull(),
  unit: text('unit').notNull(),
  unitPriceUsd: real('unit_price_usd').notNull(),
  costMicros: bigint('cost_micros', { mode: 'number' }).notNull(),
  multiplier: real('multiplier').notNull().default(1),
  creditsMicros: bigint('credits_micros', { mode: 'number' }).notNull(),
  /** False when the short it was for did not become a finished video. Still charged: the provider charged us. */
  ok: boolean('ok').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('ix_usage_user_time').on(t.userId, t.createdAt), index('ix_usage_run').on(t.runId)])

/** Every change to a user's credits. Balance = sum of `delta_micros`. Usage rows point at their event (once each). */
export const creditLedger = pgTable('credit_ledger', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  deltaMicros: bigint('delta_micros', { mode: 'number' }).notNull(),
  /** 'top_up' (test credits for now) or 'usage'. */
  reason: text('reason').notNull(),
  usageEventId: uuid('usage_event_id').unique().references(() => usageEvents.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('ix_ledger_user').on(t.userId, t.createdAt)])

/** One row per finished pipeline run (done or failed), so run history survives restarts. Live progress stays in memory. */
export const pipelineRuns = pgTable('pipeline_runs', {
  id: text('id').primaryKey(),
  /** Null for a test run (no channel yet): `userId` owns it then. */
  connectedAccountId: uuid('connected_account_id').references(() => connectedAccounts.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  sample: boolean('sample').notNull().default(false),
  status: text('status').notNull(),
  error: text('error'),
  /** The profile the run used, as it was at the time. */
  profile: jsonb('profile').$type<Record<string, unknown>>().notNull(),
  /** Everything the run produced (topics, picks, scripts, checks): what the step panels show. */
  result: jsonb('result').$type<Record<string, unknown>>().notNull(),
  topicCount: integer('topic_count').notNull().default(0),
  readyCount: integer('ready_count').notNull().default(0),
  shortCount: integer('short_count').notNull().default(0),
  costUsd: real('cost_usd').notNull().default(0),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }).notNull(),
}, (t) => [index('ix_runs_account').on(t.connectedAccountId, t.startedAt), index('ix_runs_user').on(t.userId), check('ck_runs_owner', sql`${t.connectedAccountId} is not null or ${t.userId} is not null`)])

/** Signed-in browsers. Only a hash of the cookie value is stored. */
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** The one free credit. Kept after the user or channel is deleted, so the same channel can't claim it twice. */
export const freeCreditGrants = pgTable('free_credit_grants', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').unique().references(() => users.id, { onDelete: 'set null' }),
  platform: platformEnum('platform').notNull(),
  externalId: text('external_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique('uq_free_credit_channel').on(t.platform, t.externalId)])

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** 'ready', 'attention', 'posted', 'run_blocked', 'access'. */
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  detail: text('detail').notNull().default(''),
  actionLabel: text('action_label').notNull(),
  href: text('href').notNull(),
  /** One message per event: the same key is never stored twice for a user. */
  dedupeKey: text('dedupe_key').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique('uq_notification').on(t.userId, t.dedupeKey), index('ix_notifications_user').on(t.userId, t.createdAt)])

/** Views of a posted short, one row per day it was read. */
export const postMetrics = pgTable('post_metrics', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').notNull().references(() => scheduledPosts.id, { onDelete: 'cascade' }),
  day: text('day').notNull(),
  views: integer('views').notNull(),
  likes: integer('likes').notNull().default(0),
  capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique('uq_metric_day').on(t.postId, t.day)])

import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Authenticated application users linked to Firebase Auth UID
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('user'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Unlimited encrypted LiveCoinWatch API profiles
export const lcwApiProfiles = pgTable('lcw_api_profiles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  encryptedApiKey: text('encrypted_api_key').notNull(),
  keyHash: text('key_hash').notNull(),
  maskedKey: text('masked_key').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  priority: integer('priority').notNull().default(100),
  status: text('status').notNull().default('READY'),
  dailyCreditLimit: integer('daily_credit_limit'),
  remainingCredits: integer('remaining_credits'),
  usedCredits: integer('used_credits').notNull().default(0),
  requestsToday: integer('requests_today').notNull().default(0),
  usageDate: text('usage_date').notNull().default(''),
  totalResponseTimeMs: integer('total_response_time_ms').notNull().default(0),
  responseCount: integer('response_count').notNull().default(0),
  lastSuccessAt: timestamp('last_success_at'),
  lastError: text('last_error'),
  lastErrorAt: timestamp('last_error_at'),
  rateLimitedUntil: timestamp('rate_limited_until'),
  lastCheckedAt: timestamp('last_checked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Persistent singleton API Control Center configuration
export const lcwControlConfig = pgTable('lcw_control_config', {
  id: integer('id').primaryKey().default(1),
  selectionMode: text('selection_mode').notNull().default('automatic'),
  activeProfileId: integer('active_profile_id').references(
    () => lcwApiProfiles.id,
    { onDelete: 'set null' },
  ),
  syncRunning: boolean('sync_running').notNull().default(true),
  refreshIntervalSeconds: integer('refresh_interval_seconds')
    .notNull()
    .default(30),
  maxRequestsPerMinute: integer('max_requests_per_minute')
    .notNull()
    .default(40),
  maxRequestsPerHour: integer('max_requests_per_hour').notNull().default(1200),
  maxRequestsPerDay: integer('max_requests_per_day').notNull().default(9000),
  dailyCreditReserve: integer('daily_credit_reserve').notNull().default(500),
  maxSimultaneousRequests: integer('max_simultaneous_requests')
    .notNull()
    .default(4),
  requestTimeoutMs: integer('request_timeout_ms').notNull().default(10000),
  retryCount: integer('retry_count').notNull().default(2),
  retryDelayMs: integer('retry_delay_ms').notNull().default(1000),
  adminPreferences: text('admin_preferences').notNull().default('{}'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Detailed API Control Center activity and failover audit log
export const lcwActivityLogs = pgTable('lcw_activity_logs', {
  id: serial('id').primaryKey(),
  eventType: text('event_type').notNull(),
  severity: text('severity').notNull().default('info'),
  profileId: integer('profile_id').references(() => lcwApiProfiles.id, {
    onDelete: 'set null',
  }),
  profileName: text('profile_name'),
  actor: text('actor'),
  message: text('message').notNull(),
  metadata: text('metadata'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Hourly persisted analytics buckets for real usage and latency reporting
export const lcwUsageStats = pgTable('lcw_usage_stats', {
  id: serial('id').primaryKey(),
  bucketHour: text('bucket_hour').notNull(),
  profileId: integer('profile_id').references(() => lcwApiProfiles.id, {
    onDelete: 'set null',
  }),
  requestsCount: integer('requests_count').notNull().default(0),
  creditsConsumed: integer('credits_consumed').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  totalLatencyMs: integer('total_latency_ms').notNull().default(0),
  failoverCount: integer('failover_count').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const lcwApiProfilesRelations = relations(
  lcwApiProfiles,
  ({ many }) => ({
    activityLogs: many(lcwActivityLogs),
    usageStats: many(lcwUsageStats),
  }),
);

export const lcwControlConfigRelations = relations(
  lcwControlConfig,
  ({ one }) => ({
    activeProfile: one(lcwApiProfiles, {
      fields: [lcwControlConfig.activeProfileId],
      references: [lcwApiProfiles.id],
    }),
  }),
);

export const lcwActivityLogsRelations = relations(
  lcwActivityLogs,
  ({ one }) => ({
    profile: one(lcwApiProfiles, {
      fields: [lcwActivityLogs.profileId],
      references: [lcwApiProfiles.id],
    }),
  }),
);

export const lcwUsageStatsRelations = relations(lcwUsageStats, ({ one }) => ({
  profile: one(lcwApiProfiles, {
    fields: [lcwUsageStats.profileId],
    references: [lcwApiProfiles.id],
  }),
}));

import { index,integer,sqliteTable,text } from 'drizzle-orm/sqlite-core';
export const sourceCache=sqliteTable('source_cache',{
  key:text('key').primaryKey(),payload:text('payload').notNull().default('[]'),
  expiresAt:integer('expires_at').notNull().default(0),fetchAfter:integer('fetch_after').notNull().default(0),
  checkedAt:integer('checked_at').notNull().default(0),lastError:text('last_error'),
});
export const profiles = sqliteTable('profiles', {
  userId: text('user_id').primaryKey(), preferences: text('preferences').notNull(),
  email: text('email').notNull(), updatedAt: text('updated_at').notNull(),
  scanAfter: integer('scan_after').notNull().default(0), cursor: integer('cursor').notNull().default(0),
});
export const scans = sqliteTable('scans', {
  userId: text('user_id').primaryKey(), payload: text('payload').notNull(), checkedAt: text('checked_at').notNull(),
});
export const bookmarks = sqliteTable('bookmarks', {
  id: text('id').primaryKey(), userId: text('user_id').notNull(), deal: text('deal').notNull(), createdAt: text('created_at').notNull(),
},table=>[index('bookmarks_user_created').on(table.userId,table.createdAt)]);
export const notifications = sqliteTable('notifications', {
  id: text('id').primaryKey(), userId: text('user_id').notNull(), payload: text('payload').notNull(),
  status: text('status').notNull(), createdAt: text('created_at').notNull(),
});

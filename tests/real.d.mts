/** What the tests in TypeScript use of real.mjs. */
import type { Db } from '../supabase/functions/api/server';

export function database(): Promise<{
  pg: { exec(text: string): Promise<unknown>; close(): Promise<void>; transaction<T>(run: (tx: any) => Promise<T>): Promise<T> };
  sql(text: string, values?: unknown[]): Promise<Record<string, unknown>[]>;
  db: Db;
}>;

interface Said { status: number; [key: string]: any }
export function start(options?: { site?: string; fileUrl?: (file: string, how: 'PUT' | 'GET') => string; log?: (line: string) => void }): Promise<Awaited<ReturnType<typeof database>> & {
  files: Map<string, Uint8Array>;
  ask(method: string, path: string, options?: { as?: string; body?: object }): Promise<Said>;
  person(name: string): string;
  addon(user: string): Promise<string>;
  pay(team: string, daysAgo?: number): Promise<unknown>;
  publish(addon: string, packed: Uint8Array, about?: { id?: string; name?: string; slug?: string; project?: string; password?: string; screens?: number }): Promise<Said>;
}>;

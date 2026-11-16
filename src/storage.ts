/**
 * Local storage (Android/iOS): visits in SQLite (expo-sqlite), PIN in the OS keystore (expo-secure-store).
 * Nothing leaves the device. secure_delete overwrites deleted rows, so "apagar após exportação" is a real erase.
 * The web build (demo plan B) uses storage.web.ts instead (Metro picks it by extension).
 */
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import type { Visita } from './flow';

const PIN_KEY = 'triagempd_pin';
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function db(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const d = await SQLite.openDatabaseAsync('visitas.db');
      await d.execAsync(`PRAGMA secure_delete = ON;
        CREATE TABLE IF NOT EXISTS visitas (id TEXT PRIMARY KEY NOT NULL, criado_em INTEGER NOT NULL, dados TEXT NOT NULL);`);
      return d;
    })();
  }
  return dbPromise;
}

export async function lerPin(): Promise<string | null> {
  return SecureStore.getItemAsync(PIN_KEY);
}

export async function gravarPin(pin: string): Promise<void> {
  await SecureStore.setItemAsync(PIN_KEY, pin);
}

export async function listarVisitas(): Promise<Visita[]> {
  const rows = await (await db()).getAllAsync<{ dados: string }>('SELECT dados FROM visitas ORDER BY criado_em DESC');
  return rows.map((r) => JSON.parse(r.dados) as Visita);
}

export async function salvarVisita(v: Visita): Promise<void> {
  await (await db()).runAsync('INSERT OR REPLACE INTO visitas (id, criado_em, dados) VALUES (?, ?, ?)',
    v.id, v.criadoEm, JSON.stringify(v));
}

export async function apagarVisita(id: string): Promise<void> {
  await (await db()).runAsync('DELETE FROM visitas WHERE id = ?', id);
}

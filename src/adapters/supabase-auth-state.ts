// Supabase Auth State Adapter para Baileys
// Persiste credenciais e chaves no Supabase Storage ao invés do disco local

import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@supabase/supabase-js';
import type {
  AuthenticationCreds,
  AuthenticationState,
  SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import { initAuthCreds, BufferJSON } from '@whiskeysockets/baileys';
import { config } from '../config';
import type { StoredSessionData } from '../types';

export class SupabaseAuthStateAdapter {
  private supabase: SupabaseClient;
  private bucket: string;
  private sessionId: string;

  constructor(sessionId: string) {
    this.sessionId = sessionId;
    this.supabase = createClient(
      config.supabase.url,
      config.supabase.serviceRoleKey
    ) as SupabaseClient;
    this.bucket = config.supabase.bucket;
  }

  private getFileName(): string {
    return `sessions/${this.sessionId}.json`;
  }

  async load(): Promise<{ creds: AuthenticationCreds; keys: Record<string, unknown> }> {
    const { data, error } = await this.supabase.storage
      .from(this.bucket)
      .download(this.getFileName());

    if (error) {
      // Sessão não existe - retorna credenciais iniciais
      if (error.message.includes('not found') || error.message.includes('404')) {
        return { creds: initAuthCreds(), keys: {} };
      }
      throw new Error(`Falha ao carregar sessão: ${error.message}`);
    }

    const text = await data.text();
    const stored = JSON.parse(text, BufferJSON.reviver) as StoredSessionData;

    return {
      creds: stored.creds as AuthenticationCreds,
      keys: stored.keys,
    };
  }

  async save(creds: AuthenticationCreds, keys: Record<string, unknown>): Promise<void> {
    const stored: StoredSessionData = {
      creds,
      keys,
      sessionId: this.sessionId,
      updatedAt: new Date().toISOString(),
    };

    const content = JSON.stringify(stored, BufferJSON.replacer);
    const blob = new Blob([content], { type: 'application/json' });

    const { error } = await this.supabase.storage
      .from(this.bucket)
      .upload(this.getFileName(), blob, { upsert: true });

    if (error) {
      throw new Error(`Falha ao salvar sessão: ${error.message}`);
    }
  }

  async delete(): Promise<void> {
    const { error } = await this.supabase.storage.from(this.bucket).remove([this.getFileName()]);

    if (error && !error.message.includes('not found')) {
      throw new Error(`Falha ao deletar sessão: ${error.message}`);
    }
  }

  async exists(): Promise<boolean> {
    const { data } = await this.supabase.storage.from(this.bucket).list('sessions', {
      search: `${this.sessionId}.json`,
    });

    return (data?.length ?? 0) > 0;
  }
}

// Factory function compatível com a API do Baileys (useMultiFileAuthState style)
export async function useSupabaseAuthState(
  sessionId: string
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const adapter = new SupabaseAuthStateAdapter(sessionId);
  const { creds, keys } = await adapter.load();

  return {
    state: {
      creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(
          type: T,
          ids: string[]
        ): Promise<{ [id: string]: SignalDataTypeMap[T] }> => {
          const result: { [id: string]: SignalDataTypeMap[T] } = {};
          for (const id of ids) {
            const key = `${type}.${id}`;
            if (keys[key]) result[id] = keys[key] as SignalDataTypeMap[T];
          }
          return result;
        },
        set: async (data: Record<string, unknown>) => {
          Object.assign(keys, data);
          await adapter.save(creds, keys);
        },
      },
    },
    saveCreds: () => adapter.save(creds, keys),
  };
}

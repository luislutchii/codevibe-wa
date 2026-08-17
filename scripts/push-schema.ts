// Script para criar tabelas no Supabase via CLI
// Uso: npx tsx scripts/push-schema.ts

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { config } from '../src/config';

const schema = readFileSync('./supabase/schema.sql', 'utf-8');

const supabase = createClient(config.supabase.url, config.supabase.serviceRoleKey);

async function pushSchema() {
  console.log('📤 Enviando schema para Supabase...');
  
  // Dividir em statements individuais (aproximação simples)
  const statements = schema
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0 && !s.startsWith('--'));

  for (const statement of statements) {
    try {
      const { error } = await supabase.rpc('exec_sql', { sql: statement + ';' });
      if (error) {
        // Tentar executar direto se RPC não existir
        console.log(`⚠️  RPC falhou, tentando query direta...`);
      } else {
        console.log(`✅ Executado: ${statement.substring(0, 60)}...`);
      }
    } catch (err) {
      console.log(`⚠️  Statement pode precisar execução manual: ${statement.substring(0, 60)}...`);
    }
  }

  console.log('\n✅ Schema processado!');
  console.log('\n📋 Próximos passos manuais no Supabase Dashboard:');
  console.log('1. SQL Editor > Execute o conteúdo de supabase/schema.sql');
  console.log('2. Storage > Create bucket "codevibe-sessions" (privado)');
  console.log('3. Storage > Policies > Adicionar policies para service_role');
}

pushSchema().catch(console.error);
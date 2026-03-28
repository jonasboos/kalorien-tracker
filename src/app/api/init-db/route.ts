import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

// Service Role Key - nur für Admin-Operationen
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const secret = searchParams.get('secret')
  
  // Einfacher Schutz - sollte in Production stärker sein
  if (secret !== 'kalorien-tracker-2026') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)
  
  // Tabellen erstellen mit raw SQL
  const createTablesSQL = `
    -- Calorie Entries Tabelle
    CREATE TABLE IF NOT EXISTS calorie_entries (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
      date DATE NOT NULL DEFAULT CURRENT_DATE,
      food_name TEXT NOT NULL,
      calories INTEGER NOT NULL,
      protein INTEGER DEFAULT 0,
      carbs INTEGER DEFAULT 0,
      fat INTEGER DEFAULT 0,
      meal_type TEXT DEFAULT 'snack',
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    
    -- Index für schnelle Abfragen
    CREATE INDEX IF NOT EXISTS idx_calorie_entries_user_date ON calorie_entries(user_id, date);
    
    -- User Settings Tabelle
    CREATE TABLE IF NOT EXISTS user_settings (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
      daily_calorie_goal INTEGER DEFAULT 2000,
      daily_protein_goal INTEGER DEFAULT 150,
      daily_carbs_goal INTEGER DEFAULT 250,
      daily_fat_goal INTEGER DEFAULT 65,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    
    -- RLS aktivieren
    ALTER TABLE calorie_entries ENABLE ROW LEVEL SECURITY;
    ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
    
    -- RLS Policies (nur wenn sie noch nicht existieren)
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'calorie_entries' AND policyname = 'Users can manage own entries') THEN
        CREATE POLICY "Users can manage own entries" ON calorie_entries FOR ALL USING (auth.uid() = user_id);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_settings' AND policyname = 'Users can manage own settings') THEN
        CREATE POLICY "Users can manage own settings" ON user_settings FOR ALL USING (auth.uid() = user_id);
      END IF;
    END $$;
  `
  
  try {
    // RPC call für SQL
    const { error } = await supabase.rpc('exec_sql', { sql: createTablesSQL })
    
    if (error) {
      // Fallback: Versuche Tabellen direkt über REST zu erstellen
      console.log('RPC failed, trying REST fallback:', error.message)
      
      // Prüfe ob Tabellen bereits existieren
      const { error: checkError } = await supabase
        .from('calorie_entries')
        .select('id')
        .limit(1)
      
      if (checkError && checkError.message.includes('Could not find')) {
        return NextResponse.json({ 
          error: 'Tabellen müssen manuell im Supabase Dashboard erstellt werden',
          sql: createTablesSQL,
          instructions: 'Gehe zu: https://supabase.com/dashboard/project/ttbelzepeaxuxswxkgpm/sql/new'
        }, { status: 500 })
      }
      
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    
    return NextResponse.json({ success: true, message: 'Tabellen erstellt!' })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
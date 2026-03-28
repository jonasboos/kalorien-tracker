'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Plus, Trash2, TrendingUp, Apple, Flame, Coffee, Utensils, Cookie, Database, ExternalLink } from 'lucide-react'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
const supabase = createClient(supabaseUrl, supabaseAnonKey)

// SQL zum Erstellen der Tabellen (für User zum Kopieren)
const SETUP_SQL = `-- Kalorien Tracker Tabellen

-- Tabelle für Einträge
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

CREATE INDEX IF NOT EXISTS idx_calorie_entries_user_date ON calorie_entries(user_id, date);

-- Tabelle für Einstellungen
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

-- Sicherheit (RLS)
ALTER TABLE calorie_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own entries" ON calorie_entries
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Users can manage own settings" ON user_settings
  FOR ALL USING (auth.uid() = user_id);`

export type CalorieEntry = {
  id: string
  user_id: string
  date: string
  food_name: string
  calories: number
  protein: number
  carbs: number
  fat: number
  meal_type: string
  notes: string | null
  created_at: string
  updated_at: string
}

export type UserSettings = {
  id: string
  user_id: string
  daily_calorie_goal: number
  daily_protein_goal: number
  daily_carbs_goal: number
  daily_fat_goal: number
  created_at: string
  updated_at: string
}

const mealTypes = [
  { id: 'breakfast', name: 'Frühstück', icon: Coffee },
  { id: 'lunch', name: 'Mittagessen', icon: Utensils },
  { id: 'dinner', name: 'Abendessen', icon: Flame },
  { id: 'snack', name: 'Snack', icon: Cookie },
]

export default function Home() {
  const [entries, setEntries] = useState<CalorieEntry[]>([])
  const [settings, setSettings] = useState<UserSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [dbError, setDbError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [formData, setFormData] = useState({
    food_name: '',
    calories: '',
    protein: '0',
    carbs: '0',
    fat: '0',
    meal_type: 'snack',
    notes: ''
  })
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0])

  // Auth state
  const [user, setUser] = useState<any>(null)
  const [authLoading, setAuthLoading] = useState(true)

  useEffect(() => {
    // Check current user
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user)
      setAuthLoading(false)
    })

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (user) {
      fetchData()
    } else {
      setLoading(false)
    }
  }, [user, selectedDate])

  async function fetchData() {
    setLoading(true)
    setDbError(null)
    
    // Fetch entries for selected date
    const { data: entriesData, error: entriesError } = await supabase
      .from('calorie_entries')
      .select('*')
      .eq('date', selectedDate)
      .order('created_at', { ascending: false })
    
    if (entriesError) {
      if (entriesError.message.includes('Could not find') || entriesError.message.includes('relation')) {
        setDbError('Tabellen noch nicht erstellt. Bitte führe das SQL im Supabase Dashboard aus.')
      }
      setLoading(false)
      return
    }
    
    if (entriesData) setEntries(entriesData)

    // Fetch user settings
    const { data: settingsData } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', user.id)
      .single()
    
    if (settingsData) setSettings(settingsData)
    setLoading(false)
  }

  async function addEntry(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return

    const { error } = await supabase
      .from('calorie_entries')
      .insert({
        user_id: user.id,
        date: selectedDate,
        food_name: formData.food_name,
        calories: parseInt(formData.calories),
        protein: parseInt(formData.protein) || 0,
        carbs: parseInt(formData.carbs) || 0,
        fat: parseInt(formData.fat) || 0,
        meal_type: formData.meal_type,
        notes: formData.notes || null
      })

    if (!error) {
      setFormData({ food_name: '', calories: '', protein: '0', carbs: '0', fat: '0', meal_type: 'snack', notes: '' })
      setShowForm(false)
      fetchData()
    } else {
      setDbError(error.message)
    }
  }

  async function deleteEntry(id: string) {
    await supabase.from('calorie_entries').delete().eq('id', id)
    fetchData()
  }

  // Calculate totals
  const totals = entries.reduce((acc, entry) => ({
    calories: acc.calories + entry.calories,
    protein: acc.protein + entry.protein,
    carbs: acc.carbs + entry.carbs,
    fat: acc.fat + entry.fat
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 })

  // Progress percentages
  const calorieProgress = settings ? Math.min((totals.calories / settings.daily_calorie_goal) * 100, 100) : 0
  const proteinProgress = settings ? Math.min((totals.protein / settings.daily_protein_goal) * 100, 100) : 0
  const carbsProgress = settings ? Math.min((totals.carbs / settings.daily_carbs_goal) * 100, 100) : 0
  const fatProgress = settings ? Math.min((totals.fat / settings.daily_fat_goal) * 100, 100) : 0

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Laden...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return <AuthScreen onLogin={() => setAuthLoading(true)} />
  }

  // Database Setup Error Screen
  if (dbError) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-orange-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 shadow-xl max-w-2xl w-full">
          <div className="flex items-center gap-3 mb-6">
            <Database className="w-8 h-8 text-red-500" />
            <h1 className="text-2xl font-bold text-gray-800">Datenbank Setup erforderlich</h1>
          </div>
          
          <p className="text-gray-600 mb-6">
            Die Tabellen sind noch nicht in Supabase erstellt. Führe folgende Schritte aus:
          </p>
          
          <div className="bg-gray-100 rounded-lg p-4 mb-6">
            <p className="font-medium mb-2">1. Öffne das Supabase SQL Editor:</p>
            <a 
              href="https://supabase.com/dashboard/project/ttbelzepeaxuxswxkgpm/sql/new"
              target="_blank"
              rel="noopener noreferrer"
              className="text-green-600 hover:underline flex items-center gap-1"
            >
              https://supabase.com/dashboard/project/ttbelzepeaxuxswxkgpm/sql/new
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
          
          <div className="bg-gray-100 rounded-lg p-4 mb-6">
            <p className="font-medium mb-2">2. Kopiere und führe dieses SQL aus:</p>
            <pre className="text-xs overflow-auto max-h-64 text-gray-700 bg-gray-50 p-3 rounded border">
{SETUP_SQL}
            </pre>
          </div>
          
          <button
            onClick={() => { setDbError(null); fetchData(); }}
            className="w-full py-3 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 transition-colors"
          >
            Danach hier klicken zum Neuladen
          </button>
          
          <button
            onClick={() => navigator.clipboard.writeText(SETUP_SQL)}
            className="w-full mt-3 py-2 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors"
          >
            SQL in Zwischenablage kopieren
          </button>
        </div>
      </div>
    )
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-gray-800 flex items-center justify-center gap-3">
            <Apple className="w-8 h-8 text-green-600" />
            Kalorien Tracker
          </h1>
          <p className="text-gray-600 mt-2">Deine tägliche Ernährung im Blick</p>
        </div>

        {/* Date Selector */}
        <div className="mb-6 flex justify-center">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-green-500 focus:border-transparent"
          />
        </div>

        {/* Progress Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <ProgressCard
            title="Kalorien"
            value={totals.calories}
            goal={settings?.daily_calorie_goal || 2000}
            progress={calorieProgress}
            color="green"
            unit="kcal"
          />
          <ProgressCard
            title="Protein"
            value={totals.protein}
            goal={settings?.daily_protein_goal || 150}
            progress={proteinProgress}
            color="blue"
            unit="g"
          />
          <ProgressCard
            title="Kohlenhydrate"
            value={totals.carbs}
            goal={settings?.daily_carbs_goal || 250}
            progress={carbsProgress}
            color="yellow"
            unit="g"
          />
          <ProgressCard
            title="Fett"
            value={totals.fat}
            goal={settings?.daily_fat_goal || 65}
            progress={fatProgress}
            color="red"
            unit="g"
          />
        </div>

        {/* Add Entry Button */}
        <button
          onClick={() => setShowForm(!showForm)}
          className="w-full mb-6 py-3 px-4 bg-green-600 text-white rounded-xl font-medium flex items-center justify-center gap-2 hover:bg-green-700 transition-colors shadow-lg"
        >
          <Plus className="w-5 h-5" />
          {showForm ? 'Abbrechen' : 'Eintrag hinzufügen'}
        </button>

        {/* Add Entry Form */}
        {showForm && (
          <form onSubmit={addEntry} className="bg-white rounded-xl p-6 shadow-lg mb-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Essen / Getränk</label>
                <input
                  type="text"
                  required
                  value={formData.food_name}
                  onChange={(e) => setFormData({ ...formData, food_name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                  placeholder="z.B. Haferflocken mit Milch"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Kalorien</label>
                <input
                  type="number"
                  required
                  value={formData.calories}
                  onChange={(e) => setFormData({ ...formData, calories: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                  placeholder="z.B. 350"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mahlzeit</label>
                <select
                  value={formData.meal_type}
                  onChange={(e) => setFormData({ ...formData, meal_type: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                >
                  {mealTypes.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Protein (g)</label>
                <input
                  type="number"
                  value={formData.protein}
                  onChange={(e) => setFormData({ ...formData, protein: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Kohlenhydrate (g)</label>
                <input
                  type="number"
                  value={formData.carbs}
                  onChange={(e) => setFormData({ ...formData, carbs: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Fett (g)</label>
                <input
                  type="number"
                  value={formData.fat}
                  onChange={(e) => setFormData({ ...formData, fat: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notizen</label>
                <input
                  type="text"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                  placeholder="Optional"
                />
              </div>
            </div>

            <button
              type="submit"
              className="mt-4 w-full py-2 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 transition-colors"
            >
              Speichern
            </button>
          </form>
        )}

        {/* Entries List */}
        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600 mx-auto"></div>
          </div>
        ) : entries.length === 0 ? (
          <div className="bg-white rounded-xl p-8 text-center shadow-lg">
            <Apple className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500">Noch keine Einträge für heute</p>
            <p className="text-sm text-gray-400">Füge dein erstes Essen hinzu!</p>
          </div>
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="bg-white rounded-xl p-4 shadow-md flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  {getMealIcon(entry.meal_type)}
                  <div>
                    <h3 className="font-medium text-gray-800">{entry.food_name}</h3>
                    <p className="text-sm text-gray-500">
                      {entry.calories} kcal • P: {entry.protein}g • C: {entry.carbs}g • F: {entry.fat}g
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => deleteEntry(entry.id)}
                  className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Summary */}
        {entries.length > 0 && (
          <div className="mt-8 bg-gradient-to-r from-green-600 to-blue-600 rounded-xl p-6 text-white shadow-lg">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <TrendingUp className="w-5 h-5" />
              Tageszusammenfassung
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-green-100">Kalorien</p>
                <p className="text-2xl font-bold">{totals.calories}</p>
                <p className="text-sm text-green-100">von {settings?.daily_calorie_goal || 2000}</p>
              </div>
              <div>
                <p className="text-green-100">Protein</p>
                <p className="text-2xl font-bold">{totals.protein}g</p>
                <p className="text-sm text-green-100">von {settings?.daily_protein_goal || 150}g</p>
              </div>
              <div>
                <p className="text-green-100">Kohlenhydrate</p>
                <p className="text-2xl font-bold">{totals.carbs}g</p>
                <p className="text-sm text-green-100">von {settings?.daily_carbs_goal || 250}g</p>
              </div>
              <div>
                <p className="text-green-100">Fett</p>
                <p className="text-2xl font-bold">{totals.fat}g</p>
                <p className="text-sm text-green-100">von {settings?.daily_fat_goal || 65}g</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

function ProgressCard({ title, value, goal, progress, color, unit }: {
  title: string
  value: number
  goal: number
  progress: number
  color: string
  unit: string
}) {
  const colors = {
    green: 'bg-green-500',
    blue: 'bg-blue-500',
    yellow: 'bg-yellow-500',
    red: 'bg-red-500'
  }

  return (
    <div className="bg-white rounded-xl p-4 shadow-lg">
      <p className="text-sm text-gray-600">{title}</p>
      <p className="text-xl font-bold text-gray-800">{value} <span className="text-sm font-normal">{unit}</span></p>
      <div className="mt-2 h-2 bg-gray-200 rounded-full overflow-hidden">
        <div
          className={`h-full ${colors[color as keyof typeof colors]} transition-all duration-500`}
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="text-xs text-gray-400 mt-1">Ziel: {goal}{unit}</p>
    </div>
  )
}

function getMealIcon(mealType: string) {
  const icons = {
    breakfast: <Coffee className="w-5 h-5 text-orange-500" />,
    lunch: <Utensils className="w-5 h-5 text-green-500" />,
    dinner: <Flame className="w-5 h-5 text-red-500" />,
    snack: <Cookie className="w-5 h-5 text-yellow-500" />
  }
  return icons[mealType as keyof typeof icons] || <Apple className="w-5 h-5 text-gray-500" />
}

function AuthScreen({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const { error } = isSignUp
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setError(error.message)
      setLoading(false)
    } else {
      onLogin()
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl p-8 shadow-xl w-full max-w-md">
        <div className="text-center mb-6">
          <Apple className="w-12 h-12 text-green-600 mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-gray-800">Kalorien Tracker</h1>
          <p className="text-gray-600">{isSignUp ? 'Konto erstellen' : 'Anmelden'}</p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">E-Mail</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Passwort</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
              minLength={6}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 transition-colors disabled:opacity-50"
          >
            {loading ? 'Laden...' : isSignUp ? 'Registrieren' : 'Anmelden'}
          </button>
        </form>

        <p className="text-center mt-4 text-sm text-gray-600">
          {isSignUp ? 'Schon ein Konto?' : 'Noch kein Konto?'}{' '}
          <button
            onClick={() => setIsSignUp(!isSignUp)}
            className="text-green-600 hover:underline font-medium"
          >
            {isSignUp ? 'Anmelden' : 'Registrieren'}
          </button>
        </p>
      </div>
    </div>
  )
}
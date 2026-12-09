// Local storage: settings + projects (device-only)
const K_SETTINGS = 'ca_settings_v1'
const K_PROJECTS = 'ca_projects_v1'

export const DEFAULT_SETTINGS = {
  provider: 'offline', // offline | openai | openrouter | groq | deepseek | gemini | anthropic | custom
  apiKey: '',
  model: '',
  baseUrl: '',
  deepDefault: false,
}

export const PROVIDERS = {
  offline:    { label: { ar: 'بدون مفتاح — الباني المدمج (يعمل دون اتصال)', en: 'No key — built-in builder (offline)' }, base: '', model: '' },
  openai:     { label: { ar: 'OpenAI', en: 'OpenAI' }, base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  openrouter: { label: { ar: 'OpenRouter', en: 'OpenRouter' }, base: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-chat' },
  groq:       { label: { ar: 'Groq', en: 'Groq' }, base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  deepseek:   { label: { ar: 'DeepSeek', en: 'DeepSeek' }, base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  gemini:     { label: { ar: 'Google Gemini (OpenAI-compatible)', en: 'Google Gemini (OpenAI-compatible)' }, base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
  anthropic:  { label: { ar: 'Anthropic Claude', en: 'Anthropic Claude' }, base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-20250514' },
  custom:     { label: { ar: 'مخصص (OpenAI-compatible)', en: 'Custom (OpenAI-compatible)' }, base: '', model: '' },
}

export function getSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(K_SETTINGS) || '{}')) }
  } catch { return { ...DEFAULT_SETTINGS } }
}
export function saveSettings(s) {
  localStorage.setItem(K_SETTINGS, JSON.stringify(s))
}

export function listProjects() {
  try { return JSON.parse(localStorage.getItem(K_PROJECTS) || '[]') } catch { return [] }
}
export function saveProject(p) {
  const all = listProjects()
  const i = all.findIndex(x => x.id === p.id)
  if (i >= 0) all[i] = p; else all.unshift(p)
  localStorage.setItem(K_PROJECTS, JSON.stringify(all.slice(0, 50)))
  return p
}
export function getProject(id) {
  return listProjects().find(x => x.id === id) || null
}
export function deleteProject(id) {
  localStorage.setItem(K_PROJECTS, JSON.stringify(listProjects().filter(x => x.id !== id)))
}
export function uid() {
  return 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

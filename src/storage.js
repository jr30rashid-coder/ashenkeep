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
// A generated index.html can be large; keep the stored copy bounded so a handful
// of projects cannot blow the ~5 MB localStorage quota.
const MAX_STORED_HTML = 400000
const MAX_PROJECTS = 40

function shrink(project) {
  const copy = { ...project }
  const html = copy.build?.files?.['index.html']
  if (typeof html === 'string' && html.length > MAX_STORED_HTML) {
    copy.build = { ...copy.build, files: { ...copy.build.files, 'index.html': html.slice(0, MAX_STORED_HTML) }, truncated: true }
  }
  return copy
}

export function saveProject(p) {
  const all = listProjects()
  const stored = shrink(p)
  const i = all.findIndex(x => x.id === stored.id)
  if (i >= 0) all[i] = stored; else all.unshift(stored)
  const keep = all.slice(0, MAX_PROJECTS)
  try {
    localStorage.setItem(K_PROJECTS, JSON.stringify(keep))
  } catch {
    // Quota exceeded: drop the heavy artifacts from the oldest projects first.
    const light = keep.map((x, idx) => idx === 0 ? x : { ...x, build: x.build ? { entry: x.build.entry, engine: x.build.engine, files: {} } : undefined })
    localStorage.setItem(K_PROJECTS, JSON.stringify(light))
  }
  return stored
}

// Keep only what the result screen actually needs (evidence stays readable,
// page bodies/links are dropped) so projects stay small.
export function trimAnalysis(a) {
  if (!a) return null
  return {
    title: a.title || '', url: a.url || '', description: a.description || '',
    headings: (a.headings || []).slice(0, 8), paragraphs: (a.paragraphs || []).slice(0, 4),
    links: (a.links || []).slice(0, 8), buttons: (a.buttons || []).slice(0, 6),
    colors: (a.colors || []).slice(0, 12), fonts: (a.fonts || []).slice(0, 5),
    evidence: a.evidence || [], coverage: a.coverage || 0, live: !!a.live,
  }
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

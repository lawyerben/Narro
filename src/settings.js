// Shared settings schema. API keys live in chrome.storage.local (never synced).

export const DEFAULT_SETTINGS = {
  // System voices by default: works out of the box with no API key.
  engine: 'system', // openai | elevenlabs | gemini | openrouter | custom | system
  rate: 1.0,
  skipIncompleteLast: true,
  autoScroll: true,
  autoTurnPages: true, // Kindle: turn the page and keep reading at the end of a page
  earlyPageTurn: true, // Kindle: turn near the end of the second-to-last sentence, to hide OCR time
  openai: {
    apiKey: '',
    model: 'gpt-4o-mini-tts',
    voice: 'nova',
    instructions: 'Read in a natural, engaging audiobook narration style.',
  },
  elevenlabs: {
    apiKey: '',
    model: 'eleven_flash_v2_5',
    voiceId: 'JBFqnCBsd6RMkjVDRZzb',
  },
  gemini: {
    apiKey: '',
    model: 'gemini-2.5-flash-preview-tts',
    voice: 'Kore',
  },
  openrouter: {
    // One key for many providers' speech models; the popup lists them live from OpenRouter.
    apiKey: '',
    model: 'google/gemini-3.8-flash-tts',
    voice: 'Kore',
    instructions: '', // honored by some models (e.g. OpenAI, Gemini), ignored by others
  },
  azure: {
    apiKey: '',
    region: 'eastus',
    voice: 'zh-CN-XiaoxiaoNeural',
  },
  custom: {
    baseUrl: 'https://msxiaoxiao.xulvshi.workers.dev/v1',
    apiKey: '',
    model: 'tts-1',
    voice: 'zh-CN-XiaoxiaoNeural',
  },
  system: {
    voiceName: '',
  },
};

// Network access is optional: Chrome asks only when someone selects an engine that needs it.
// This keeps a fresh install's permission prompt focused on reading the current tab.
export const ENGINE_ORIGINS = {
  openai: ['https://api.openai.com/*'],
  elevenlabs: ['https://api.elevenlabs.io/*'],
  gemini: ['https://generativelanguage.googleapis.com/*'],
  openrouter: ['https://openrouter.ai/*'],
  azure: ['https://*.tts.speech.microsoft.com/*'],
};

/** Returns the host permission origin patterns required for `engine` under `settings`, or null if none. */
export function originsForEngine(engine, settings) {
  if (engine === 'custom') {
    const raw = settings?.custom?.baseUrl?.trim();
    if (!raw) return null;
    try {
      const { protocol, origin } = new URL(raw);
      if (protocol === 'http:' || protocol === 'https:') return [`${origin}/*`];
    } catch {}
    return null;
  }
  if (engine === 'azure') {
    const raw = settings?.azure?.region?.trim();
    if (raw && /^https?:\/\//i.test(raw)) {
      try {
        const { protocol, origin } = new URL(raw);
        if (protocol === 'http:' || protocol === 'https:') return [`${origin}/*`];
      } catch {}
    }
  }
  return ENGINE_ORIGINS[engine] || null;
}

// The engine chosen in the popup while Chrome asks for its access (in chrome.storage.session).
export const PENDING_ENGINE_KEY = 'pendingEngine';

export const ENGINES = {
  azure: { label: 'Azure', kind: 'cloud' },
  gemini: { label: 'Google Gemini', kind: 'cloud' },
  openai: { label: 'OpenAI', kind: 'cloud' },
  elevenlabs: { label: 'ElevenLabs', kind: 'cloud' },
  openrouter: { label: 'OpenRouter', kind: 'cloud' },
  custom: { label: 'Custom', kind: 'cloud' },
  system: { label: 'System voices', kind: 'local' },
};

// Preset Microsoft Edge-TTS Natural Online Chinese & English voices.
export const EDGE_TTS_VOICES = {
  // Chinese (中文)
  'zh-CN-XiaoxiaoNeural': '晓晓 Xiaoxiao (中文 普通话 · 女)',
  'zh-CN-XiaoyiNeural': '晓伊 Xiaoyi (中文 普通话 · 女)',
  'zh-CN-YunjianNeural': '云健 Yunjian (中文 普通话 · 男)',
  'zh-CN-YunxiNeural': '云希 Yunxi (中文 普通话 · 男)',
  'zh-CN-YunxiaNeural': '云夏 Yunxia (中文 普通话 · 男)',
  'zh-CN-YunyangNeural': '云扬 Yunyang (中文 普通话 · 男)',
  'zh-CN-liaoning-XiaobeiNeural': '晓北 Xiaobei (中文 东北话 · 女)',
  'zh-CN-shaanxi-XiaoniNeural': '晓妮 Xiaoni (中文 陕西话 · 女)',
  'zh-HK-HiuGaaiNeural': '晓佳 HiuGaai (中文 粤语 · 女)',
  'zh-HK-HiuMaanNeural': '晓曼 HiuMaan (中文 粤语 · 女)',
  'zh-HK-WanLungNeural': '云龙 WanLung (中文 粤语 · 男)',
  'zh-TW-HsiaoChenNeural': '晓臻 HsiaoChen (中文 台湾 · 女)',
  'zh-TW-HsiaoYuNeural': '晓雨 HsiaoYu (中文 台湾 · 女)',
  'zh-TW-YunJheNeural': '云哲 YunJhe (中文 台湾 · 男)',
  // English — United States
  'en-US-AvaMultilingualNeural': 'Ava Multilingual (US English · Female)',
  'en-US-AndrewMultilingualNeural': 'Andrew Multilingual (US English · Male)',
  'en-US-EmmaMultilingualNeural': 'Emma Multilingual (US English · Female)',
  'en-US-BrianMultilingualNeural': 'Brian Multilingual (US English · Male)',
  'en-US-AvaNeural': 'Ava (US English · Female)',
  'en-US-AndrewNeural': 'Andrew (US English · Male)',
  'en-US-EmmaNeural': 'Emma (US English · Female)',
  'en-US-BrianNeural': 'Brian (US English · Male)',
  'en-US-AriaNeural': 'Aria (US English · Female)',
  'en-US-JennyNeural': 'Jenny (US English · Female)',
  'en-US-MichelleNeural': 'Michelle (US English · Female)',
  'en-US-AnaNeural': 'Ana (US English · Female)',
  'en-US-ChristopherNeural': 'Christopher (US English · Male)',
  'en-US-EricNeural': 'Eric (US English · Male)',
  'en-US-GuyNeural': 'Guy (US English · Male)',
  'en-US-RogerNeural': 'Roger (US English · Male)',
  'en-US-SteffanNeural': 'Steffan (US English · Male)',
  // English — United Kingdom
  'en-GB-SoniaNeural': 'Sonia (UK English · Female)',
  'en-GB-LibbyNeural': 'Libby (UK English · Female)',
  'en-GB-MaisieNeural': 'Maisie (UK English · Female)',
  'en-GB-RyanNeural': 'Ryan (UK English · Male)',
  'en-GB-ThomasNeural': 'Thomas (UK English · Male)',
  // English — Australia, Canada, Ireland, India, New Zealand & others
  'en-AU-NatashaNeural': 'Natasha (AU English · Female)',
  'en-AU-WilliamMultilingualNeural': 'William Multilingual (AU English · Male)',
  'en-AU-WilliamNeural': 'William (AU English · Male)',
  'en-CA-ClaraNeural': 'Clara (CA English · Female)',
  'en-CA-LiamNeural': 'Liam (CA English · Male)',
  'en-IE-EmilyNeural': 'Emily (IE English · Female)',
  'en-IE-ConnorNeural': 'Connor (IE English · Male)',
  'en-IN-NeerjaNeural': 'Neerja (IN English · Female)',
  'en-IN-PrabhatNeural': 'Prabhat (IN English · Male)',
  'en-NZ-MollyNeural': 'Molly (NZ English · Female)',
  'en-NZ-MitchellNeural': 'Mitchell (NZ English · Male)',
  'en-SG-LunaNeural': 'Luna (SG English · Female)',
  'en-SG-WayneNeural': 'Wayne (SG English · Male)',
  'en-HK-YanNeural': 'Yan (HK English · Female)',
  'en-HK-SamNeural': 'Sam (HK English · Male)',
  'en-PH-RosaNeural': 'Rosa (PH English · Female)',
  'en-PH-JamesNeural': 'James (PH English · Male)',
  'en-ZA-LeahNeural': 'Leah (ZA English · Female)',
  'en-ZA-LukeNeural': 'Luke (ZA English · Male)',
  'en-KE-AsiliaNeural': 'Asilia (KE English · Female)',
  'en-KE-ChilembaNeural': 'Chilemba (KE English · Male)',
  'en-NG-EzinneNeural': 'Ezinne (NG English · Female)',
  'en-NG-AbeoNeural': 'Abeo (NG English · Male)',
  'en-TZ-ImaniNeural': 'Imani (TZ English · Female)',
  'en-TZ-ElimuNeural': 'Elimu (TZ English · Male)',
};

export const OPENAI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse', 'marin', 'cedar'];

export const GEMINI_VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat'];

export async function getSettings() {
  const stored = await chrome.storage.local.get('settings');
  const merged = mergeDeep(structuredClone(DEFAULT_SETTINGS), stored.settings || {});
  if (!(merged.engine in ENGINES)) merged.engine = DEFAULT_SETTINGS.engine;
  return merged;
}

export async function saveSettings(settings) {
  await chrome.storage.local.set({ settings });
}

function mergeDeep(base, extra) {
  for (const [k, v] of Object.entries(extra)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
      mergeDeep(base[k], v);
    } else {
      base[k] = v;
    }
  }
  return base;
}

// app.js

const DOM = {
    chatContainer: document.getElementById('chat-container'),
    loadingIndicator: document.getElementById('loading-indicator'),
    targetLanguage: document.getElementById('target-language'),
    textInput: document.getElementById('text-input'),
    clearBtn: document.getElementById('clear-btn'),
    sendBtn: document.getElementById('send-btn'),
    settingsBtn: document.getElementById('settings-btn'),
    settingsModal: document.getElementById('settings-modal'),
    closeSettingsBtn: document.getElementById('close-settings-btn'),
    saveSettingsBtn: document.getElementById('save-settings-btn'),
    apiProviderSelect: document.getElementById('api-provider'),
    apiKeyInput: document.getElementById('api-key'),
    currentProviderBadge: document.getElementById('current-provider-badge'),
    dailyScenariosBtn: document.getElementById('daily-scenarios-btn'),
    playbackSpeedSelect: document.getElementById('playback-speed')
};

// State
let apiProvider = localStorage.getItem('ai_api_provider') || 'openai';
let apiKeys = {
    openai: localStorage.getItem('openai_api_key') || localStorage.getItem('ai_api_key') || '',
    github: localStorage.getItem('github_api_key') || '',
    gemini: localStorage.getItem('gemini_api_key') || ''
};

// Playback Speed Initialization
DOM.playbackSpeedSelect.value = localStorage.getItem('playback_speed') || '1';
DOM.playbackSpeedSelect.addEventListener('change', () => {
    localStorage.setItem('playback_speed', DOM.playbackSpeedSelect.value);
});

function updateProviderBadge() {
    let name = "OpenAI";
    if (apiProvider === 'github') name = "GitHub Models";
    else if (apiProvider === 'gemini') name = "Google Gemini";
    
    if (!apiKeys[apiProvider]) {
        name += " (示範模式)";
        DOM.currentProviderBadge.style.backgroundColor = "var(--text-muted)";
    } else {
        DOM.currentProviderBadge.style.backgroundColor = "var(--primary-color)";
    }
    DOM.currentProviderBadge.textContent = name;
}
updateProviderBadge();

// Initialize Synthesis
const synth = window.speechSynthesis;

// Event Listeners

DOM.sendBtn.addEventListener('click', () => {
    const text = DOM.textInput.value.trim();
    if (text) {
        processUserInput(text);
        DOM.textInput.value = '';
    }
});

DOM.textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        DOM.sendBtn.click();
    }
});

DOM.clearBtn.addEventListener('click', () => {
    DOM.textInput.value = '';
});

DOM.dailyScenariosBtn.addEventListener('click', generateDailyScenarios);

// Delegate click events for audio buttons and clickable words
DOM.chatContainer.addEventListener('click', (e) => {
    const playBtn = e.target.closest('.play-btn');
    const clickableWord = e.target.closest('.clickable-word');

    if (playBtn) {
        const text = playBtn.getAttribute('data-text');
        const lang = playBtn.getAttribute('data-lang');
        if (text && lang && typeof playAudio === 'function') {
            playAudio(text, lang);
        }
    } else if (clickableWord) {
        handleWordClick(e);
    }
});

// Settings Modal
DOM.settingsBtn.addEventListener('click', () => {
    DOM.apiProviderSelect.value = apiProvider;
    DOM.apiKeyInput.value = apiKeys[apiProvider] || '';
    DOM.settingsModal.classList.remove('hidden');
});

DOM.apiProviderSelect.addEventListener('change', (e) => {
    const selectedProvider = e.target.value;
    DOM.apiKeyInput.value = apiKeys[selectedProvider] || '';
});

DOM.closeSettingsBtn.addEventListener('click', () => {
    DOM.settingsModal.classList.add('hidden');
});

DOM.saveSettingsBtn.addEventListener('click', () => {
    const selectedProvider = DOM.apiProviderSelect.value;
    const inputKey = DOM.apiKeyInput.value.trim();
    
    apiKeys[selectedProvider] = inputKey;
    
    if(apiKeys.openai) localStorage.setItem('openai_api_key', apiKeys.openai); else localStorage.removeItem('openai_api_key');
    if(apiKeys.github) localStorage.setItem('github_api_key', apiKeys.github); else localStorage.removeItem('github_api_key');
    if(apiKeys.gemini) localStorage.setItem('gemini_api_key', apiKeys.gemini); else localStorage.removeItem('gemini_api_key');
    
    apiProvider = selectedProvider;
    localStorage.setItem('ai_api_provider', apiProvider);
    DOM.settingsModal.classList.add('hidden');
    updateProviderBadge();
});

// Chat Logic
function appendUserMessage(text) {
    const msgDiv = document.createElement('div');
    msgDiv.className = 'message user-message';
    msgDiv.innerHTML = `<div class="message-bubble"><p>${text}</p></div>`;
    DOM.chatContainer.appendChild(msgDiv);
    DOM.chatContainer.scrollTop = DOM.chatContainer.scrollHeight;
}

function appendAIMessage(translations) {
    const msgDiv = document.createElement('div');
    msgDiv.className = 'message ai-message';
    
    let html = '<div class="message-bubble">';
    
    if (translations.english) {
        html += `
            <div class="translation-block">
                <div class="lang-header">
                    <span class="lang-badge en-badge">English</span>
                    <button class="play-btn" data-text="${escapeHtml(translations.english.text)}" data-lang="en-US"><i class="fas fa-volume-up"></i></button>
                </div>
                <div class="translated-text">${wrapEnglishWords(translations.english.text)}</div>
                <div class="pronunciation-tip"><i class="fas fa-comment-dots"></i> <span>Phonics: ${translations.english.pronunciation}</span></div>
            </div>
        `;
    }
    
    if (translations.mandarin) {
        html += `
            <div class="translation-block">
                <div class="lang-header">
                    <span class="lang-badge zh-badge">普通話</span>
                    <button class="play-btn" data-text="${escapeHtml(translations.mandarin.text)}" data-lang="zh-CN"><i class="fas fa-volume-up"></i></button>
                </div>
                <div class="translated-text">${translations.mandarin.text}</div>
                <div class="pronunciation-tip"><i class="fas fa-comment-dots"></i> <span>拼音: ${translations.mandarin.pronunciation}</span></div>
            </div>
        `;
    }
    
    html += '</div>';
    msgDiv.innerHTML = html;
    DOM.chatContainer.appendChild(msgDiv);
    DOM.chatContainer.scrollTop = DOM.chatContainer.scrollHeight;
}

function escapeHtml(unsafe) {
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}

// ── Audio Playback ────────────────────────────────────────────────────────────
// A single pending-voices callback slot prevents duplicate voiceschanged listeners
let _pendingVoicesCallback = null;

function _getVoicesReady(callback) {
    const voices = synth.getVoices();
    if (voices.length > 0) {
        callback(voices);
    } else {
        // Cancel any pending callback to avoid duplicate speech
        _pendingVoicesCallback = callback;
        speechSynthesis.addEventListener('voiceschanged', function handler() {
            speechSynthesis.removeEventListener('voiceschanged', handler);
            if (_pendingVoicesCallback === callback) {
                _pendingVoicesCallback = null;
                callback(synth.getVoices());
            }
        });
        synth.getVoices(); // trigger load on Safari
    }
}

function _buildUtterance(text, lang, voices) {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = parseFloat(DOM.playbackSpeedSelect.value) || 1;

    let voice = null;
    if (lang === 'en-US') {
        // Prefer Google en-US (clearest quality), then any en-US system voice
        voice = voices.find(v => v.lang === 'en-US' && v.name.includes('Google'))
             || voices.find(v => v.lang === 'en-US')
             || voices.find(v => v.lang.startsWith('en'));
        u.lang = voice ? voice.lang : 'en-US';
    } else if (lang === 'zh-CN') {
        // Prefer Google Mandarin (best quality), then zh-CN system voice, then zh-TW
        // NEVER pick zh-HK (Cantonese) — Google/Apple separate these clearly by lang code
        voice = voices.find(v => v.lang === 'zh-CN' && v.name.toLowerCase().includes('google'))
             || voices.find(v => v.lang === 'zh-TW' && v.name.toLowerCase().includes('google'))
             || voices.find(v => v.lang === 'zh-CN')
             || voices.find(v => v.lang === 'zh-TW');
        if (voice) {
            u.lang = voice.lang; // always match lang to voice to avoid browser override
        } else {
            u.lang = 'zh-CN';
            console.warn('[Voice] No Mandarin voice found. Available zh voices:',
                voices.filter(v => v.lang.startsWith('zh')).map(v => v.name + '(' + v.lang + ')'));
        }
    }
    if (voice) u.voice = voice;
    console.log('[Voice]', lang, '→', voice?.name, voice?.lang);
    return u;
}

// User-initiated: cancel whatever is playing then speak
window.playAudio = function(text, lang) {
    synth.cancel();
    _getVoicesReady(voices => {
        synth.speak(_buildUtterance(text, lang, voices));
    });
};

// Auto-play after AI responds: play English then chain Mandarin via onend
window.autoPlayTranslations = function(result) {
    synth.cancel();
    _getVoicesReady(voices => {
        if (result.english && result.mandarin) {
            const enU = _buildUtterance(result.english.text, 'en-US', voices);
            const zhU = _buildUtterance(result.mandarin.text, 'zh-CN', voices);
            enU.onend = () => synth.speak(zhU);
            synth.speak(enU);
        } else if (result.english) {
            synth.speak(_buildUtterance(result.english.text, 'en-US', voices));
        } else if (result.mandarin) {
            synth.speak(_buildUtterance(result.mandarin.text, 'zh-CN', voices));
        }
    });
};


async function processUserInput(text) {
    appendUserMessage(text);
    DOM.loadingIndicator.classList.remove('hidden');
    
    const targetLang = DOM.targetLanguage.value; // 'both', 'en', 'zh'
    
    try {
        let result;
        const currentApiKey = apiKeys[apiProvider];
        if (currentApiKey) {
            result = await fetchAIResponse(text, targetLang);
        } else {
            result = await fetchMockResponse(text, targetLang);
        }
        
        appendAIMessage(result);
        
        // Auto-play: English then Mandarin sequentially (no overlap)
        autoPlayTranslations(result);
    } catch (error) {
        console.error(error);
        alert("An error occurred while fetching the response. Please check your API key if you have provided one.");
    } finally {
        DOM.loadingIndicator.classList.add('hidden');
    }
}

function wrapEnglishWords(text) {
    if (!text) return '';
    return text.split(/(\s+)/).map(part => {
        if (part.trim() === '') return part; // Preserve whitespace
        // Keep punctuation outside the data-word for lookup, but part of the text
        const cleanWord = part.replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, "");
        if (!cleanWord) return part; // Just punctuation
        return `<span class="clickable-word" data-word="${escapeHtml(cleanWord.toLowerCase())}">${part}</span>`;
    }).join('');
}

async function handleWordClick(e) {
    const span = e.target.closest('.clickable-word');
    if (!span) return;

    const word = span.dataset.word;
    
    // 1. Speak the word
    if (typeof window.playAudio === 'function') {
        window.playAudio(word, 'en-US');
    }
    
    // 2. Lookup and show info
    showWordDefinition(word, span);
}

async function showWordDefinition(word, anchorElement) {
    // Basic popup for now, will refine with CSS
    let popup = document.getElementById('word-info-popup');
    if (!popup) {
        popup = document.createElement('div');
        popup.id = 'word-info-popup';
        popup.className = 'word-info-popup glass-effect';
        document.body.appendChild(popup);
    }
    
    popup.innerHTML = `<div class="popup-loading">Looking up "${word}"...</div>`;
    popup.style.display = 'block';
    
    // Position near the word
    const rect = anchorElement.getBoundingClientRect();
    popup.style.top = `${rect.bottom + window.scrollY + 10}px`;
    popup.style.left = `${Math.min(window.innerWidth - 320, Math.max(20, rect.left + rect.width/2 - 150))}px`;

    try {
        const info = await fetchWordInfo(word);
        
        popup.innerHTML = `
            <div class="popup-header">
                <h3>${word} <small>${info.phonetic || ''}</small></h3>
                <button class="close-popup"><i class="fas fa-times"></i></button>
            </div>
            <div class="popup-body">
                <p class="pos">${info.pos || ''}</p>
                <p class="definition" style="font-size: 1.2rem; font-weight: 600;">${info.definition || '未有定義'}</p>
            </div>
            <div class="popup-footer">
                <small>來源: ${info.source || 'AI 翻譯'}</small>
            </div>
        `;
        
        popup.querySelector('.close-popup').onclick = () => popup.style.display = 'none';

    } catch (err) {
        console.error("Dictionary lookup error:", err);
        popup.innerHTML = `
            <div class="popup-header">
                <h3>${word}</h3>
                <button class="close-popup"><i class="fas fa-times"></i></button>
            </div>
            <div class="popup-body">
                <p>找不到 "${word}" 的粵語解釋。</p>
            </div>
        `;
        popup.querySelector('.close-popup').onclick = () => popup.style.display = 'none';
    }
}

async function fetchWordInfo(word) {
    const apiKey = apiKeys[apiProvider];
    
    if (apiKey) {
        const systemPrompt = `You are a helpful Cantonese language assistant. 
Return a JSON object for the English word provided.
Give the SHORTEST Cantonese (Hong Kong style) translation of the word itself.
NO explanations, NO extra words, NO definitions. Just the word.
{
  "word": "word",
  "phonetic": "IPA",
  "pos": "詞性 (e.g. 名詞, 動詞)",
  "definition": "Cantonese translation word only"
}
Only return JSON.`;

        try {
            const endpoint = apiProvider === 'github' 
                ? 'https://models.inference.ai.azure.com/chat/completions' 
                : 'https://api.openai.com/v1/chat/completions';
            const model = apiProvider === 'github' ? 'gpt-4o-mini' : 'gpt-3.5-turbo';

            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: model,
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: `Word: ${word}` }
                    ],
                    temperature: 0.3
                })
            });
            const data = await response.json();
            const content = data.choices[0].message.content.replace(/```json/g, '').replace(/```/g, '').trim();
            const parsed = JSON.parse(content);
            parsed.source = apiProvider === 'github' ? 'GitHub Models' : 'OpenAI';
            return parsed;
        } catch (e) {
            console.error("AI Dictionary fetch failed, falling back", e);
        }
    }

    // Fallback: Dictionary API (for phonetics/pos) + Simple Word Translation
    try {
        const dictRes = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`);
        let phonetic = '';
        let pos = '';
        
        if (dictRes.ok) {
            const dictData = await dictRes.json();
            phonetic = dictData[0].phonetic || '';
            pos = dictData[0].meanings[0].partOfSpeech;
        }

        // Translate the word itself, not the definition
        const transRes = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-HK&dt=t&q=${encodeURIComponent(word)}`);
        const transData = await transRes.json();
        const translatedWord = transData[0][0][0];
        
        // Translate POS to traditional chinese if possible
        const posMap = {
            'noun': '名詞', 'verb': '動詞', 'adjective': '形容詞', 
            'adverb': '副詞', 'pronoun': '代名詞', 'preposition': '介詞',
            'conjunction': '連詞', 'interjection': '感嘆詞'
        };
        const posHK = posMap[pos.toLowerCase()] || pos;

        return {
            word: word,
            phonetic: phonetic,
            pos: posHK,
            definition: translatedWord,
            source: 'Google Translate'
        };
    } catch (fallbackErr) {
        throw new Error('Translation failed');
    }
}

// Close popup when clicking outside
document.addEventListener('click', (e) => {
    const popup = document.getElementById('word-info-popup');
    if (popup && popup.style.display === 'block' && !popup.contains(e.target) && !e.target.classList.contains('clickable-word')) {
        popup.style.display = 'none';
    }
});

async function fetchAIResponse(text, targetLang) {
    const systemPrompt = `You are a lively, native-speaking language tutor for a Cantonese-speaking primary school student. Translate the Cantonese phrase to ${targetLang === 'both' ? 'native English and Mandarin' : targetLang === 'en' ? 'native English' : 'native Mandarin'}.

CRITICAL RULE: Your translations MUST be simple, direct, AND highly colloquial (簡單直接且地道口語化). 
- Keep the vocabulary and sentence structures very SIMPLE and beginner-friendly. 
- Do NOT use overly complex idioms or long, convoluted phrases. Be direct!
- At the same time, it MUST sound like natural everyday speech (use contractions like I'm, don't, gonna).
- BAD English Example: "I desire to consume water." (Too formal) -> GOOD English Example: "Can I get some water?" or "I'm thirsty." (Simple, direct, natural)
- BAD English Example: "For what reason did this occur?" -> GOOD English Example: "How come?" or "Why?"
 
Provide the simple conversational translation. 
CRITICAL FOR ENGLISH: In the "pronunciation" field, you MUST provide the standard phonetic (IPA) symbols for the entire phrase, enclosed in forward slashes. Example: "/ɡʊd ˈmɔːnɪŋ ˈevriwʌn/". 
For Mandarin, provide a standard Pronunciation tip using pinyin. 

Return a JSON object ONLY, strictly formatted without markdown wrappers:
    {
      "english": { "text": "...", "pronunciation": "standard IPA here" },
      "mandarin": { "text": "...", "pronunciation": "..." }
    }`;
    
    // Clean JSON content if it has markdown formatting
    try {
        let content = '';
        const apiKey = apiKeys[apiProvider];

        if (apiProvider === 'gemini') {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    systemInstruction: { parts: [{ text: systemPrompt }] },
                    contents: [{ parts: [{ text: `Translate: ${text}` }] }],
                    generationConfig: {
                        temperature: 0.3,
                        responseMimeType: "application/json"
                    }
                })
            });
            const data = await response.json();
            if (data.error) throw new Error(data.error.message);
            content = data.candidates[0].content.parts[0].text;
        } else {
            // Determine endpoint based on provider (OpenAI / GitHub Models)
            const endpoint = apiProvider === 'github' 
                ? 'https://models.inference.ai.azure.com/chat/completions' 
                : 'https://api.openai.com/v1/chat/completions';
                
            const model = apiProvider === 'github' ? 'gpt-4o-mini' : 'gpt-3.5-turbo';
            
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: model,
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: `Translate: ${text}` }
                    ],
                    temperature: 0.3
                })
            });
            
            const data = await response.json();
            if (data.error) throw new Error(data.error.message);
            content = data.choices[0].message.content;
        }
        
        // Clean JSON content by removing markdown wrappers if present
        let cleanedContent = content.replace(/```json/g, '').replace(/```/g, '').trim();
        
        const parsed = JSON.parse(cleanedContent);
        
        // Return filtered result
        const finalResult = {};
        if ((targetLang === 'both' || targetLang === 'en') && parsed.english) {
            finalResult.english = parsed.english;
        }
        if ((targetLang === 'both' || targetLang === 'zh') && parsed.mandarin) {
            finalResult.mandarin = parsed.mandarin;
        }
        return finalResult;
    } catch (e) {
        console.error("Fetch or Parse error:", e);
        throw e;
    }
}

// Mock AI response or Free Translation when no API key is provided
async function fetchMockResponse(text, targetLang) {
    const isEnglish = (targetLang === 'both' || targetLang === 'en');
    const isMandarin = (targetLang === 'both' || targetLang === 'zh');
    
    let enText = "Translation unavailable.";
    let zhText = "翻譯無效。";
    
    try {
        if (isEnglish) {
            const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=yue&tl=en&dt=t&q=${encodeURIComponent(text)}`);
            const data = await res.json();
            enText = data[0][0][0];
        }
        if (isMandarin) {
            const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=yue&tl=zh-CN&dt=t&q=${encodeURIComponent(text)}`);
            const data = await res.json();
            zhText = data[0][0][0];
        }
    } catch (e) {
        console.error("Free translation fallback failed", e);
    }

    return {
        english: isEnglish ? {
            text: enText,
            pronunciation: "/ˈɪɡˌzæmpəl əv wɜːrd baɪ wɜːrd IPA/"
        } : undefined,
        mandarin: isMandarin ? {
            text: zhText,
            pronunciation: "（無 API Key 故無法提供發音指導，請聽語音示範）"
        } : undefined
    };
}

async function generateDailyScenarios() {
    DOM.loadingIndicator.classList.remove('hidden');
    
    // Add a system message saying we are generating scenarios
    const infoDiv = document.createElement('div');
    infoDiv.className = 'message system-message';
    infoDiv.innerHTML = `<div class="message-bubble"><p><i class="fas fa-magic"></i> 正在為您生成三個日常生活廣東話情景對話... (Generating 3 daily life scenarios...)</p></div>`;
    DOM.chatContainer.appendChild(infoDiv);
    DOM.chatContainer.scrollTop = DOM.chatContainer.scrollHeight;

    const scenarioPrompt = `Generate 3 diverse daily life situational dialogues in Cantonese. 
    Each should be a single, natural Cantonese sentence someone would say in that situation.
    Provide an English and Mandarin translation for each.
    Return a JSON array of objects:
    [
      {
        "title": "Short Title (Trad. Chinese)",
        "cantonese": "Natural Cantonese sentence",
        "english": "Natural English translation",
        "mandarin": "Natural Mandarin translation"
      }
    ]
    Return ONLY JSON.`;

    try {
        let scenarios;
        const currentApiKey = apiKeys[apiProvider];
        
        if (currentApiKey) {
            const responseContent = await fetchAIContent(scenarioPrompt);
            let cleaned = responseContent.replace(/```json/g, '').replace(/```/g, '').trim();
            scenarios = JSON.parse(cleaned);
        } else {
            // Mock scenarios if no API key
            scenarios = [
                {
                    "title": "茶餐廳落單",
                    "cantonese": "唔該，我想叫個乾炒牛河同凍檸茶少甜。",
                    "english": "Excuse me, I'd like a stir-fried beef ho fun and an iced lemon tea with less sugar.",
                    "mandarin": "麻煩你，我要一份乾炒牛河和一杯凍檸茶少甜。"
                },
                {
                    "title": "搭的士",
                    "cantonese": "司機，唔該去中環碼頭，唔行隧道得唔得？",
                    "english": "Driver, Central Ferry Pier please. Can we avoid the tunnel?",
                    "mandarin": "司機，麻煩去中環碼頭，不走隧道可以嗎？"
                },
                {
                    "title": "超市買嘢",
                    "cantonese": "請問呢排加咗價未？平時好似冇咁貴喎。",
                    "english": "Has the price gone up recently? It didn't seem this expensive before.",
                    "mandarin": "請問最近漲價了嗎？平時好像沒這麼貴。"
                }
            ];
        }
        
        appendScenariosMessage(scenarios);
    } catch (error) {
        console.error("Scenario generation failed, using fallback:", error);
        
        // Fallback to pre-defined scenarios so the user isn't blocked
        const fallbackScenarios = [
            {
                "title": "茶餐廳落單",
                "cantonese": "唔該，我想叫個乾抄牛河同凍檸茶少甜。",
                "english": "Excuse me, I'd like a stir-fried beef ho fun and an iced lemon tea with less sugar.",
                "mandarin": "麻煩你，我要一份乾炒牛河和一杯凍檸茶少甜。"
            },
            {
                "title": "搭的士",
                "cantonese": "司機，唔該去中環碼頭，唔行隧道得唔得？",
                "english": "Driver, Central Ferry Pier please. Can we avoid the tunnel?",
                "mandarin": "司機，麻煩去中環碼頭，不走隧道可以嗎？"
            },
            {
                "title": "超市買嘢",
                "cantonese": "請問呢排加咗價未？平時好似冇咁貴喎。",
                "english": "Has the price gone up recently? It didn't seem this expensive before.",
                "mandarin": "請問最近漲價了嗎？平時好像沒這麼貴。"
            }
        ];
        
        appendScenariosMessage(fallbackScenarios);

        // Notify user about the fallback
        const errorDiv = document.createElement('div');
        errorDiv.className = 'message system-message';
        errorDiv.innerHTML = `<div class="message-bubble"><p><i class="fas fa-info-circle"></i> 由於 AI 暫時繁忙，已為您載入推薦情景。 (AI is busy, loaded recommended scenarios instead.)</p></div>`;
        DOM.chatContainer.appendChild(errorDiv);
    } finally {
        DOM.loadingIndicator.classList.add('hidden');
    }
}

function appendScenariosMessage(scenarios) {
    const msgDiv = document.createElement('div');
    msgDiv.className = 'message ai-message';
    
    let html = `
        <div class="message-bubble">
            <p><strong><i class="fas fa-calendar-day"></i> 今日推薦情景 (Daily Scenarios):</strong></p>
            <div class="scenario-grid">
    `;
    
    scenarios.forEach(s => {
        html += `
            <div class="scenario-card" onclick="DOM.textInput.value = '${s.cantonese.replace(/'/g, "\\'")}'; DOM.textInput.focus();">
                <h3>${s.title}</h3>
                <p>${s.cantonese}</p>
            </div>
        `;
    });
    
    html += `
            </div>
            <p style="font-size: 0.8rem; color: var(--text-muted); margin-top: 10px;">(點擊卡片將對話填入輸入框 / Click to use in chat)</p>
        </div>
    `;
    
    msgDiv.innerHTML = html;
    DOM.chatContainer.appendChild(msgDiv);
    DOM.chatContainer.scrollTop = DOM.chatContainer.scrollHeight;
}

// Utility to fetch content from AI without the specific translation logic
async function fetchAIContent(prompt) {
    const apiKey = apiKeys[apiProvider];
    let content = '';

    if (apiProvider === 'gemini') {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.7 }
            })
        });
        const data = await response.json();
        if (data.error) throw new Error(data.error.message);
        content = data.candidates[0].content.parts[0].text;
    } else {
        const endpoint = apiProvider === 'github' 
            ? 'https://models.inference.ai.azure.com/chat/completions' 
            : 'https://api.openai.com/v1/chat/completions';
            
        const model = apiProvider === 'github' ? 'gpt-4o-mini' : 'gpt-3.5-turbo';
        
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: model,
                messages: [{ role: "user", content: prompt }],
                temperature: 0.7
            })
        });
        
        const data = await response.json();
        if (data.error) throw new Error(data.error.message);
        content = data.choices[0].message.content;
    }
    return content;
}

// Init
// speechSynthesis and other bindings are already declared

// ── Auto-hide Header on Scroll ──────────────────────────────────────────────
(function() {
    const header = document.querySelector('.header');
    const chatContainer = DOM.chatContainer;
    let lastScrollTop = 0;
    let hideTimer = null;

    function showHeader() {
        header.classList.remove('header--hidden');
        clearTimeout(hideTimer);
    }

    function hideHeader() {
        header.classList.add('header--hidden');
    }

    chatContainer.addEventListener('scroll', () => {
        const scrollTop = chatContainer.scrollTop;
        const delta = scrollTop - lastScrollTop;

        if (scrollTop < 10) {
            // Near top — always show
            showHeader();
        } else if (delta > 8) {
            // Scrolling down fast enough → hide
            hideHeader();
            // Auto-reveal after 3s of no scrolling
            clearTimeout(hideTimer);
            hideTimer = setTimeout(showHeader, 3000);
        } else if (delta < -5) {
            // Scrolling up → show
            showHeader();
        }

        lastScrollTop = scrollTop;
    }, { passive: true });

    // Tapping/touching anywhere on header area (when hidden) re-shows it
    document.addEventListener('touchstart', () => showHeader(), { passive: true });
})();

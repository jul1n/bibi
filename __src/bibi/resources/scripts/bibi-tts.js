/*!
 * Bibi read-aloud (text-to-speech) for houss.in.
 * Loaded on demand by bibi-enhancements.js the first time the reader taps the read-aloud button.
 * Uses the browser's own speech engine (Web Speech API): Edge's online "Natural"/"Multilingual"
 * voices, Apple's Premium/Enhanced voices, Android's Google or Samsung engine, etc.
 * No server and no third-party service.
 */
(function () {
  'use strict';
  if (window.BibiTTS || !('speechSynthesis' in window)) return;

  var synth = window.speechSynthesis;
  var RATE_KEY = 'bibi-tts-rate';
  var VOICE_KEY = 'bibi-tts-voice-';
  var POS_KEY_PREFIX = 'bibi-tts-pos:';
  var LAST_AUDIO_KEY = 'bibi-tts-last';
  var HL_NAME = 'bibi-tts';
  var MAX_CHARS = 260; // longer sentences are cut: some online voices stop after ~15 s

  // ---- UI strings (kept here so they load with the module) ------------------------------------
  var L = {
    fr: { title: 'Lecture à voix haute', play: 'Lire', pause: 'Pause', prev: 'Phrase précédente', next: 'Phrase suivante', nextVoice: 'Voix suivante', voice: 'Voix', speed: 'Vitesse', close: 'Fermer', noVoice: 'Aucune voix disponible pour la langue de ce livre sur cet appareil.', end: 'Fin du livre.', help: "Autres voix ?", helpTitle: "Les voix ne vous conviennent pas ?", helpBody: "Bibi utilise les voix installées sur le téléphone.\n\nOption 1 – Réglages d’Android\nParamètres → Système → Langues → Voix → Sortie de la synthèse vocale → ⚙ → Installer les données vocales → votre langue, puis choisissez une voix (Voix I, II, III…). Sur Samsung : Paramètres → Gestion globale → Synthèse vocale.\nFermez ensuite complètement le navigateur et rouvrez le livre.\n\nOption 2 – La lecture d’Edge\nOuvrez ce livre dans Microsoft Edge, puis menu ⋯ → « Lire à voix haute ». Edge utilise ses voix naturelles, mais sans le surlignage ni les pages qui tournent de Bibi. Si Edge ne lit pas le livre, revenez à l’option 1.", move: "Déplacer le lecteur", minimize: "Réduire", fullscreen: "Plein écran", restore: "Restaurer le lecteur", sleep: "Minuterie de veille", sleepShort: "Veille", sleepOff: "Veille : non", sleepChapter: "Fin du chapitre", sleepDone: "Minuterie de veille terminée.", resumeSpot: "Reprendre ici", tapToResume: "Appuyez sur ▶ pour reprendre l’écoute." },
    en: { title: 'Read aloud', play: 'Play', pause: 'Pause', prev: 'Previous sentence', next: 'Next sentence', nextVoice: 'Next voice', voice: 'Voice', speed: 'Speed', close: 'Close', noVoice: 'No voice available for this book’s language on this device.', end: 'End of the book.', help: "Other voices?", helpTitle: "Not happy with the voices?", helpBody: "Bibi uses the voices installed on your phone.\n\nOption 1 – Android settings\nSettings → System → Languages → Voice → Text-to-speech output → ⚙ → Install voice data → your language, then pick a voice (Voice I, II, III…). On Samsung: Settings → General management → Text-to-speech.\nThen fully close the browser and reopen the book.\n\nOption 2 – Edge’s Read aloud\nOpen this book in Microsoft Edge, then menu ⋯ → “Read aloud”. Edge uses its natural voices, without Bibi’s highlighting and page turning. If Edge does not read the book, go back to option 1.", move: "Move the player", minimize: "Minimize", fullscreen: "Full screen", restore: "Restore the player", sleep: "Sleep timer", sleepShort: "Sleep", sleepOff: "Sleep: off", sleepChapter: "End of chapter", sleepDone: "Sleep timer ended.", resumeSpot: "Resume spot", tapToResume: "Tap ▶ to resume listening." },
    zh: { title: '朗读', play: '播放', pause: '暂停', prev: '上一句', next: '下一句', nextVoice: '下一个声音', voice: '声音', speed: '语速', close: '关闭', noVoice: '此设备上没有适用于本书语言的声音。', end: '全书完。', help: "其他声音？", helpTitle: "对声音不满意？", helpBody: "Bibi 使用手机上已安装的声音。\n\n方案一：Android 设置\n设置 → 系统 → 语言 → 语音 → 文字转语音输出 → ⚙ → 安装语音数据 → 选择您的语言，然后选择一个声音。三星手机：设置 → 常规管理 → 文字转语音。\n然后完全关闭浏览器并重新打开本书。\n\n方案二：Edge 的大声朗读\n在 Microsoft Edge 中打开本书，然后点菜单 ⋯ →“大声朗读”。Edge 使用其自然声音，但没有 Bibi 的高亮和自动翻页。如果 Edge 无法朗读本书，请使用方案一。", move: "移动播放器", minimize: "最小化", fullscreen: "全屏", restore: "还原播放器", sleep: "睡眠定时", sleepShort: "定时", sleepOff: "定时：关", sleepChapter: "本章结束", sleepDone: "睡眠定时已结束。", resumeSpot: "回到上次位置", tapToResume: "点击 ▶ 继续朗读。" },
    es: { title: 'Leer en voz alta', play: 'Leer', pause: 'Pausa', prev: 'Frase anterior', next: 'Frase siguiente', nextVoice: 'Voz siguiente', voice: 'Voz', speed: 'Velocidad', close: 'Cerrar', noVoice: 'No hay ninguna voz para el idioma de este libro en este dispositivo.', end: 'Fin del libro.', help: "¿Otras voces?", helpTitle: "¿No te convencen las voces?", helpBody: "Bibi usa las voces instaladas en el teléfono.\n\nOpción 1 – Ajustes de Android\nAjustes → Sistema → Idiomas → Voz → Salida de texto a voz → ⚙ → Instalar datos de voz → tu idioma, y elige una voz (Voz I, II, III…). En Samsung: Ajustes → Administración general → Texto a voz.\nLuego cierra del todo el navegador y vuelve a abrir el libro.\n\nOpción 2 – La lectura de Edge\nAbre este libro en Microsoft Edge y luego menú ⋯ → «Leer en voz alta». Edge usa sus voces naturales, pero sin el resaltado ni el paso de página de Bibi. Si Edge no lee el libro, vuelve a la opción 1.", move: "Mover el reproductor", minimize: "Minimizar", fullscreen: "Pantalla completa", restore: "Restaurar el reproductor", sleep: "Temporizador", sleepShort: "Temporiz.", sleepOff: "Temporizador: no", sleepChapter: "Fin del capítulo", sleepDone: "Temporizador finalizado.", resumeSpot: "Reanudar punto", tapToResume: "Pulsa ▶ para reanudar la escucha." },
    hi: { title: 'ज़ोर से पढ़ें', play: 'चलाएँ', pause: 'रोकें', prev: 'पिछला वाक्य', next: 'अगला वाक्य', nextVoice: 'अगली आवाज़', voice: 'आवाज़', speed: 'गति', close: 'बंद करें', noVoice: 'इस डिवाइस पर इस किताब की भाषा के लिए कोई आवाज़ नहीं है।', end: 'किताब समाप्त।', help: "और आवाज़ें?", helpTitle: "आवाज़ें पसंद नहीं आईं?", helpBody: "Bibi फ़ोन में इंस्टॉल आवाज़ों का उपयोग करता है।\n\nविकल्प 1 – Android सेटिंग\nसेटिंग → सिस्टम → भाषाएँ → आवाज़ → टेक्स्ट-टू-स्पीच आउटपुट → ⚙ → आवाज़ डेटा इंस्टॉल करें → अपनी भाषा चुनें, फिर एक आवाज़ चुनें। Samsung पर: सेटिंग → सामान्य प्रबंधन → टेक्स्ट-टू-स्पीच।\nफिर ब्राउज़र पूरी तरह बंद करके किताब दोबारा खोलें।\n\nविकल्प 2 – Edge का ज़ोर से पढ़ें\nयह किताब Microsoft Edge में खोलें, फिर मेन्यू ⋯ → “ज़ोर से पढ़ें”। Edge अपनी प्राकृतिक आवाज़ें इस्तेमाल करता है, पर Bibi की हाइलाइट और पेज पलटने की सुविधा के बिना। अगर Edge किताब न पढ़े, तो विकल्प 1 अपनाएँ।", move: "प्लेयर खिसकाएँ", minimize: "छोटा करें", fullscreen: "पूर्ण स्क्रीन", restore: "प्लेयर वापस लाएँ", sleep: "स्लीप टाइमर", sleepShort: "टाइमर", sleepOff: "टाइमर: बंद", sleepChapter: "अध्याय का अंत", sleepDone: "स्लीप टाइमर समाप्त हुआ।", resumeSpot: "पिछले स्थान पर जाएँ", tapToResume: "सुनना जारी रखने के लिए ▶ दबाएँ।" },
    ar: { title: 'القراءة بصوت عالٍ', play: 'تشغيل', pause: 'إيقاف مؤقت', prev: 'الجملة السابقة', next: 'الجملة التالية', nextVoice: 'الصوت التالي', voice: 'الصوت', speed: 'السرعة', close: 'إغلاق', noVoice: 'لا يوجد صوت للغة هذا الكتاب على هذا الجهاز.', end: 'نهاية الكتاب.', help: "أصوات أخرى؟", helpTitle: "الأصوات لا تناسبك؟", helpBody: "يستخدم Bibi الأصوات المثبّتة على الهاتف.\n\nالخيار 1 – إعدادات Android\nالإعدادات ← النظام ← اللغات ← الصوت ← إخراج تحويل النص إلى كلام ← ⚙ ← تثبيت البيانات الصوتية ← لغتك، ثم اختر صوتًا. على Samsung: الإعدادات ← الإدارة العامة ← تحويل النص إلى كلام.\nثم أغلق المتصفح تمامًا وأعد فتح الكتاب.\n\nالخيار 2 – القراءة في Edge\nافتح هذا الكتاب في Microsoft Edge، ثم القائمة ⋯ ← «القراءة بصوت عالٍ». يستخدم Edge أصواته الطبيعية، لكن دون تظليل Bibi وتقليب الصفحات. إن لم يقرأ Edge الكتاب، فارجع إلى الخيار 1.", move: "تحريك المشغّل", minimize: "تصغير", fullscreen: "ملء الشاشة", restore: "استعادة المشغّل", sleep: "مؤقّت النوم", sleepShort: "المؤقّت", sleepOff: "المؤقّت: إيقاف", sleepChapter: "نهاية الفصل", sleepDone: "انتهى مؤقّت النوم.", resumeSpot: "استئناف الموضع", tapToResume: "اضغط على ▶ لاستئناف الاستماع." },
    pt: { title: 'Ler em voz alta', play: 'Ler', pause: 'Pausa', prev: 'Frase anterior', next: 'Próxima frase', nextVoice: 'Próxima voz', voice: 'Voz', speed: 'Velocidade', close: 'Fechar', noVoice: 'Nenhuma voz disponível para o idioma deste livro neste aparelho.', end: 'Fim do livro.', help: "Outras vozes?", helpTitle: "Não gostou das vozes?", helpBody: "O Bibi usa as vozes instaladas no telefone.\n\nOpção 1 – Configurações do Android\nConfigurações → Sistema → Idiomas → Voz → Saída de conversão de texto em voz → ⚙ → Instalar dados de voz → seu idioma, e escolha uma voz (Voz I, II, III…). No Samsung: Configurações → Gerenciamento geral → Conversão de texto em voz.\nDepois feche totalmente o navegador e reabra o livro.\n\nOpção 2 – A leitura do Edge\nAbra este livro no Microsoft Edge e depois menu ⋯ → “Ler em voz alta”. O Edge usa suas vozes naturais, mas sem o destaque e a virada de página do Bibi. Se o Edge não ler o livro, volte à opção 1.", move: "Mover o leitor", minimize: "Minimizar", fullscreen: "Tela cheia", restore: "Restaurar o leitor", sleep: "Temporizador", sleepShort: "Timer", sleepOff: "Temporizador: não", sleepChapter: "Fim do capítulo", sleepDone: "Temporizador encerrado.", resumeSpot: "Retomar ponto", tapToResume: "Toque em ▶ para retomar a audição." },
    ru: { title: 'Чтение вслух', play: 'Читать', pause: 'Пауза', prev: 'Предыдущая фраза', next: 'Следующая фраза', nextVoice: 'Следующий голос', voice: 'Голос', speed: 'Скорость', close: 'Закрыть', noVoice: 'На этом устройстве нет голоса для языка этой книги.', end: 'Конец книги.', help: "Другие голоса?", helpTitle: "Голоса не подходят?", helpBody: "Bibi использует голоса, установленные на телефоне.\n\nВариант 1 – настройки Android\nНастройки → Система → Языки → Голос → Синтез речи → ⚙ → Установить голосовые данные → ваш язык, затем выберите голос. На Samsung: Настройки → Общие настройки → Синтез речи.\nЗатем полностью закройте браузер и снова откройте книгу.\n\nВариант 2 – чтение вслух в Edge\nОткройте книгу в Microsoft Edge, затем меню ⋯ → «Читать вслух». Edge использует свои естественные голоса, но без подсветки и перелистывания Bibi. Если Edge не читает книгу, вернитесь к варианту 1.", move: "Переместить плеер", minimize: "Свернуть", fullscreen: "Во весь экран", restore: "Восстановить плеер", sleep: "Таймер сна", sleepShort: "Таймер", sleepOff: "Таймер: выкл", sleepChapter: "Конец главы", sleepDone: "Таймер сна сработал.", resumeSpot: "Вернуться к месту", tapToResume: "Нажмите ▶, чтобы продолжить прослушивание." },
    ja: { title: '読み上げ', play: '再生', pause: '一時停止', prev: '前の文', next: '次の文', nextVoice: '次の音声', voice: '音声', speed: '速度', close: '閉じる', noVoice: 'この端末には、この本の言語の音声がありません。', end: '本の終わりです。', help: "ほかの音声？", helpTitle: "音声が気に入りませんか？", helpBody: "Bibi はスマートフォンにインストールされた音声を使います。\n\n方法1 – Android の設定\n設定 → システム → 言語 → 音声 → テキスト読み上げの出力 → ⚙ → 音声データのインストール → 言語を選び、音声を選択します。Samsung の場合：設定 → 一般管理 → テキスト読み上げ。\nその後、ブラウザを完全に閉じて本を開き直してください。\n\n方法2 – Edge の音声読み上げ\nこの本を Microsoft Edge で開き、メニュー ⋯ →「音声で読み上げる」を選びます。Edge の自然な音声が使えますが、Bibi のハイライトやページめくりはありません。Edge で読み上げられない場合は方法1を使ってください。", move: "プレーヤーを移動", minimize: "最小化", fullscreen: "全画面", restore: "プレーヤーを元に戻す", sleep: "スリープタイマー", sleepShort: "タイマー", sleepOff: "タイマー：オフ", sleepChapter: "章の終わり", sleepDone: "スリープタイマーが終了しました。", resumeSpot: "前回の位置", tapToResume: "▶ を押して再生を再開してください。" },
    de: { title: 'Vorlesen', play: 'Abspielen', pause: 'Pause', prev: 'Vorheriger Satz', next: 'Nächster Satz', nextVoice: 'Nächste Stimme', voice: 'Stimme', speed: 'Tempo', close: 'Schließen', noVoice: 'Auf diesem Gerät gibt es keine Stimme für die Sprache dieses Buchs.', end: 'Ende des Buchs.', help: "Andere Stimmen?", helpTitle: "Gefallen dir die Stimmen nicht?", helpBody: "Bibi nutzt die auf dem Telefon installierten Stimmen.\n\nOption 1 – Android-Einstellungen\nEinstellungen → System → Sprachen → Stimme → Sprachausgabe → ⚙ → Sprachdaten installieren → deine Sprache, dann eine Stimme wählen (Stimme I, II, III…). Bei Samsung: Einstellungen → Allgemeine Verwaltung → Text-zu-Sprache.\nSchließe danach den Browser ganz und öffne das Buch erneut.\n\nOption 2 – Vorlesen in Edge\nÖffne dieses Buch in Microsoft Edge, dann Menü ⋯ → „Laut vorlesen“. Edge nutzt seine natürlichen Stimmen, aber ohne Bibis Hervorhebung und Umblättern. Liest Edge das Buch nicht, nimm Option 1.", move: "Player verschieben", minimize: "Minimieren", fullscreen: "Vollbild", restore: "Player wiederherstellen", sleep: "Schlaf-Timer", sleepShort: "Timer", sleepOff: "Timer: aus", sleepChapter: "Kapitelende", sleepDone: "Schlaf-Timer abgelaufen.", resumeSpot: "Letzte Stelle", tapToResume: "Tippe auf ▶, um weiterzuhören." },
    ko: { title: '소리 내어 읽기', play: '재생', pause: '일시 정지', prev: '이전 문장', next: '다음 문장', nextVoice: '다음 음성', voice: '음성', speed: '속도', close: '닫기', noVoice: '이 기기에는 이 책의 언어에 맞는 음성이 없습니다.', end: '책의 끝입니다.', help: "다른 음성?", helpTitle: "음성이 마음에 들지 않나요?", helpBody: "Bibi는 휴대폰에 설치된 음성을 사용합니다.\n\n방법 1 – Android 설정\n설정 → 시스템 → 언어 → 음성 → 텍스트 음성 변환 출력 → ⚙ → 음성 데이터 설치 → 언어를 고른 뒤 음성을 선택하세요. 삼성: 설정 → 일반 → 텍스트 음성 변환.\n그다음 브라우저를 완전히 닫고 책을 다시 여세요.\n\n방법 2 – Edge의 소리 내어 읽기\n이 책을 Microsoft Edge에서 열고 메뉴 ⋯ → '소리 내어 읽기'를 누르세요. Edge의 자연스러운 음성을 쓰지만 Bibi의 강조 표시와 페이지 넘김은 없습니다. Edge가 책을 읽지 못하면 방법 1을 쓰세요.", move: "플레이어 이동", minimize: "최소화", fullscreen: "전체 화면", restore: "플레이어 복원", sleep: "취침 타이머", sleepShort: "타이머", sleepOff: "타이머: 끔", sleepChapter: "챕터 끝", sleepDone: "취침 타이머가 종료되었습니다.", resumeSpot: "이전 위치", tapToResume: "▶ 버튼을 눌러 이어 들으세요." },
    it: { title: 'Lettura ad alta voce', play: 'Leggi', pause: 'Pausa', prev: 'Frase precedente', next: 'Frase successiva', nextVoice: 'Voce successiva', voice: 'Voce', speed: 'Velocità', close: 'Chiudi', noVoice: 'Nessuna voce disponibile per la lingua di questo libro su questo dispositivo.', end: 'Fine del libro.', help: "Altre voci?", helpTitle: "Le voci non ti convincono?", helpBody: "Bibi usa le voci installate sul telefono.\n\nOpzione 1 – Impostazioni di Android\nImpostazioni → Sistema → Lingue → Voce → Output sintesi vocale → ⚙ → Installa dati vocali → la tua lingua, poi scegli una voce (Voce I, II, III…). Su Samsung: Impostazioni → Gestione generale → Sintesi vocale.\nPoi chiudi del tutto il browser e riapri il libro.\n\nOpzione 2 – La lettura di Edge\nApri questo libro in Microsoft Edge, poi menu ⋯ → «Leggi ad alta voce». Edge usa le sue voci naturali, ma senza l’evidenziazione e il cambio pagina di Bibi. Se Edge non legge il libro, torna all’opzione 1.", move: "Sposta il lettore", minimize: "Riduci", fullscreen: "Schermo intero", restore: "Ripristina il lettore", sleep: "Timer spegnimento", sleepShort: "Timer", sleepOff: "Timer: off", sleepChapter: "Fine capitolo", sleepDone: "Timer di spegnimento terminato.", resumeSpot: "Riprendi punto", tapToResume: "Tocca ▶ per riprendere l’ascolto." }
  };
  var uiLang = 'fr';
  function tr(k) { var d = L[uiLang] || L.en; return d[k] || L.en[k] || k; }

  // ---- Voices ---------------------------------------------------------------------------------
  // Ranked by keywords, never by exact name: names differ between devices and versions.
  var REGION = { fr: 'fr-fr', en: 'en-us', es: 'es-es', pt: 'pt-br', de: 'de-de', it: 'it-it', zh: 'zh-cn', ja: 'ja-jp', ko: 'ko-kr', ru: 'ru-ru', hi: 'hi-in', ar: 'ar-sa' };
  var NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|pipe organ|organ|superstar|trinoids|whisper|wobble|zarvox)\b/i;
  var ROBOTIC = /\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|espeak)\b/i;

  function voiceScore(v, lang) {
    var n = ((v.name || '') + ' ' + (v.voiceURI || '')).toLowerCase();
    var vl = (v.lang || '').toLowerCase().replace('_', '-');
    var prim = vl.split('-')[0];
    var multi = /multilingual|multilingue/.test(n);
    if (prim !== lang && !multi) return -1;
    var s = 0;
    if (multi) s += prim === lang ? 60 : 10; // a voice from the book's language keeps a native accent
    if (/natural|naturel|neural/.test(n)) s += 50;
    if (/premium/.test(n)) s += 45;
    if (/enhanced|améliorée|amélioré|optimis|erweitert|mejorada|migliorata/.test(n)) s += 40;
    if (/network|online|en ligne/.test(n)) s += 15;
    if (/samsung/.test(n)) s += 20;
    if (v.localService === false) s += 5;
    if (prim === lang) s += 10;
    if (vl === REGION[lang]) s += 3;
    if (v.default) s += 2;
    if (NOVELTY.test(n)) s -= 100;
    if (ROBOTIC.test(n)) s -= 20;
    return s;
  }
  function rankedVoices(lang) {
    return synth.getVoices()
      .map(function (v) { return { v: v, s: voiceScore(v, lang) }; })
      .filter(function (x) { return x.s >= 0; })
      .sort(function (a, b) { return b.s - a.s || a.v.name.localeCompare(b.v.name); })
      .map(function (x) { return x.v; });
  }
  function waitForVoices() {
    return new Promise(function (resolve) {
      if (synth.getVoices().length) return resolve();
      var done = false;
      function finish() { if (!done) { done = true; resolve(); } }
      synth.addEventListener('voiceschanged', finish, { once: true });
      synth.getVoices();
      setTimeout(finish, 3000);
    });
  }
  function shortVoiceName(v) {
    return (v.name || '')
      .replace(/^(Microsoft|Google|Apple|Samsung)\s+/i, '')
      .replace(/\s*Online\s*\(Natural\)/i, ' (Natural)')
      .replace(/\s+-\s+[^-]+\([^)]*\)\s*$/, '')
      .trim() || v.name;
  }

  // ---- Text: sentences of each item, in reading order ----------------------------------------
  var BLOCK = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,dd,dt,td,th,figcaption,caption,pre,div,section,article,aside';
  var SKIP = 'script,style,rt,rp,noscript,template,[aria-hidden="true"],[hidden]';
  var HAS_WORD = /[\p{L}\p{N}]/u;

  function items() { return (window.R && R.Items) ? R.Items : []; }
  function hydrateItemIfNeeded(idx) {
    var item = items()[idx];
    if (item && item.Deferred && window.L && typeof L.hydrateSpread === 'function') {
      return L.hydrateSpread(item.Spread).then(function () { delete cache[idx]; }).catch(function () {});
    }
    return Promise.resolve();
  }

  function splitLong(text, start) {
    var out = [];
    while (text.length > MAX_CHARS) {
      var cut = -1;
      var m, re = /[,;:—–)]\s/g;
      while ((m = re.exec(text)) && m.index < MAX_CHARS) cut = m.index + 1;
      if (cut < MAX_CHARS / 3) cut = text.lastIndexOf(' ', MAX_CHARS);
      if (cut <= 0) cut = MAX_CHARS;
      out.push({ start: start, text: text.slice(0, cut) });
      var rest = text.slice(cut);
      var lead = rest.length - rest.replace(/^\s+/, '').length;
      start += cut + lead;
      text = rest.slice(lead);
    }
    if (text) out.push({ start: start, text: text });
    return out;
  }

  function sentencesOf(text, lang) {
    var parts = [];
    if (window.Intl && Intl.Segmenter) {
      try {
        var seg = new Intl.Segmenter(lang, { granularity: 'sentence' });
        for (var it = seg.segment(text)[Symbol.iterator](), r = it.next(); !r.done; r = it.next()) {
          parts.push({ start: r.value.index, text: r.value.segment });
        }
      } catch (e) { parts = []; }
    }
    if (!parts.length) {
      var re = /[^.!?…。！？]+[.!?…。！？]*["»”’)\]]*\s*/g, m;
      while ((m = re.exec(text))) { if (!m[0]) break; parts.push({ start: m.index, text: m[0] }); }
    }
    var out = [];
    parts.forEach(function (p) {
      var lead = p.text.length - p.text.replace(/^\s+/, '').length;
      var t = p.text.trim();
      if (!t || !HAS_WORD.test(t)) return;
      splitLong(t, p.start + lead).forEach(function (q) { out.push(q); });
    });
    return out;
  }

  var cache = {};
  function isCacheValid(entry) {
    if (!entry) return false;
    var groups = entry.groups;
    for (var i = 0; i < groups.length; i++) {
      var nodes = groups[i].nodes;
      for (var j = 0; j < nodes.length; j++) {
        var e = nodes[j];
        if (!e.node || !e.node.isConnected || e.node.nodeValue.length !== e.len) return false;
      }
    }
    return true;
  }
  function buildItem(idx, lang) {
    if (isCacheValid(cache[idx])) return cache[idx].list;
    var list = [];
    var item = items()[idx];
    var doc = null;
    try { doc = item && item.contentDocument; } catch (e) {}
    if (!doc || !doc.body) return list;
    // <br> elements are visited too: they become a space, so "I<br/>Dans lequel" is not read "IDans lequel".
    var walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) return n.localName === 'br' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var p = n.parentElement;
        if (!p || p.closest(SKIP)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var groups = [], cur = null, n;
    while ((n = walker.nextNode())) {
      if (n.nodeType === 1) {
        if (cur && cur.block === (n.closest(BLOCK) || doc.body) && !/\s$/.test(cur.text)) cur.text += ' ';
        continue;
      }
      var blk = n.parentElement.closest(BLOCK) || doc.body;
      if (!cur || cur.block !== blk) { cur = { block: blk, nodes: [], text: '' }; groups.push(cur); }
      cur.nodes.push({ node: n, start: cur.text.length, len: n.nodeValue.length });
      cur.text += n.nodeValue;
    }
    groups.forEach(function (g) {
      sentencesOf(g.text, lang).forEach(function (s) {
        list.push({ item: idx, group: g, start: s.start, end: s.start + s.text.length, text: s.text.replace(/\s+/g, ' ') });
      });
    });
    cache[idx] = { list: list, groups: groups };
    return list;
  }

  function rangeOf(s) {
    var g = s.group, doc = g.block.ownerDocument, range = doc.createRange(), started = false;
    for (var i = 0; i < g.nodes.length; i++) {
      var e = g.nodes[i];
      if (!e.node || !e.node.isConnected) return null;
      var len = e.node.nodeValue.length;
      if (!started && s.start < e.start + len) { range.setStart(e.node, Math.max(0, s.start - e.start)); started = true; }
      if (started && s.end <= e.start + len) { range.setEnd(e.node, Math.min(len, s.end - e.start)); return range; }
    }
    if (started) { var last = g.nodes[g.nodes.length - 1]; range.setEnd(last.node, last.node.nodeValue.length); return range; }
    return null;
  }

  // ---- Highlight and page following -----------------------------------------------------------
  var hlDoc = null;
  function clearHighlight() {
    try { if (hlDoc && hlDoc.defaultView && hlDoc.defaultView.CSS.highlights) hlDoc.defaultView.CSS.highlights.delete(HL_NAME); } catch (e) {}
    hlDoc = null;
  }
  function highlight(range) {
    clearHighlight();
    if (!range) return;
    var doc = range.startContainer.ownerDocument, win = doc.defaultView;
    try {
      if (!win || !win.CSS || !win.CSS.highlights || typeof win.Highlight !== 'function') return;
      if (!doc.getElementById('bibi-tts-style')) {
        var st = doc.createElement('style');
        st.id = 'bibi-tts-style';
        st.textContent = '::highlight(' + HL_NAME + '){background-color:rgba(255,196,0,.38);color:inherit;}';
        (doc.head || doc.documentElement).appendChild(st);
      }
      win.CSS.highlights.set(HL_NAME, new win.Highlight(range));
      hlDoc = doc;
    } catch (e) {}
  }

  // Position of a range in the main window (items can be scaled by Bibi).
  function rectInMain(range, idx) {
    var item = items()[idx];
    if (!item || !range) return null;
    var rects = range.getClientRects();
    var r = rects.length ? rects[0] : range.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return null;
    var fr = item.getBoundingClientRect();
    var scale = item.offsetWidth ? fr.width / item.offsetWidth : 1;
    return { x: fr.left + r.left * scale, y: fr.top + r.top * scale, w: r.width * scale, h: r.height * scale };
  }
  function isVisible(p) {
    if (!p) return true;
    var cx = p.x + Math.min(p.w, 12) / 2, cy = p.y + Math.min(p.h, 12) / 2;
    return cx >= 0 && cx <= window.innerWidth && cy >= 0 && cy <= window.innerHeight;
  }
  function pageAt(p, idx) {
    var item = items()[idx];
    if (!item || !item.Pages || !p) return null;
    var best = null, bestD = Infinity, cx = p.x + 1, cy = p.y + 1;
    for (var i = 0; i < item.Pages.length; i++) {
      var r = item.Pages[i].getBoundingClientRect();
      var dx = cx < r.left ? r.left - cx : (cx > r.right ? cx - r.right : 0);
      var dy = cy < r.top ? r.top - cy : (cy > r.bottom ? cy - r.bottom : 0);
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = item.Pages[i]; if (!d) break; }
    }
    return best;
  }
  function currentPages() {
    try { return (R.Current && R.Current.Pages) ? R.Current.Pages : []; } catch (e) { return []; }
  }
  // Is the sentence on a page Bibi is showing? (Neighbouring pages keep on-screen coordinates
  // while hidden, so geometry alone is not enough.)
  function onScreen(s, range) {
    var p = rectInMain(range, s.item);
    if (!p) return null;
    var page = pageAt(p, s.item), shown = currentPages();
    if (page && shown.length) return shown.indexOf(page) !== -1;
    return isVisible(p);
  }
  function follow(s, range) {
    var p = rectInMain(range, s.item);
    if (!p || !window.Bibi || typeof Bibi.focusOn !== 'function') return;
    var page = pageAt(p, s.item), shown = currentPages();
    var visible = (page && shown.length) ? shown.indexOf(page) !== -1 : isVisible(p);
    if (visible) return;
    var dest = page ? { Page: page } : { Element: s.group.block };
    try { Bibi.focusOn({ Destination: dest, Duration: 0 }); } catch (e) {}
  }

  // Sentence the reader is looking at: the first one on a page Bibi is showing.
  function firstVisible(lang) {
    var list = items(), shown = currentPages(), startIdx = 0;
    if (shown[0] && shown[0].Item) startIdx = Math.max(0, list.indexOf(shown[0].Item));
    for (var i = startIdx; i < list.length && i <= startIdx + 2; i++) {
      var sents = buildItem(i, lang);
      for (var j = 0; j < sents.length; j++) {
        if (onScreen(sents[j], rangeOf(sents[j]))) return { item: i, index: j };
      }
    }
    return { item: startIdx, index: 0 };
  }

  // ---- Playback -------------------------------------------------------------------------------
  var DEFAULT_RATE = 1.3;
  var state = { lang: 'fr', voices: [], voice: null, rate: DEFAULT_RATE, pos: null, savedSpot: null, playing: false, token: 0, previewOnly: false, sleepMode: '', sleepUntil: 0, sleepChapter: -1 };
  var sleepInterval = null;
  var wakeLock = null;
  var bookMeta = { title: '', author: '', cover: '' };

  function currentBookId() {
    if (opts && typeof opts.bookId === 'string' && opts.bookId) return opts.bookId;
    try { return new URLSearchParams(location.search).get('book') || ''; } catch (e) { return ''; }
  }
  function approxProgressPct() {
    var list = items();
    if (!state.pos || !list.length) return 0;
    var sents = buildItem(state.pos.item, state.lang);
    var frac = sents.length ? (state.pos.index + 0.5) / sents.length : 0;
    return Math.max(1, Math.min(99, Math.round(((state.pos.item + frac) / list.length) * 100)));
  }
  function saveAudioPos() {
    var id = currentBookId();
    if (!id || !state.pos) return;
    var s = current();
    if (!s) return;
    var snippet = (s.text || '').trim().slice(0, 120);
    var pct = approxProgressPct();
    var now = Date.now();
    try {
      localStorage.setItem(POS_KEY_PREFIX + id, JSON.stringify({
        item: state.pos.item,
        index: state.pos.index,
        text: snippet,
        pct: pct,
        ts: now
      }));
      localStorage.setItem(LAST_AUDIO_KEY, JSON.stringify({
        book: id,
        title: bookMeta.title || document.title.replace(/\s*\|\s*houss\.in\s*$/, ''),
        author: bookMeta.author || '',
        cover: (bookMeta.cover && !/^blob:/i.test(bookMeta.cover)) ? bookMeta.cover : '',
        item: state.pos.item,
        index: state.pos.index,
        text: snippet,
        pct: pct,
        ts: now
      }));
    } catch (e) {}
  }
  function clearAudioPos() {
    var id = currentBookId();
    if (!id) return;
    try {
      localStorage.removeItem(POS_KEY_PREFIX + id);
      var raw = localStorage.getItem(LAST_AUDIO_KEY);
      if (raw) {
        var last = JSON.parse(raw);
        if (last && last.book === id) localStorage.removeItem(LAST_AUDIO_KEY);
      }
    } catch (e) {}
  }
  function loadSavedPos(id) {
    if (!id) return null;
    try {
      var raw = localStorage.getItem(POS_KEY_PREFIX + id);
      if (!raw) return null;
      var p = JSON.parse(raw);
      if (p && typeof p.item === 'number' && typeof p.index === 'number' && p.item >= 0 && p.index >= 0) return p;
    } catch (e) {}
    return null;
  }
  function resolveSavedPos(saved, lang) {
    if (!saved) return null;
    var all = items();
    if (!all.length || saved.item < 0 || saved.item >= all.length) return null;
    var sents = buildItem(saved.item, lang);
    if (!sents.length) return null;
    var norm = function (str) { return String(str || '').replace(/\s+/g, ' ').trim().slice(0, 36).toLowerCase(); };
    var want = norm(saved.text);
    if (saved.index < sents.length && (!want || norm(sents[saved.index].text) === want)) {
      return { item: saved.item, index: saved.index, text: saved.text || sents[saved.index].text };
    }
    if (want) {
      for (var i = 0; i < sents.length; i++) {
        if (norm(sents[i].text) === want || sents[i].text.toLowerCase().indexOf(want.slice(0, 24)) !== -1) {
          return { item: saved.item, index: i, text: saved.text || sents[i].text };
        }
      }
    }
    var clamped = Math.max(0, Math.min(sents.length - 1, saved.index));
    return { item: saved.item, index: clamped, text: saved.text || sents[clamped].text };
  }
  function updateResumeBtn() {
    if (!ui.resumeBtn) return;
    if (state.savedSpot) {
      ui.resumeBtn.hidden = false;
      var snip = state.savedSpot.text ? ' — « ' + String(state.savedSpot.text).slice(0, 60) + ' »' : '';
      ui.resumeBtn.title = tr('resumeSpot') + snip;
    } else {
      ui.resumeBtn.hidden = true;
    }
  }
  function jumpToSavedSpot() {
    if (!state.savedSpot) return;
    var target = { item: state.savedSpot.item, index: state.savedSpot.index };
    state.savedSpot = null;
    updateResumeBtn();
    state.pos = target;
    var s = current();
    var r = s && rangeOf(s);
    highlight(r);
    if (s) {
      follow(s, r);
      if (ui.line) ui.line.textContent = s.text;
    }
    saveAudioPos();
    if (state.voices.length) play();
  }

  function clearSleepTimer(resetUi) {
    if (sleepInterval) { clearInterval(sleepInterval); sleepInterval = null; }
    state.sleepMode = '';
    state.sleepUntil = 0;
    state.sleepChapter = -1;
    if (resetUi && ui.sleepSel) ui.sleepSel.value = '';
    updateSleepBadge();
  }
  function updateSleepBadge() {
    var active = false;
    var shortTxt = '';
    if (state.sleepMode === 'chapter') {
      active = true;
      shortTxt = 'Ch.';
      if (ui.sleepBadge) {
        ui.sleepBadge.textContent = '🌙 ' + tr('sleepChapter');
        ui.sleepBadge.hidden = false;
      }
    } else if (state.sleepMode === 'minutes' && state.sleepUntil > 0) {
      active = true;
      var rem = Math.max(0, Math.ceil((state.sleepUntil - Date.now()) / 1000));
      var mm = Math.floor(rem / 60);
      var ss = rem % 60;
      shortTxt = mm + ':' + (ss < 10 ? '0' : '') + ss;
      if (ui.sleepBadge) {
        ui.sleepBadge.textContent = '🌙 ' + shortTxt;
        ui.sleepBadge.hidden = false;
      }
    } else if (ui.sleepBadge) {
      ui.sleepBadge.textContent = '';
      ui.sleepBadge.hidden = true;
    }
    if (ui.sleepTile) ui.sleepTile.classList.toggle('tts-tile-active', active);
    if (ui.sleepVal) {
      if (active) ui.sleepVal.textContent = shortTxt;
      else ui.sleepVal.innerHTML = TTS_SVG.sleep;
    }
  }
  function triggerSleepStop() {
    clearSleepTimer(true);
    pause();
    status(tr('sleepDone'));
  }
  function setSleepTimer(val) {
    clearSleepTimer(false);
    if (!val) return;
    if (val === 'chapter') {
      state.sleepMode = 'chapter';
      state.sleepChapter = state.pos ? state.pos.item : -1;
      updateSleepBadge();
      return;
    }
    var mins = parseInt(val, 10);
    if (!mins || mins <= 0) return;
    state.sleepMode = 'minutes';
    state.sleepUntil = Date.now() + mins * 60000;
    updateSleepBadge();
    sleepInterval = setInterval(function () {
      if (state.sleepMode !== 'minutes') return;
      if (Date.now() >= state.sleepUntil) { triggerSleepStop(); return; }
      updateSleepBadge();
    }, 1000);
  }

  function lockScreen(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock) {
        navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; l.addEventListener('release', function () { wakeLock = null; }); }).catch(function () {});
      } else if (!on && wakeLock) { wakeLock.release().catch(function () {}); wakeLock = null; }
    } catch (e) {}
  }

  function current() {
    if (!state.pos) return null;
    var list = buildItem(state.pos.item, state.lang);
    return list[state.pos.index] || null;
  }
  // Moves the position by +1/-1 sentence, crossing items; false at the ends of the book.
  function step(dir) {
    var pos = state.pos, n = items().length;
    var list = buildItem(pos.item, state.lang);
    var idx = pos.index + dir, item = pos.item;
    while (idx < 0 || idx >= list.length) {
      item += dir;
      if (item < 0 || item >= n) return false;
      var targetItem = items()[item];
      if (targetItem && targetItem.Deferred) {
        state.pos = { item: item, index: dir > 0 ? 0 : -1 };
        return true;
      }
      list = buildItem(item, state.lang);
      idx = dir > 0 ? 0 : list.length - 1;
    }
    state.pos = { item: item, index: idx };
    return true;
  }

  function speakCurrent() {
    var curItem = state.pos ? items()[state.pos.item] : null;
    if (curItem && curItem.Deferred) {
      var waitToken = ++state.token;
      var wantEnd = state.pos.index < 0;
      hydrateItemIfNeeded(state.pos.item).then(function () {
        if (waitToken !== state.token || !state.playing || !state.pos) return;
        var list = buildItem(state.pos.item, state.lang);
        state.pos.index = wantEnd ? Math.max(0, list.length - 1) : 0;
        speakCurrent();
      });
      return;
    }
    var s = current();
    if (!s) { if (step(1)) return speakCurrent(); return finished(); }
    var token = ++state.token;
    var range = rangeOf(s);
    highlight(range);
    follow(s, range);
    if (ui.line) ui.line.textContent = s.text;
    saveAudioPos();
    var u = new SpeechSynthesisUtterance(s.text);
    if (state.voice) { u.voice = state.voice; u.lang = state.voice.lang; } else { u.lang = state.lang; }
    u.rate = state.rate;
    u.onend = function () {
      if (token !== state.token || !state.playing) return;
      if (state.previewOnly) { state.previewOnly = false; return setPlaying(false); }
      var prevItem = state.pos ? state.pos.item : -1;
      if (state.sleepMode === 'minutes' && state.sleepUntil > 0 && Date.now() >= state.sleepUntil) {
        return triggerSleepStop();
      }
      if (step(1)) {
        if (state.sleepMode === 'chapter') {
          var targetItem = state.sleepChapter >= 0 ? state.sleepChapter : prevItem;
          if (state.pos && state.pos.item !== targetItem) return triggerSleepStop();
        }
        speakCurrent();
      } else {
        finished();
      }
    };
    u.onerror = function (e) {
      if (token !== state.token) return;
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      if (e && e.error === 'not-allowed') {
        setPlaying(false);
        status(tr('tapToResume'));
        return;
      }
      if (state.playing && step(1)) setTimeout(speakCurrent, 50); else setPlaying(false);
    };
    synth.speak(u);
  }
  function stopSpeech() { state.token++; synth.cancel(); }
  function finished() { state.pos = null; setPlaying(false); clearHighlight(); clearAudioPos(); status(tr('end')); }

  var TTS_SVG = {
    prev: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M6 6h2.2v12H6zm3.5 6 9.5 6V6z"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M15.8 6H18v12h-2.2zM5 18l9.5-6L5 6z"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M7 5.5h3.5v13H7zm6.5 0H17v13h-3.5z"/></svg>',
    sleep: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
    voice: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    book: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16.5H6.5A2.5 2.5 0 0 0 4 22V5.5z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/></svg>',
    help: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 4.8.9c0 1.6-2.3 2-2.3 3.3M12 17h.01"/></svg>'
  };

  function formatRateLabel(r) {
    var dec = (uiLang === 'en' || uiLang === 'zh' || uiLang === 'ja' || uiLang === 'ko' || uiLang === 'hi') ? '.' : ',';
    return String(r).replace('.', dec) + '×';
  }

  function setPlaying(on) {
    state.playing = on;
    lockScreen(on);
    if (ui.play) {
      ui.play.innerHTML = on ? TTS_SVG.pause : TTS_SVG.play;
      ui.play.setAttribute('aria-label', on ? tr('pause') : tr('play'));
      ui.play.title = ui.play.getAttribute('aria-label');
    }
    if (navigator.mediaSession) { try { navigator.mediaSession.playbackState = on ? 'playing' : 'paused'; } catch (e) {} }
  }
  // Pause = cancel and restart the sentence later: speechSynthesis.pause() is unreliable on Android.
  function play() {
    if (!state.pos) state.pos = firstVisible(state.lang);
    status('');
    state.previewOnly = false;
    stopSpeech();
    setPlaying(true);
    speakCurrent();
  }
  function pause() { saveAudioPos(); setPlaying(false); stopSpeech(); }
  function toggle() { state.playing ? pause() : play(); }
  function jump(dir) {
    if (!state.pos) state.pos = firstVisible(state.lang);
    if (!step(dir)) return;
    if (state.playing) { stopSpeech(); speakCurrent(); }
    else {
      var s = current();
      var r = s && rangeOf(s);
      highlight(r);
      if (s) {
        follow(s, r);
        if (ui.line) ui.line.textContent = s.text;
      }
      saveAudioPos();
    }
  }

  // ---- Voice choice -----------------------------------------------------------------------------
  function setVoice(v, preview) {
    state.voice = v || null;
    try { if (v) localStorage.setItem(VOICE_KEY + state.lang, v.voiceURI || v.name); } catch (e) {}
    if (ui.voiceSel && v) ui.voiceSel.value = String(state.voices.indexOf(v));
    if (ui.voiceLbl) {
      var shortN = v ? shortVoiceName(v).replace(/\s*\([^)]*\)\s*/g, '').trim() : '';
      ui.voiceLbl.textContent = shortN || tr('voice');
    }
    if (ui.voiceTile) {
      ui.voiceTile.title = v ? (tr('voice') + ' : ' + shortVoiceName(v)) : tr('voice');
    }
    if (!preview) return;
    // Hear the new voice right away on the current sentence.
    if (!state.pos) state.pos = firstVisible(state.lang);
    stopSpeech();
    if (!state.playing) { state.previewOnly = true; setPlaying(true); }
    speakCurrent();
  }

  // ---- Panel ------------------------------------------------------------------------------------
  var ui = {};
  function status(msg) { if (ui.status) { ui.status.textContent = msg || ''; ui.status.hidden = !msg; } }

  function injectStyle() {
    if (document.getElementById('bibi-tts-panel-style')) return;
    var st = document.createElement('style');
    st.id = 'bibi-tts-panel-style';
    st.textContent =
      '#bibi-tts-panel{position:fixed;left:0;right:0;margin:0 auto;width:max-content;bottom:calc(64px + env(safe-area-inset-bottom,0px));z-index:99990;box-sizing:border-box;' +
      'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;max-width:calc(100vw - 16px);padding:7px 9px;' +
      'background:var(--bibi-surface,#1e1c19);background:color-mix(in srgb,var(--bibi-surface,#1e1c19) 78%,transparent);backdrop-filter:blur(10px);' +
      'color:var(--bibi-text,#e6dfd3);border:1px solid var(--bibi-border,#302c26);border-radius:14px;' +
      'box-shadow:0 6px 24px rgba(0,0,0,.3);font:14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
      '#bibi-tts-panel svg{display:block;flex:0 0 auto}' +
      '#bibi-tts-panel button{font:inherit;color:inherit;background:var(--bibi-surface,#1e1c19);border:1px solid var(--bibi-border,#302c26);border-radius:9px;min-height:36px;padding:0 9px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}' +
      '#bibi-tts-panel .tts-icon{min-width:36px;padding:0;font-size:16px}' +
      '#bibi-tts-panel .tts-play{background:var(--bibi-accent,#c97b63);border-color:var(--bibi-accent,#c97b63);color:var(--bibi-on-accent,#fff)}' +
      '#bibi-tts-panel button:focus-visible,#bibi-tts-panel .tts-tile:focus-within{outline:2px solid var(--bibi-accent,#c97b63);outline-offset:2px}' +
      '#bibi-tts-panel .tts-grip{cursor:grab;touch-action:none;min-width:30px;padding:0 4px;font-size:16px;letter-spacing:-2px;border-style:dashed}' +
      '#bibi-tts-panel.tts-dragging .tts-grip{cursor:grabbing}' +
      '#bibi-tts-panel.tts-moved{margin:0;right:auto;bottom:auto}' +
      '#bibi-tts-panel[hidden]{display:none!important}' +
      '#bibi-tts-panel .tts-top-bar,#bibi-tts-panel .tts-transport,#bibi-tts-panel .tts-utils{display:contents}' +
      '#bibi-tts-panel .tts-close{order:10}' +
      '#bibi-tts-panel .tts-status{flex-basis:100%;text-align:center;color:var(--bibi-muted,#9e9589);font-size:13px;order:20}' +
      '#bibi-tts-panel .tts-sleep-badge{font-size:12px;font-variant-numeric:tabular-nums;padding:2px 8px;border-radius:999px;background:var(--bibi-accent,#c97b63);color:var(--bibi-on-accent,#fff);font-weight:600}' +
      '#bibi-tts-panel .tts-sleep-badge[hidden],#bibi-tts-panel .tts-resume-spot[hidden]{display:none!important}' +
      '#bibi-tts-panel .tts-art,#bibi-tts-panel .tts-bg,#bibi-tts-panel .tts-restore{display:none}' +
      // Audible-style compact utility tiles (speed, sleep, voice/lang)
      '#bibi-tts-panel .tts-tile{position:relative;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:38px;min-height:36px;padding:0 8px;border-radius:9px;border:1px solid var(--bibi-border,#302c26);background:var(--bibi-surface,#1e1c19);color:inherit;cursor:pointer;overflow:hidden;box-sizing:border-box}' +
      '#bibi-tts-panel .tts-tile.tts-tile-active{border-color:var(--bibi-accent,#c97b63);color:var(--bibi-accent,#c97b63)}' +
      '#bibi-tts-panel .tts-tile-val{font-size:13px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1;display:inline-flex;align-items:center;justify-content:center;pointer-events:none}' +
      '#bibi-tts-panel .tts-tile-lbl{display:none;font-size:11px;line-height:1.15;opacity:.75;max-width:86px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}' +
      '#bibi-tts-panel .tts-tile-select{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:16px;border:0}' +
      '#bibi-tts-panel .tts-tile-select option{color:#111;background:#fff}' +
      '#bibi-tts-panel .tts-tile-select:disabled{cursor:default}' +
      // Minimized: compact floating audio widget (handle, prev/play/next, sleep badge and restore).
      '#bibi-tts-panel.tts-mode-mini .tts-utils,#bibi-tts-panel.tts-mode-mini .tts-close,#bibi-tts-panel.tts-mode-mini .tts-resume-spot,#bibi-tts-panel.tts-mode-mini .tts-status{display:none}' +
      '#bibi-tts-panel.tts-mode-mini .tts-restore{display:inline-flex;order:8}' +
      // Full screen: Audible-inspired audiobook player (✕ top-left, cover & quote, 3 centered buttons, discreet bottom dock).
      'html.bibi-tts-full-open #bibi-spinner,html.bibi-tts-full-open #bibi-poweredby{visibility:hidden!important}' +
      '#bibi-tts-panel.tts-mode-full{z-index:2147482900;inset:0!important;width:auto!important;max-width:none;margin:0;border:0;border-radius:0;' +
      'padding:max(14px,env(safe-area-inset-top)) 20px max(18px,env(safe-area-inset-bottom));' +
      'flex-direction:column;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:14px;overflow-y:auto;isolation:isolate;background:#0d0c0b;color:#fff;backdrop-filter:none}' +
      '#bibi-tts-panel.tts-mode-full .tts-grip,#bibi-tts-panel.tts-mode-full .tts-mini,#bibi-tts-panel.tts-mode-full .tts-full-btn{display:none}' +
      '#bibi-tts-panel.tts-mode-full .tts-bg{display:block;position:fixed;inset:-40px;z-index:-1;background:center/cover no-repeat;filter:blur(34px) brightness(.34) saturate(1.15);transform:scale(1.12)}' +
      '#bibi-tts-panel.tts-mode-full .tts-top-bar{display:flex;align-items:center;justify-content:space-between;width:100%;flex:0 0 auto;direction:ltr}' +
      '#bibi-tts-panel.tts-mode-full .tts-close{order:0;width:44px;height:44px;border-radius:999px;background:rgba(255,255,255,.1);border:0;color:#fff}' +
      '#bibi-tts-panel.tts-mode-full .tts-restore{display:inline-flex;order:2;width:44px;height:44px;border-radius:999px;background:rgba(255,255,255,.1);border:0;color:#fff}' +
      '#bibi-tts-panel.tts-mode-full .tts-close:hover,#bibi-tts-panel.tts-mode-full .tts-restore:hover{background:rgba(255,255,255,.2)}' +
      '#bibi-tts-panel.tts-mode-full .tts-art{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;width:100%;max-width:520px;text-align:center;flex:1 1 auto;min-height:0}' +
      '#bibi-tts-panel .tts-cover{max-width:min(74vw,300px);max-height:42vh;max-height:42dvh;border-radius:12px;box-shadow:0 16px 46px rgba(0,0,0,.62)}' +
      '#bibi-tts-panel .tts-book{font-size:19px;font-weight:700;max-width:520px;line-height:1.25}' +
      '#bibi-tts-panel .tts-author{font-size:14px;opacity:.74;margin-top:-4px}' +
      '#bibi-tts-panel .tts-line{font-size:15px;line-height:1.5;max-width:520px;min-height:3em;opacity:.88;font-family:Georgia,serif;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}' +
      // Centered 3 primary playback buttons with generous spacing
      '#bibi-tts-panel.tts-mode-full .tts-transport{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:28px;width:100%;max-width:420px;padding:8px 0;flex:0 0 auto;direction:ltr}' +
      '#bibi-tts-panel.tts-mode-full .tts-prev,#bibi-tts-panel.tts-mode-full .tts-next{width:56px;height:56px;border-radius:999px;background:rgba(255,255,255,.1);border:0;color:#fff}' +
      '#bibi-tts-panel.tts-mode-full .tts-prev:hover,#bibi-tts-panel.tts-mode-full .tts-next:hover{background:rgba(255,255,255,.2)}' +
      '#bibi-tts-panel.tts-mode-full .tts-prev svg,#bibi-tts-panel.tts-mode-full .tts-next svg{width:26px;height:26px}' +
      '#bibi-tts-panel.tts-mode-full .tts-play{width:78px;height:78px;border-radius:999px;border:0;background:var(--bibi-accent,#c97b63);color:var(--bibi-on-accent,#fff);box-shadow:0 10px 28px rgba(0,0,0,.42)}' +
      '#bibi-tts-panel.tts-mode-full .tts-play svg{width:34px;height:34px}' +
      '#bibi-tts-panel.tts-mode-full .tts-resume-spot{flex-basis:100%;max-width:220px;margin:2px auto 0;border-radius:999px;background:rgba(255,255,255,.12);border:0;color:#fff;font-size:13px}' +
      // Discreet Audible-style bottom dock
      '#bibi-tts-panel.tts-mode-full .tts-utils{display:flex;align-items:center;justify-content:space-around;gap:8px;width:100%;max-width:440px;padding-top:12px;border-top:1px solid rgba(255,255,255,.12);flex:0 0 auto}' +
      '#bibi-tts-panel.tts-mode-full .tts-tile{flex:1 1 0;min-height:54px;padding:6px 4px;border:0;border-radius:10px;background:transparent;color:rgba(255,255,255,.9)}' +
      '#bibi-tts-panel.tts-mode-full .tts-tile:hover{background:rgba(255,255,255,.08)}' +
      '#bibi-tts-panel.tts-mode-full .tts-tile.tts-tile-active{color:var(--bibi-accent,#e89a82)}' +
      '#bibi-tts-panel.tts-mode-full .tts-tile-val{font-size:16px;min-height:22px}' +
      '#bibi-tts-panel.tts-mode-full .tts-tile-lbl{display:block;color:rgba(255,255,255,.68)}' +
      '#bibi-tts-panel.tts-mode-full .tts-help{flex:0 0 auto;min-width:44px;min-height:54px;border:0;background:transparent;color:rgba(255,255,255,.72);padding:0}' +
      '#bibi-tts-panel.tts-mode-full .tts-status{color:rgba(255,255,255,.8);flex-basis:auto;margin-top:-6px}' +
      '#bibi-tts-panel .tts-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}';
    document.head.appendChild(st);
  }

  function button(cls, label, htmlOrText, onClick, isHtml) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    if (isHtml) b.innerHTML = htmlOrText;
    else b.textContent = htmlOrText;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }

  function makeSelectTile(cls, label, initialValHtml, captionText, isHtmlVal) {
    var wrap = document.createElement('div');
    wrap.className = 'tts-tile ' + cls;
    wrap.title = label;
    var val = document.createElement('span');
    val.className = 'tts-tile-val';
    if (isHtmlVal) val.innerHTML = initialValHtml;
    else val.textContent = initialValHtml;
    var lbl = document.createElement('span');
    lbl.className = 'tts-tile-lbl';
    lbl.textContent = captionText;
    var sel = document.createElement('select');
    sel.className = 'tts-tile-select';
    sel.setAttribute('aria-label', label);
    wrap.appendChild(val);
    wrap.appendChild(lbl);
    wrap.appendChild(sel);
    return { wrap: wrap, val: val, lbl: lbl, sel: sel };
  }

  function buildPanel() {
    injectStyle();
    var p = document.createElement('div');
    p.id = 'bibi-tts-panel';
    p.setAttribute('role', 'region');
    p.setAttribute('aria-label', tr('title'));
    p.dir = uiLang === 'ar' ? 'rtl' : 'ltr';
    ['pointerdown', 'mousedown', 'touchstart', 'touchend', 'click', 'keydown'].forEach(function (ev) {
      p.addEventListener(ev, function (e) { e.stopPropagation(); }, ev.indexOf('touch') === 0 ? { passive: true } : false);
    });

    ui.close = button('tts-icon tts-close', tr('close'), TTS_SVG.close, close, true);
    ui.restore = button('tts-icon tts-restore', tr('restore'), TTS_SVG.book, function () { setMode('normal'); }, true);
    ui.sleepBadge = document.createElement('span');
    ui.sleepBadge.className = 'tts-sleep-badge';
    ui.sleepBadge.setAttribute('aria-live', 'off');
    ui.sleepBadge.hidden = true;

    var topBar = document.createElement('div');
    topBar.className = 'tts-top-bar';
    topBar.appendChild(ui.close);
    topBar.appendChild(ui.sleepBadge);
    topBar.appendChild(ui.restore);

    ui.bg = document.createElement('div');
    ui.bg.className = 'tts-bg';
    ui.bg.setAttribute('aria-hidden', 'true');
    ui.art = document.createElement('div');
    ui.art.className = 'tts-art';
    ui.cover = document.createElement('img');
    ui.cover.className = 'tts-cover';
    ui.cover.alt = '';
    ui.book = document.createElement('div');
    ui.book.className = 'tts-book';
    ui.author = document.createElement('div');
    ui.author.className = 'tts-author';
    ui.line = document.createElement('div');
    ui.line.className = 'tts-line';
    ui.line.setAttribute('aria-hidden', 'true'); // the text is already in the book; avoids double reading by screen readers
    [ui.cover, ui.book, ui.author, ui.line].forEach(function (el) { ui.art.appendChild(el); });
    fillBookInfo();

    ui.grip = button('tts-grip', tr('move'), '⠿', function () {});
    setupDrag(ui.grip);
    ui.prev = button('tts-icon tts-prev', tr('prev'), TTS_SVG.prev, function () { jump(-1); }, true);
    ui.play = button('tts-icon tts-play', tr('play'), TTS_SVG.play, toggle, true);
    ui.next = button('tts-icon tts-next', tr('next'), TTS_SVG.next, function () { jump(1); }, true);
    ui.resumeBtn = button('tts-resume-spot', tr('resumeSpot'), '↺ ' + tr('resumeSpot'), jumpToSavedSpot);
    ui.resumeBtn.hidden = true;

    var transport = document.createElement('div');
    transport.className = 'tts-transport';
    [ui.grip, ui.prev, ui.play, ui.next, ui.resumeBtn].forEach(function (el) { transport.appendChild(el); });

    // Audible-style discreet bottom utility tiles: Speed, Sleep, Voice/Language
    var rateTile = makeSelectTile('tts-tile-rate', tr('speed'), formatRateLabel(state.rate), tr('speed'), false);
    ui.rateTile = rateTile.wrap;
    ui.rateVal = rateTile.val;
    ui.rateSel = rateTile.sel;
    [0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2].forEach(function (r) {
      var o = document.createElement('option');
      o.value = String(r);
      o.textContent = formatRateLabel(r);
      ui.rateSel.appendChild(o);
    });
    ui.rateSel.value = String(state.rate);
    ui.rateSel.addEventListener('change', function () {
      state.rate = +this.value;
      ui.rateVal.textContent = formatRateLabel(state.rate);
      try { localStorage.setItem(RATE_KEY, this.value); } catch (e) {}
      if (state.playing) { stopSpeech(); speakCurrent(); }
    });

    var sleepTile = makeSelectTile('tts-tile-sleep', tr('sleep'), TTS_SVG.sleep, tr('sleepShort'), true);
    ui.sleepTile = sleepTile.wrap;
    ui.sleepVal = sleepTile.val;
    ui.sleepSel = sleepTile.sel;
    ui.sleepSel.classList.add('tts-sleep');
    [
      { v: '', t: tr('sleepOff') },
      { v: '10', t: '10 min' },
      { v: '20', t: '20 min' },
      { v: '30', t: '30 min' },
      { v: 'chapter', t: tr('sleepChapter') }
    ].forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt.v;
      o.textContent = opt.t;
      ui.sleepSel.appendChild(o);
    });
    ui.sleepSel.addEventListener('change', function () { setSleepTimer(this.value); });

    var voiceTile = makeSelectTile('tts-tile-voice', tr('voice'), TTS_SVG.voice, tr('voice'), true);
    ui.voiceTile = voiceTile.wrap;
    ui.voiceLbl = voiceTile.lbl;
    ui.voiceSel = voiceTile.sel;
    ui.voiceSel.addEventListener('change', function () { setVoice(state.voices[+this.value], true); });

    ui.mini = button('tts-icon tts-mini', tr('minimize'), '▁', function () { setMode('mini'); });
    ui.full = button('tts-icon tts-full-btn', tr('fullscreen'), '⛶', function () { setMode('full'); });
    if (/android/i.test(navigator.userAgent || '') && typeof opts.showDialog === 'function') {
      ui.help = button('tts-icon tts-help', tr('helpTitle'), TTS_SVG.help, function () {
        opts.showDialog({ title: tr('helpTitle'), message: tr('helpBody'), showCancel: false });
      }, true);
    }

    var utils = document.createElement('div');
    utils.className = 'tts-utils';
    [ui.rateTile, ui.sleepTile, ui.voiceTile, ui.help, ui.mini, ui.full].forEach(function (el) { if (el) utils.appendChild(el); });

    ui.status = document.createElement('div');
    ui.status.className = 'tts-status';
    ui.status.setAttribute('role', 'status');
    ui.status.hidden = true;

    [ui.bg, topBar, ui.art, transport, utils, ui.status].forEach(function (el) { p.appendChild(el); });
    p.addEventListener('keydown', function (e) { if (e.key === 'Escape' && mode === 'full') setMode('normal'); });
    document.body.appendChild(p);
    ui.panel = p;
    setMode(opts.forceMode || savedMode(), true, !!opts.forceMode);
    placePanel();
    window.addEventListener('resize', placePanel);
  }
  var MODE_KEY = 'bibi-tts-mode';
  var mode = 'normal';
  var inerted = [];
  function setBgInert(on) {
    document.documentElement.classList.toggle('bibi-tts-full-open', !!on);
    if (on) {
      for (var k = 0; k < document.body.children.length; k++) {
        var el = document.body.children[k];
        if (el === ui.panel || el.classList.contains('bibi-modal-backdrop') || el.tagName === 'SCRIPT') continue;
        if (!el.inert) { el.inert = true; inerted.push(el); }
      }
    } else {
      inerted.forEach(function (el) { el.inert = false; });
      inerted = [];
    }
  }
  function savedMode() {
    try { var m = localStorage.getItem(MODE_KEY); return m === 'mini' || m === 'full' ? m : 'normal'; } catch (e) { return 'normal'; }
  }
  function setMode(m, quiet, skipSave) {
    mode = m;
    var p = ui.panel;
    p.classList.remove('tts-mode-normal', 'tts-mode-mini', 'tts-mode-full');
    p.classList.add('tts-mode-' + m);
    p.setAttribute('role', m === 'full' ? 'dialog' : 'region');
    if (m === 'full') p.setAttribute('aria-modal', 'true'); else p.removeAttribute('aria-modal');
    setBgInert(m === 'full' && !p.hidden);
    if (!skipSave) { try { localStorage.setItem(MODE_KEY, m); } catch (e) {} }
    if (m !== 'full') placePanel();
    if (!quiet) { (m === 'normal' ? ui.full : (m === 'full' ? ui.play : ui.restore)).focus(); }
  }
  function fillBookInfo() {
    var title = '', author = '', cover = '';
    try { title = B.Title || ''; author = B.Creator || ''; } catch (e) {}
    try { cover = (B.CoverImage && B.CoverImage.Source && B.CoverImage.Source.URI) || ''; } catch (e) {}
    if (!cover) { var im = document.querySelector('.with-cover-image img'); if (im) cover = im.src; }
    bookMeta.title = title || document.title.replace(/\s*\|\s*houss\.in\s*$/, '');
    bookMeta.author = author || '';
    ui.book.textContent = bookMeta.title;
    ui.author.textContent = bookMeta.author;
    if (cover && /^(blob:|data:image\/|https?:)/.test(cover)) setCover(cover);
    else { ui.cover.hidden = true; libraryCover(); }
  }
  function setCover(src) {
    bookMeta.cover = src || '';
    ui.cover.hidden = false;
    ui.cover.src = src;
    ui.bg.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")';
    setupMediaSession();
  }
  // No cover found in the book itself: use the thumbnail the library made for it.
  function libraryCover() {
    var name = currentBookId();
    if (!name || !window.fetch) return;
    if (!__BIBI_STATIC__) fetch('bookshelf.php').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      var b = ((d && d.books) || []).filter(function (x) { return x.name === name; })[0];
      if (b && typeof b.cover === 'string' && /^covers\/[a-f0-9]{32}\.jpg$/.test(b.cover) && ui.cover) setCover(b.cover);
    }).catch(function () {});
  }

  // Sits just above Bibi's reading toolbar, whatever its height.
  var MOVED_KEY = 'bibi-tts-panel-pos';
  function savedSpot() {
    try { var v = JSON.parse(localStorage.getItem(MOVED_KEY) || 'null'); return v && typeof v.x === 'number' ? v : null; } catch (e) { return null; }
  }
  // Puts the panel at (x, y) as fractions of the free space, kept inside the screen.
  function moveTo(fx, fy, save) {
    var p = ui.panel, w = p.offsetWidth, h = p.offsetHeight;
    var maxX = Math.max(0, window.innerWidth - w), maxY = Math.max(0, window.innerHeight - h);
    fx = Math.min(1, Math.max(0, fx)); fy = Math.min(1, Math.max(0, fy));
    p.classList.add('tts-moved');
    // placePanel() may have pinned the bottom edge: with both top and bottom set, the panel would stretch.
    p.style.bottom = 'auto';
    p.style.left = Math.round(fx * maxX) + 'px';
    p.style.top = Math.round(fy * maxY) + 'px';
    if (save) { try { localStorage.setItem(MOVED_KEY, JSON.stringify({ x: fx, y: fy })); } catch (e) {} }
  }
  function setupDrag(grip) {
    var start = null;
    grip.addEventListener('pointerdown', function (e) {
      var r = ui.panel.getBoundingClientRect();
      start = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      ui.panel.classList.add('tts-dragging');
      try { grip.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    grip.addEventListener('pointermove', function (e) {
      if (!start) return;
      var p = ui.panel;
      var maxX = Math.max(1, window.innerWidth - p.offsetWidth), maxY = Math.max(1, window.innerHeight - p.offsetHeight);
      moveTo((e.clientX - start.dx) / maxX, (e.clientY - start.dy) / maxY, false);
    });
    function end(e) {
      if (!start) return;
      start = null;
      ui.panel.classList.remove('tts-dragging');
      var p = ui.panel, r = p.getBoundingClientRect();
      var maxX = Math.max(1, window.innerWidth - p.offsetWidth), maxY = Math.max(1, window.innerHeight - p.offsetHeight);
      moveTo(r.left / maxX, r.top / maxY, true);
    }
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    // Keyboard: arrows move it, Home puts it back above the toolbar.
    grip.addEventListener('keydown', function (e) {
      var k = e.key, step = e.shiftKey ? 60 : 20;
      if (k === 'Home') { try { localStorage.removeItem(MOVED_KEY); } catch (err) {} ui.panel.classList.remove('tts-moved'); ui.panel.style.left = ui.panel.style.top = ''; placePanel(); e.preventDefault(); return; }
      var d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
      if (!d) return;
      var p = ui.panel, r = p.getBoundingClientRect();
      var maxX = Math.max(1, window.innerWidth - p.offsetWidth), maxY = Math.max(1, window.innerHeight - p.offsetHeight);
      moveTo((r.left + d[0]) / maxX, (r.top + d[1]) / maxY, true);
      e.preventDefault();
    });
  }

  function placePanel() {
    if (!ui.panel || mode === 'full') return;
    var spot = savedSpot();
    if (spot) { moveTo(spot.x, spot.y, false); return; }
    var bar = document.getElementById('bibi-reader-tools');
    var r = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect() : null;
    ui.panel.style.bottom = (r && r.height ? Math.max(8, window.innerHeight - r.top + 8) : 16) + 'px';
  }

  function fillVoices() {
    state.voices = rankedVoices(state.lang);
    ui.voiceSel.innerHTML = '';
    state.voices.forEach(function (v, i) {
      var o = document.createElement('option');
      o.value = String(i);
      var label = shortVoiceName(v);
      var twins = state.voices.filter(function (w) { return shortVoiceName(w) === label; }).length > 1;
      if (twins) label += ' · ' + ((v.voiceURI || '').split(/[-_]/).slice(-2).join('-') || v.lang);
      o.textContent = label;
      o.title = v.name + ' (' + v.lang + ')';
      ui.voiceSel.appendChild(o);
    });
    var saved = null;
    try { saved = localStorage.getItem(VOICE_KEY + state.lang); } catch (e) {}
    var pick = null;
    state.voices.forEach(function (v) { if (!pick && saved && (v.voiceURI === saved || v.name === saved)) pick = v; });
    var none = !state.voices.length;
    ui.voiceSel.disabled = none;
    if (ui.voiceTile) ui.voiceTile.style.opacity = none ? '0.45' : '';
    if (none) status(tr('noVoice'));
    setVoice(pick || state.voices[0] || null, false);
  }

  function setupMediaSession() {
    if (!navigator.mediaSession) return;
    try {
      var meta = {
        title: bookMeta.title || document.title.replace(/\s*\|\s*houss\.in\s*$/, ''),
        artist: bookMeta.author || 'Bibi'
      };
      if (bookMeta.cover && /^(https?:|covers\/)/i.test(bookMeta.cover)) {
        meta.artwork = [{ src: new URL(bookMeta.cover, location.href).href, sizes: '240x360', type: 'image/jpeg' }];
      }
      navigator.mediaSession.metadata = new MediaMetadata(meta);
      navigator.mediaSession.setActionHandler('play', play);
      navigator.mediaSession.setActionHandler('pause', pause);
      navigator.mediaSession.setActionHandler('previoustrack', function () { jump(-1); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { jump(1); });
    } catch (e) {}
  }

  function close() {
    saveAudioPos();
    clearSleepTimer(true);
    pause();
    clearHighlight();
    setBgInert(false);
    if (ui.panel) ui.panel.hidden = true;
    if (opts.onClose) opts.onClose();
  }

  var opts = {};
  var ready = false;

  function bookLang() {
    var l = '';
    var missing = false;
    try { missing = !!(window.B && B.LanguageMissing); l = missing ? '' : ((window.B && B.Language) || ''); } catch (e) {}
    if (!l) { try { items().some(function (it) { if (!it || !it.contentDocument || !it.contentDocument.documentElement) return false; l = it.contentDocument.documentElement.lang; return !!l; }); } catch (e) {} }
    if (!l && missing) l = guessLang();
    return (l || uiLang || 'fr').toLowerCase().split(/[-_]/)[0];
  }
  // Books that declare no language (some EPUB 2): count very common words of a few languages in the text.
  var COMMON = {
    fr: ['le', 'la', 'les', 'et', 'est', 'une', 'des', 'du', 'que', 'qui', 'pas', 'je', 'il', 'dans'],
    en: ['the', 'and', 'is', 'of', 'to', 'that', 'it', 'was', 'he', 'she', 'with', 'you', 'not', 'in'],
    es: ['el', 'los', 'las', 'y', 'es', 'una', 'que', 'del', 'por', 'con', 'no', 'se', 'lo', 'su'],
    de: ['der', 'die', 'und', 'ist', 'nicht', 'das', 'ich', 'ein', 'eine', 'zu', 'mit', 'sie', 'den', 'auf'],
    it: ['il', 'di', 'che', 'e', 'non', 'la', 'una', 'per', 'sono', 'gli', 'del', 'della', 'con', 'mi'],
    pt: ['o', 'os', 'as', 'e', 'que', 'não', 'uma', 'do', 'da', 'em', 'um', 'com', 'para', 'se']
  };
  function guessLang() {
    var text = '';
    try { items().some(function (it) { if (!it || !it.contentDocument || !it.contentDocument.body) return false; text += ' ' + (it.contentDocument.body.textContent || ''); return text.length > 4000; }); } catch (e) {}
    var words = text.toLowerCase().match(/[\p{L}’']+/gu) || [];
    if (words.length < 30) return '';
    var best = '', bestScore = 0;
    Object.keys(COMMON).forEach(function (k) {
      var set = COMMON[k], score = 0;
      words.forEach(function (w) { if (set.indexOf(w) >= 0) score++; });
      if (score > bestScore) { best = k; bestScore = score; }
    });
    return bestScore >= 5 ? best : '';
  }

  function prepareStartPosition(resumeSaved) {
    var saved = resolveSavedPos(loadSavedPos(currentBookId()), state.lang);
    state.savedSpot = null;
    if (resumeSaved && saved) {
      state.pos = { item: saved.item, index: saved.index };
      var s = current();
      var r = s && rangeOf(s);
      highlight(r);
      if (s) {
        follow(s, r);
        if (ui.line) ui.line.textContent = s.text;
      }
      updateResumeBtn();
      return;
    }
    if (saved) {
      var sents = buildItem(saved.item, state.lang);
      var cand = sents[saved.index];
      if (cand && onScreen(cand, rangeOf(cand))) {
        state.pos = { item: saved.item, index: saved.index };
        updateResumeBtn();
        return;
      }
      state.savedSpot = saved;
    }
    state.pos = null;
    updateResumeBtn();
  }

  window.BibiTTS = {
    // Shows the panel (building it the first time) and starts reading.
    open: function (o) {
      opts = o || {};
      uiLang = (opts.uiLang || 'fr').split('-')[0];
      var wantResume = !!opts.resumeSaved;
      if (!ready) {
        state.lang = bookLang();
        try { state.rate = parseFloat(localStorage.getItem(RATE_KEY)) || DEFAULT_RATE; } catch (e) {}
        buildPanel();
        setupMediaSession();
        window.addEventListener('pagehide', function () { saveAudioPos(); stopSpeech(); });
        synth.addEventListener('voiceschanged', function () { if (ui.voiceSel) fillVoices(); });
        ready = true;
        return waitForVoices().then(function () {
          var saved = loadSavedPos(currentBookId());
          return (wantResume && saved) ? hydrateItemIfNeeded(saved.item) : Promise.resolve();
        }).then(function () {
          fillVoices();
          prepareStartPosition(wantResume);
          if (state.voices.length) play();
          else if (wantResume && state.pos) status(tr('noVoice'));
        });
      }
      ui.panel.hidden = false;
      if (opts.forceMode === 'full') setMode('full', true, true);
      else setBgInert(mode === 'full');
      placePanel();
      var savedAgain = loadSavedPos(currentBookId());
      return ((wantResume && savedAgain) ? hydrateItemIfNeeded(savedAgain.item) : Promise.resolve()).then(function () {
        prepareStartPosition(wantResume);
        if (state.voices.length) play();
      });
    },
    close: close,
    isOpen: function () { return !!(ui.panel && !ui.panel.hidden); }
  };
})();

type Lang = 'English' | 'Malayalam' | 'Hindi';

function pickLang(value: unknown): Lang {
  if (value === 'Malayalam' || value === 'Hindi') return value;
  return 'English';
}

function localized(lang: Lang, en: string, ml: string, hi: string): string {
  return lang === 'Malayalam' ? ml : lang === 'Hindi' ? hi : en;
}

export function generateBuiltinTeacherToolArtifact(name: string, input: any): unknown {
  if (name === 'teacher_differentiate') {
    return builtinDifferentiate(input);
  }
  if (name === 'teacher_quick_tool') {
    return builtinQuickTool(input);
  }
  return null;
}

function builtinDifferentiate(input: any) {
  const lang = pickLang(input?.language);
  const mode = String(input?.mode || 'LEVELER').toUpperCase();
  const level = String(input?.targetLevel || 'MIDDLE').toUpperCase();
  const subject = String(input?.subject || 'General Studies').trim();
  const interest = String(input?.studentInterest || 'everyday Indian life, cricket, and space').trim();
  const sourceText = String(input?.sourceText || '').trim();
  const sentences = sourceText
    .split(/(?<=[.?!])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 10);
  const baseSentences = sentences.length ? sentences : [`Core ideas in ${subject}.`];

  const simplifyLine = (s: string) => {
    if (level === 'SIMPLIFIED' || level === 'PRIMARY') {
      return s.length > 110 ? s.slice(0, 108).trim() + '.' : s;
    }
    return s;
  };

  if (mode === 'CHUNK_TEXT') {
    const chunks = [];
    for (let i = 0; i < Math.min(6, Math.max(1, Math.ceil(baseSentences.length / 2))); i++) {
      const part = baseSentences.slice(i * 2, i * 2 + 2).join(' ') || baseSentences[i % baseSentences.length];
      chunks.push({
        heading: localized(lang, `Chunk ${i + 1}`, `ഭാഗം ${i + 1}`, `भाग ${i + 1}`),
        content: simplifyLine(part),
        checkQuestion: localized(
          lang,
          `Pause & Ask: In your own words, what is the main idea of Chunk ${i + 1}?`,
          `ചോദ്യം: ഭാഗം ${i + 1}-ലെ പ്രധാന ആശയം സ്വന്തം വാക്കുകളിൽ പറയാമോ?`,
          `रुककर पूछें: भाग ${i + 1} का मुख्य विचार अपने शब्दों में क्या है?`,
        ),
      });
    }
    return {
      title: localized(lang, `Chunked Reading Guide (${subject})`, `വായനാ ഭാഗങ്ങൾ (${subject})`, `विभाजित पठन सामग्री (${subject})`),
      adaptedText: chunks.map(c => `${c.heading}: ${c.content}`).join('\n\n'),
      sections: chunks,
      vocabularySupport: extractVocab(sourceText),
      teacherTip: localized(
        lang,
        'Have students pause after each chunk for a 60-second Turn-and-Talk check before moving on.',
        'ഓരോ ഭാഗത്തിനും ശേഷം കുട്ടികൾ പരസ്പരം ആശയം പങ്കുവെക്കാൻ 1 മിനിറ്റ് സമയം നൽകുക.',
        'अगले भाग पर जाने से पहले छात्रों को 60 सेकंड में जोड़ी में चर्चा करने का अवसर दें।',
      ),
    };
  }

  if (mode === 'MAKE_RELEVANT') {
    const sections = [
      {
        heading: localized(lang, `Real-World Hook (${interest})`, `നിത്യജീവിത ബന്ധം (${interest})`, `दैनिक जीवन से जुड़ाव (${interest})`),
        content: localized(
          lang,
          `Connect ${subject} directly to ${interest}: show learners how the pattern or rule in your text works just like planning a team strategy, budgeting a school fest, or observing monsoon weather.`,
          `${subject}-ലെ ആശയങ്ങൾ ${interest} പോലുള്ള നിത്യജീവിത അനുഭവങ്ങളുമായി ബന്ധിപ്പിച്ച് അവതരിപ്പിക്കുക.`,
          `${subject} की अवधारणा को ${interest} जैसे परिचित उदाहरणों से जोड़कर समझाएं।`,
        ),
        checkQuestion: localized(
          lang,
          `Where have you seen a similar pattern in ${interest} outside the classroom?`,
          `ക്ലാസ് മുറിക്ക് പുറത്ത് നിങ്ങൾ ഇത് എവിടെ കണ്ടിട്ടുണ്ട്?`,
          `आपने कक्षा के बाहर यह नियम कहाँ देखा है?`,
        ),
      },
      {
        heading: localized(lang, 'Guided Class Connection', 'ക്ലാസ് പ്രവർത്തനം', 'कक्षा गतिविधि'),
        content: baseSentences.slice(0, 2).join(' '),
        checkQuestion: localized(
          lang,
          'Ask teams to sketch or write one 2-line local example using today’s key terms.',
          'ഇന്നത്തെ പ്രധാന പദങ്ങൾ ഉപയോഗിച്ച് ഒരു പ്രാദേശിക ഉദാഹരണം എഴുതാൻ പറയുക.',
          'आज के मुख्य शब्दों का उपयोग करके एक स्थानीय उदाहरण लिखने को कहें।',
        ),
      },
    ];
    return {
      title: localized(lang, `Make It Relevant: ${subject}`, `പ്രായോഗിക ബന്ധം: ${subject}`, `प्रासंगिक शिक्षण: ${subject}`),
      adaptedText: sections.map(s => `${s.heading}\n${s.content}`).join('\n\n'),
      sections,
      vocabularySupport: extractVocab(sourceText),
      teacherTip: localized(
        lang,
        'Open the first 4 minutes with the student-interest hook before introducing formal textbook terminology.',
        'പാഠഭാഗത്തെ സാങ്കേതിക പദങ്ങൾക്ക് മുമ്പ് ആദ്യ 4 മിനിറ്റ് കുട്ടികളുടെ താല്പര്യമുള്ള ഉദാഹരണത്തിലൂടെ തുടങ്ങുക.',
        'किताबी शब्दों से पहले शुरुआती 4 मिनट छात्रों की रुचि वाले उदाहरण से पाठ प्रारंभ करें।',
      ),
    };
  }

  // LEVELER
  const sections = baseSentences.slice(0, 4).map((line, idx) => ({
    heading: localized(lang, `Section ${idx + 1} (${level})`, `ഭാഗം ${idx + 1} (${level})`, `भाग ${idx + 1} (${level})`),
    content: simplifyLine(line),
    checkQuestion: localized(
      lang,
      `What key clue or fact stands out in Section ${idx + 1}?`,
      `ഭാഗം ${idx + 1}-ലെ പ്രധാന വസ്തുത എന്താണ്?`,
      `भाग ${idx + 1} में कौन-सा मुख्य तथ्य सामने आता है?`,
    ),
  }));
  return {
    title: localized(lang, `Leveled Text (${level}) · ${subject}`, `ലളിതമാക്കിയ പാഠം (${level}) · ${subject}`, `स्तर-अनुसार पाठ (${level}) · ${subject}`),
    adaptedText: sections.map(s => s.content).join(' '),
    sections,
    vocabularySupport: extractVocab(sourceText),
    teacherTip: localized(
      lang,
      `Use this ${level.toLowerCase()} reading edition for small-group scaffolding while keeping core learning goals identical.`,
      `ഒരേ പഠനലക്ഷ്യം നിലനിർത്തിക്കൊണ്ട് തന്നെ വ്യത്യസ്ത വായനാനിലവാരമുള്ള കുട്ടികൾക്കായി ഈ പതിപ്പ് ഉപയോഗിക്കാം.`,
      `समान अधिगम लक्ष्य रखते हुए विभिन्न पठन स्तर वाले विद्यार्थियों के लिए इस संस्करण का उपयोग करें।`,
    ),
  };
}

function extractVocab(text: string): { term: string; simpleMeaning: string }[] {
  const words = [...new Set(
    text
      .replace(/[^a-zA-Z\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 7),
  )].slice(0, 4);
  if (!words.length) {
    return [{ term: 'Concept', simpleMeaning: 'Core idea explained in the lesson text.' }];
  }
  return words.map(term => ({
    term,
    simpleMeaning: `Key term from the passage — check its context sentence before defining in class.`,
  }));
}

function builtinQuickTool(input: any) {
  const lang = pickLang(input?.language);
  const mode = String(input?.mode || 'RUBRIC').toUpperCase();
  const subject = String(input?.subject || 'General Studies').trim();
  const topic = String(input?.topic || 'Lesson Mastery').trim();
  const gradeLevel = String(input?.gradeLevel || 'School Class').trim();

  if (mode === 'RUBRIC') {
    const rubricRows = [
      {
        criterion: localized(lang, 'Conceptual Accuracy', 'ആശയ കൃത്യത', 'सैद्धांतिक सटीकता'),
        exceeding: `Explains ${topic} completely with real-world connections and zero factual errors.`,
        meeting: `Demonstrates accurate understanding of core ${topic} concepts.`,
        approaching: `Grasps basic ideas of ${topic} but misses minor conditions or links.`,
        developing: `Needs guided teacher scaffolding to state basic ${topic} facts.`,
      },
      {
        criterion: localized(lang, 'Reasoning & Step Clarity', 'യുക്തിയും ഘട്ടങ്ങളുടെ വ്യക്തതയും', 'तर्क और चरणों की स्पष्टता'),
        exceeding: 'Shows logical multi-step reasoning with labeled units, examples, or diagrams.',
        meeting: 'Shows clear working steps leading to a valid conclusion.',
        approaching: 'Steps are partially clear; jumps over intermediate reasoning.',
        developing: 'Only final guesses or incomplete fragments provided.',
      },
      {
        criterion: localized(lang, 'Expression & Presentation', 'അവതരണ മികവ്', 'प्रस्तुति और भाषा'),
        exceeding: 'Well-organized response using accurate subject vocabulary.',
        meeting: 'Readable, organized work with minor language/formatting slips.',
        approaching: 'Understandable but lacks clear headings or complete sentences.',
        developing: 'Unclear organization; requires teacher prompting to revise.',
      },
    ];
    return {
      title: localized(lang, `${subject} Grading Rubric: ${topic}`, `${subject} മൂല്യനിർണ്ണയ റൂബ്രിക്: ${topic}`, `${subject} मूल्यांकन रूब्रिक: ${topic}`),
      summary: localized(lang, `4-level NEP 2020 competency rubric tailored for ${gradeLevel}.`, `${gradeLevel} ക്ലാസ്സിനായുള്ള 4-തല NEP 2020 റൂബ്രിക്.`, `${gradeLevel} के लिए 4-स्तरीय NEP 2020 रूब्रिक।`),
      rubricRows,
      items: rubricRows.map(r => ({ label: r.criterion, detail: r.exceeding, answerOrMetric: '4 Levels' })),
    };
  }

  if (mode === 'EXIT_TICKET') {
    return {
      title: localized(lang, `5-Minute Exit Ticket: ${topic}`, `5 മിനിറ്റ് എക്സിറ്റ് ടിക്കറ്റ്: ${topic}`, `5-मिनट एग्ज़िट टिकट: ${topic}`),
      summary: localized(lang, `Quick end-of-period check on ${topic} for ${gradeLevel} (${subject}).`, `${subject} ക്ലാസ്സിന്റെ അവസാന 5 മിനിറ്റിൽ പരിശോധിക്കാവുന്ന ചെറിയ ചോദ്യങ്ങൾ.`, `कक्षा के अंतिम 5 मिनट में जाँच के लिए त्वरित प्रश्न।`),
      items: [
        {
          label: '1. Quick Concept Check (1 mark)',
          detail: `Write the core rule or definition of ${topic} in one clear sentence.`,
          answerOrMetric: 'Look for core terminology & cause-effect link',
        },
        {
          label: '2. Apply It (2 marks)',
          detail: `Solve or give one everyday example showing ${topic} in action.`,
          answerOrMetric: 'Accept any valid classroom/real-world instance with correct units',
        },
        {
          label: '3. Muddiest Point Reflection',
          detail: `Circle 1 part of ${topic} that still feels confusing so we can start tomorrow there.`,
          answerOrMetric: 'Used by teacher to group next-day bell-ringer support',
        },
      ],
    };
  }

  if (mode === 'REFRESH_KNOWLEDGE') {
    return {
      title: localized(lang, `Teacher Subject Refresher: ${topic}`, `അധ്യാപക റഫ്രഷർ: ${topic}`, `शिक्षक विषय पुनरावलोकन: ${topic}`),
      summary: localized(lang, `Rapid 3-minute briefing on core mechanics, common student misconceptions, and classroom analogies for ${topic}.`, `${topic} പഠിപ്പിക്കുമ്പോൾ കുട്ടികൾ സാധാരണ വരുത്തുന്ന തെറ്റുകളും ലളിതമായ ഉദാഹരണങ്ങളും.`, `${topic} पढ़ाते समय सामान्य छात्र भ्रांतियां और सरल उदाहरण।`),
      items: [
        {
          label: 'Core Big Idea',
          detail: `Keep students anchored on the primary mechanism of ${topic} rather than isolated rote definitions.`,
          answerOrMetric: subject,
        },
        {
          label: 'Top Student Misconception',
          detail: `Learners often confuse surface memorization with why ${topic} actually behaves as it does under changed conditions.`,
          answerOrMetric: 'Address via counter-example early',
        },
        {
          label: 'Classroom Analogy Hook',
          detail: `Use a concrete everyday Indian context (cricket scoreboards, kitchen measurements, monsoon water cycle) before formal notation.`,
          answerOrMetric: '2-min starter',
        },
      ],
    };
  }

  // IEP_SMART_GOALS
  return {
    title: localized(lang, `Individualized Learning Plan & SMART Goals (${topic})`, `വ്യക്തിഗത പഠന ലക്ഷ്യങ്ങൾ (${topic})`, `व्यक्तिगत शिक्षण लक्ष्य (${topic})`),
    summary: localized(lang, `Measurable, inclusive NEP 2020 SMART goals supporting diverse learners in ${subject} (${gradeLevel}).`, `${subject} വിഷയത്തിൽ അധിക പിന്തുണ ആവശ്യമുള്ള കുട്ടികൾക്കുള്ള SMART ലക്ഷ്യങ്ങൾ.`, `${subject} में विविध शिक्षार्थियों के लिए मापने योग्य SMART लक्ष्य।`),
    items: [
      {
        label: 'SMART Goal 1 — Foundational Fluency',
        detail: `Within 4 weeks, the learner will independently solve 4 out of 5 scaffolded ${topic} tasks using visual cues or step checklists.`,
        answerOrMetric: 'Target: 80% accuracy across 2 checks',
      },
      {
        label: 'SMART Goal 2 — Classroom Participation',
        detail: `During guided partner work, the learner will verbally or visually explain at least 1 step of ${topic} twice per week.`,
        answerOrMetric: 'Target: 2 observations/week',
      },
      {
        label: 'Accommodations & Scaffolding',
        detail: 'Provide chunked worksheets, extra response wait-time, and pre-highlighted key terms before class quizzes.',
        answerOrMetric: 'Weekly review with parent',
      },
    ],
  };
}

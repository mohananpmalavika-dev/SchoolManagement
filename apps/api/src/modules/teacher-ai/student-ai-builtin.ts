type Lang = 'English' | 'Malayalam' | 'Hindi';

function pickLang(value: unknown): Lang {
  if (value === 'Malayalam' || value === 'Hindi') return value;
  return 'English';
}

function localized(lang: Lang, en: string, ml: string, hi: string): string {
  return lang === 'Malayalam' ? ml : lang === 'Hindi' ? hi : en;
}

function extractKeywords(text: string): string[] {
  const stop = new Set([
    'what', 'when', 'where', 'which', 'explain', 'define', 'about', 'there', 'their',
    'these', 'those', 'could', 'would', 'should', 'please', 'understand', 'meaning',
    'example', 'between', 'difference', 'write', 'solve', 'question', 'answer', 'study',
  ]);
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 4 && !stop.has(w));
  return [...new Set(words)].slice(0, 6);
}

export function generateBuiltinStudentArtifact(name: string, input: any): unknown {
  switch (name) {
    case 'student_doubt_solver':
      return builtinDoubtSolver(input);
    case 'student_practice_quiz':
      return builtinPracticeQuiz(input);
    case 'student_homework_review':
      return builtinHomeworkReview(input);
    case 'student_revision_plan':
      return builtinRevisionPlan(input);
    case 'student_career_guide':
      return builtinCareerGuide(input);
    case 'student_progress_digest':
      return builtinProgressDigest(input);
    case 'student_wellbeing_checkin':
      return builtinWellbeingCheckin(input);
    case 'student_writing_coach':
      return builtinWritingCoach(input);
    case 'student_debate':
      return builtinDebate(input);
    case 'student_roleplay':
      return builtinRoleplay(input);
    case 'student_code_tutor':
      return builtinCodeTutor(input);
    case 'parent_home_activity':
      return builtinParentHomeActivity(input);
    default:
      return null;
  }
}

function builtinDoubtSolver(input: any) {
  const lang = pickLang(input?.language);
  const subject = String(input?.subject || 'General Studies').trim();
  const chapter = String(input?.chapter || '').trim();
  const question = String(input?.question || '').trim();
  const mode = input?.mode === 'EXPLAIN_CONCEPT' ? 'EXPLAIN_CONCEPT' : 'SOCRATIC_HINT';
  const topic = chapter || extractKeywords(question).slice(0, 3).join(', ') || subject;
  const materials = Array.isArray(input?.materials) ? input.materials : [];
  const matHint = materials[0]?.title ? ` (${materials[0].title})` : '';

  const answerSummary =
    mode === 'SOCRATIC_HINT'
      ? localized(
          lang,
          `Let us work through "${topic}" in ${subject} together step by step instead of jumping straight to the final answer. Break the question into what is already given, which core rule in ${subject} connects them, and check your units or reasoning before concluding${matHint}.`,
          `${subject}-ലെ "${topic}" എന്ന ആശയം ഒറ്റയടിക്ക് ഉത്തരത്തിലേക്ക് പോകാതെ പടിപടിയായി നമുക്ക് ഒരുമിച്ച് ചിന്തിച്ചു കണ്ടെത്താം. ചോദ്യത്തിൽ നൽകിയിട്ടുള്ള വിവരങ്ങൾ ഏതൊക്കെയാണെന്നും അവയെ ബന്ധിപ്പിക്കുന്ന പ്രധാന തത്വം ഏതാണെന്നും ആദ്യം വേർതിരിച്ചു നോക്കൂ${matHint}.`,
          `${subject} में "${topic}" को सीधे अंतिम उत्तर देखने के बजाय चरण-दर-चरण समझते हैं। पहले देखें कि प्रश्न में क्या जानकारी दी गई है और ${subject} का कौन-सा मुख्य नियम इन्हें जोड़ता है${matHint}।`,
        )
      : localized(
          lang,
          `In ${subject}, understanding "${topic}" becomes clear when you connect three parts: the core definition, why it happens (cause and mechanism), and one concrete classroom example${matHint}. Start with the foundational rule and trace how each condition changes the outcome.`,
          `${subject}-ൽ "${topic}" എളുപ്പത്തിൽ മനസ്സിലാക്കാൻ മൂന്ന് കാര്യങ്ങൾ ബന്ധിപ്പിക്കുക: അടിസ്ഥാന നിർവചനം, അത് എങ്ങനെ പ്രവർത്തിക്കുന്നു എന്ന കാരണം, പിന്നെ ഒരു നിത്യജീവിത ഉദാഹരണം${matHint}.`,
          `${subject} में "${topic}" को समझने के लिए तीन बातें जोड़ें: मूल परिभाषा, उसके पीछे का कारण/नियम, और दैनिक जीवन का एक सरल उदाहरण${matHint}।`,
        );

  const socraticHints = [
    localized(
      lang,
      `Step 1: List the exact known facts or terms mentioned in your question (${extractKeywords(question).slice(0, 3).join(', ') || subject}).`,
      `പടി 1: ചോദ്യത്തിൽ നൽകിയിട്ടുള്ള പ്രധാന പദങ്ങളും വിവരങ്ങളും (${extractKeywords(question).slice(0, 3).join(', ') || subject}) ഒരു വശത്ത് എഴുതി വെക്കുക.`,
      `चरण 1: प्रश्न में दिए गए मुख्य शब्दों और तथ्यों (${extractKeywords(question).slice(0, 3).join(', ') || subject}) को अलग लिख लें।`,
    ),
    localized(
      lang,
      `Step 2: Recall the main definition, formula, or principle from ${topic} that links those known facts to what is being asked.`,
      `പടി 2: ഇവയെ നിങ്ങളുടെ ചോദ്യവുമായി ബന്ധിപ്പിക്കുന്ന ${topic}-ലെ പ്രധാന നിർവചനം അല്ലെങ്കിൽ സൂത്രവാക്യം ഓർത്തെടുക്കുക.`,
      `चरण 2: ${topic} से जुड़ा वह मुख्य सूत्र या सिद्धांत याद करें जो इन तथ्यों को पूछे गए उत्तर से जोड़ता है।`,
    ),
    localized(
      lang,
      `Step 3: Try writing a 2-sentence rough explanation or first calculation step in your own words, then test it against an example.`,
      `പടി 3: സ്വന്തം വാക്കുകളിൽ രണ്ട് വാക്യങ്ങളിലായി ഒരു പ്രാഥമിക ഉത്തരം എഴുതി ഒരു ഉദാഹരണവുമായി ഒത്തുനോക്കുക.`,
      `चरण 3: अपने शब्दों में दो पंक्तियों का प्रारंभिक हल लिखें और किसी सरल उदाहरण से उसकी जांच करें।`,
    ),
  ];

  const keyConceptBullets = [
    localized(
      lang,
      `Identify inputs vs. target outcome in ${subject} before choosing a method.`,
      `${subject}-ൽ രീതി തിരഞ്ഞെടുക്കുന്നതിന് മുമ്പ് നൽകിയിട്ടുള്ള വിവരവും കണ്ടെത്തേണ്ട ഉത്തരവും വ്യക്തമാക്കുക.`,
      `${subject} में तरीका चुनने से पहले दी गई जानकारी और लक्ष्य को स्पष्ट करें।`,
    ),
    localized(
      lang,
      `Connect "${topic}" to real-world observations or diagrams from your class notes.`,
      `ക്ലാസ് നോട്ടിലെ ചിത്രങ്ങളുമായും നിത്യജീവിത ഉദാഹരണങ്ങളുമായും "${topic}" ബന്ധിപ്പിക്കുക.`,
      `कक्षा नोट्स के चित्रों और दैनिक जीवन के उदाहरणों से "${topic}" को जोड़ें।`,
    ),
    localized(
      lang,
      `Double-check units, key terminology, and cause-effect order in your final answer.`,
      `അവസാന ഉത്തരത്തിൽ യൂണിറ്റുകൾ, പ്രധാന പദങ്ങൾ, യുക്തിസഹമായ ക്രമം എന്നിവ പരിശോധിക്കുക.`,
      `अंतिम उत्तर में इकाइयाँ, मुख्य शब्दावली और तर्क का सही क्रम जरूर जाँचें।`,
    ),
  ];

  const checkUnderstandingQuestion = localized(
    lang,
    `Quick check: In one or two lines, what is the very first clue or rule from "${topic}" you would apply to solve this?`,
    `ഒരു ചെറിയ ചോദ്യം: "${topic}" എന്ന ഭാഗത്ത് നിന്നുള്ള ഏത് ആദ്യ നിയമമാണ് നിങ്ങൾ ഇവിടെ പ്രയോഗിക്കുക? ഒന്ന് രണ്ട് വരിയിൽ പറയാമോ?`,
    `त्वरित जाँच: "${topic}" का कौन-सा पहला नियम आप इस प्रश्न को हल करने के लिए लागू करेंगे? एक-दो पंक्तियों में बताएं।`,
  );

  const followUpPrompts = [
    localized(lang, `Give me a simple everyday example of ${topic}`, `${topic}-ന് ഒരു എളുപ്പ ഉദാഹരണം തരൂ`, `${topic} का एक सरल उदाहरण दें`),
    localized(lang, `Create 5 practice questions on ${topic}`, `${topic}-ൽ 5 പരിശീലന ചോദ്യങ്ങൾ തരൂ`, `${topic} पर 5 अभ्यास प्रश्न बनाएं`),
    localized(lang, `Check my draft answer for ${subject}`, `${subject}-ലെ എന്റെ ഉത്തരം പരിശോധിക്കൂ`, `${subject} के मेरे उत्तर की जांच करें`),
  ];

  return {
    answerSummary,
    socraticHints,
    keyConceptBullets,
    checkUnderstandingQuestion,
    followUpPrompts,
  };
}

function builtinPracticeQuiz(input: any) {
  const lang = pickLang(input?.language);
  const subject = String(input?.subject || 'General Studies').trim();
  const topic = String(input?.topic || 'Core Concepts').trim();
  const difficulty = String(input?.difficulty || 'STANDARD').toUpperCase();
  const count = Math.min(10, Math.max(3, Number(input?.questionCount) || 5));

  const templates = [
    {
      stem: localized(
        lang,
        `When revising "${topic}" in ${subject}, which strategy gives the strongest conceptual accuracy?`,
        `${subject}-ലെ "${topic}" പഠിക്കുമ്പോൾ ആശയങ്ങൾ വ്യക്തമായി ഓർക്കാൻ ഏറ്റവും നല്ല മാർഗ്ഗം ഏത്?`,
        `${subject} में "${topic}" का अभ्यास करते समय अवधारणा की स्पष्ट समझ के लिए सबसे अच्छा तरीका कौन-सा है?`,
      ),
      correct: localized(
        lang,
        `Linking the core definition to a worked example and explaining why it works`,
        `അടിസ്ഥാന നിർവചനത്തെ ഒരു ഉദാഹരണവുമായി ബന്ധിപ്പിച്ച് കാരണം വിശദീകരിക്കുക`,
        `मूल परिभाषा को एक हल किए गए उदाहरण से जोड़कर कारण सहित समझना`,
      ),
      d1: localized(lang, 'Memorizing isolated lines without checking meaning', 'അർത്ഥം മനസ്സിലാക്കാതെ വാക്കുകൾ മാത്രം കാണാതെ പഠിക്കുക', 'बिना अर्थ समझे केवल शब्द रटना'),
      d2: localized(lang, 'Skipping foundational rules and guessing final answers', 'അടിസ്ഥാന നിയമങ്ങൾ ഒഴിവാക്കി ഉത്തരം ഊഹിക്കുക', 'मूल नियम छोड़कर सीधे उत्तर का अनुमान लगाना'),
      d3: localized(lang, 'Ignoring units, labels, and teacher feedback notes', 'യൂണിറ്റുകളും അധ്യാപകരുടെ നിർദ്ദേശങ്ങളും അവഗണിക്കുക', 'इकाइयों और शिक्षक की टिप्पणियों को अनदेखा करना'),
      exp: localized(
        lang,
        `Connecting principles to examples strengthens problem solving in ${difficulty.toLowerCase()} ${subject} assessments.`,
        `ഉദാഹരണങ്ങളുമായി ബന്ധിപ്പിച്ച് പഠിക്കുന്നത് ${subject} പരീക്ഷകളിൽ കൂടുതൽ കൃത്യത നൽകുന്നു.`,
        `उदाहरणों से जोड़कर सीखने से ${subject} की परीक्षाओं में सटीकता बढ़ती है।`,
      ),
    },
    {
      stem: localized(
        lang,
        `In a ${subject} problem involving ${topic}, what should you verify BEFORE writing the final answer?`,
        `${topic} ഉൾപ്പെടുന്ന ${subject} ചോദ്യത്തിൽ അവസാന ഉത്തരം എഴുതുന്നതിന് മുമ്പ് എന്താണ് പരിശോധിക്കേണ്ടത്?`,
        `${topic} से जुड़े ${subject} प्रश्न में अंतिम उत्तर लिखने से पहले क्या जाँचना चाहिए?`,
      ),
      correct: localized(
        lang,
        'All given quantities/conditions, required format, and logical steps',
        'ചോദ്യത്തിൽ നൽകിയ വിവരങ്ങൾ, ആവശ്യപ്പെട്ട രീതി, ഘട്ടങ്ങളുടെ കൃത്യത',
        'दी गई सभी शर्तें/मात्राएँ, अपेक्षित प्रारूप और तार्किक चरण',
      ),
      d1: localized(lang, 'Only the first word of the question', 'ചോദ്യത്തിലെ ആദ്യ വാക്ക് മാത്രം', 'प्रश्न का केवल पहला शब्द'),
      d2: localized(lang, 'Skipping intermediate reasoning completely', 'ഇടയിലുള്ള ഘട്ടങ്ങൾ പൂർണ്ണമായും ഒഴിവാക്കൽ', 'बीच के सभी चरण पूरी तरह छोड़ देना'),
      d3: localized(lang, 'Changing the question conditions to match a memorized answer', 'ഓർമ്മയിലുള്ള ഉത്തരത്തിനനുസരിച്ച് ചോദ്യം മാറ്റുക', 'याद किए उत्तर के अनुसार प्रश्न की शर्तें बदलना'),
      exp: localized(
        lang,
        'Checking conditions and reasoning prevents avoidable step-marking losses.',
        'ഘട്ടങ്ങളും വ്യവസ്ഥകളും പരിശോധിക്കുന്നത് അനാവശ്യ മാർക്ക് നഷ്ടം ഒഴിവാക്കും.',
        'शर्तें और चरण जांचने से अनावश्यक अंक कटने से बचते हैं।',
      ),
    },
    {
      stem: localized(
        lang,
        `Why do teachers ask for diagrams, keywords, or real-life examples in "${topic}" (${subject})?`,
        `"${topic}" (${subject}) ഉത്തരങ്ങളിൽ ചിത്രങ്ങളോ പ്രധാന പദങ്ങളോ ഉദാഹരണങ്ങളോ ഉൾപ്പെടുത്താൻ പറയുന്നത് എന്തുകൊണ്ട്?`,
        `${subject} में "${topic}" के उत्तरों में आरेख, मुख्य शब्द या उदाहरण क्यों महत्वपूर्ण हैं?`,
      ),
      correct: localized(
        lang,
        'They demonstrate genuine understanding and earn structured rubric credit',
        'അവ വിഷയത്തിലുള്ള ആഴത്തിലുള്ള ധാരണ തെളിയിക്കുകയും കൂടുതൽ മാർക്ക് നേടിത്തരുകയും ചെയ്യുന്നു',
        'ये विषय की वास्तविक समझ दिखाते हैं और पूरे अंक दिलाने में मदद करते हैं',
      ),
      d1: localized(lang, 'Only to fill blank notebook pages quickly', 'നോട്ട്ബുക്കിലെ പേജ് നിറയ്ക്കാൻ മാത്രം', 'केवल कॉपी के पन्ने भरने के लिए'),
      d2: localized(lang, 'Because core definitions are never graded', 'നിർവചനങ്ങൾ ഒരിക്കലും മൂല്യനിർണ്ണയം ചെയ്യാത്തതിനാൽ', 'क्योंकि मूल परिभाषाओं पर अंक नहीं मिलते'),
      d3: localized(lang, 'To replace numerical or textual accuracy', 'കൃത്യമായ ഉത്തരത്തിന് പകരമായി', 'सटीक उत्तर के स्थान पर'),
      exp: localized(
        lang,
        'Well-labeled examples and keywords prove applied competency under CBSE/NEP rubrics.',
        'കൃത്യമായ ഉദാഹരണങ്ങളും പദങ്ങളും പ്രായോഗിക അറിവ് തെളിയിക്കുന്നു.',
        'सटीक उदाहरण और मुख्य शब्द व्यावहारिक समझ को प्रमाणित करते हैं।',
      ),
    },
    {
      stem: localized(
        lang,
        `If you scored lower on a previous "${topic}" test, which 15-minute daily habit closes the gap fastest?`,
        `"${topic}"-ൽ കഴിഞ്ഞ പരീക്ഷയിൽ മാർക്ക് കുറഞ്ഞെങ്കിൽ, അത് വേഗത്തിൽ മെച്ചപ്പെടുത്താൻ ദിവസവും 15 മിനിറ്റ് എന്താണ് ചെയ്യേണ്ടത്?`,
        `यदि "${topic}" के पिछले टेस्ट में अंक कम आए थे, तो 15 मिनट की कौन-सी दैनिक आदत सबसे तेज सुधार लाएगी?`,
      ),
      correct: localized(
        lang,
        'Review past mistakes, rework 3–5 targeted problems without looking at notes, and check solutions',
        'മുൻ തെറ്റുകൾ തിരുത്തി നോട്ട് നോക്കാതെ 3–5 ചോദ്യങ്ങൾ സ്വയം ചെയ്തു നോക്കുക',
        'पिछली गलतियों की समीक्षा कर बिना नोट्स देखे 3–5 प्रश्न हल करना और जांचना',
      ),
      d1: localized(lang, 'Re-reading only your highest-scoring chapters', 'കൂടുതൽ മാർക്ക് കിട്ടിയ അധ്യായങ്ങൾ മാത്രം വീണ്ടും വായിക്കുക', 'केवल अच्छे अंक वाले अध्याय ही बार-बार पढ़ना'),
      d2: localized(lang, 'Cramming only on the morning of the final exam', 'പരീക്ഷാ ദിവസം രാവിലെ മാത്രം തിരക്കിട്ട് പഠിക്കുക', 'केवल परीक्षा की सुबह रटने की कोशिश करना'),
      d3: localized(lang, 'Avoiding practice quizzes until report cards arrive', 'റിപ്പോർട്ട് കാർഡ് വരുന്നതുവരെ പ്രാക്ടീസ് ഒഴിവാക്കുക', 'रिपोर्ट कार्ड आने तक अभ्यास छोड़ देना'),
      exp: localized(
        lang,
        'Active recall on missed items builds retention far faster than passive re-reading.',
        'തെറ്റിയ ഭാഗങ്ങൾ സ്വയം ചെയ്തു പഠിക്കുന്നത് ഓർമ്മശക്തി വേഗത്തിൽ വർദ്ധിപ്പിക്കും.',
        'गलतियों का सक्रिय अभ्यास निष्क्रिय पठन की तुलना में बहुत तेजी से सुधार लाता है।',
      ),
    },
    {
      stem: localized(
        lang,
        `What is the best self-check after solving a ${difficulty.toLowerCase()} question on ${topic}?`,
        `${topic}-ലെ ഒരു ചോദ്യം പൂർത്തിയാക്കിയ ശേഷം സ്വയം നടത്താവുന്ന ഏറ്റവും നല്ല പരിശോധന ഏത്?`,
        `${topic} पर प्रश्न हल करने के बाद सबसे अच्छी आत्म-जाँच क्या है?`,
      ),
      correct: localized(
        lang,
        'Verify whether your final statement directly answers every part of the prompt reasonably',
        'ചോദ്യത്തിലെ എല്ലാ ഭാഗങ്ങൾക്കും യുക്തിസഹവും കൃത്യവുമായ ഉത്തരം ലഭിച്ചോ എന്ന് പരിശോധിക്കുക',
        'जांचें कि आपका अंतिम उत्तर प्रश्न के हर भाग का तार्किक और सटीक जवाब देता है या नहीं',
      ),
      d1: localized(lang, 'Stop immediately without re-reading the prompt', 'ചോദ്യം വീണ്ടും വായിക്കാതെ ഉടൻ നിർത്തുക', 'प्रश्न दोबारा पढ़े बिना तुरंत रुक जाना'),
      d2: localized(lang, 'Delete working notes before submitting', 'ചെയ്ത സ്റ്റെപ്പുകൾ എല്ലാം മായ്ച്ചുകളയുക', 'जमा करने से पहले हल करने के चरण मिटा देना'),
      d3: localized(lang, 'Submit duplicate answers across different sections', 'ഒരേ ഉത്തരം എല്ലായിടത്തും ആവർത്തിക്കുക', 'हर भाग में एक ही उत्तर दोहराना'),
      exp: localized(
        lang,
        'Re-reading against the prompt catches skipped sub-questions and sign/unit slips.',
        'ചോദ്യവുമായി ഒത്തുനോക്കുന്നത് വിട്ടുപോയ ഉപചോദ്യങ്ങളും ചെറിയ തെറ്റുകളും കണ്ടെത്താൻ സഹായിക്കും.',
        'प्रश्न से मिलान करने पर छूटे हुए उप-प्रश्न और छोटी त्रुटियां तुरंत पकड़ में आती हैं।',
      ),
    },
  ];

  const questions = Array.from({ length: count }, (_, idx) => {
    const t = templates[idx % templates.length];
    const suffix = idx >= templates.length ? ` (#${idx + 1})` : '';
    const options = [t.correct, t.d1, t.d2, t.d3];
    // Deterministic rotation per index so correct answer is distributed cleanly
    const shift = idx % 4;
    const rotated = [...options.slice(shift), ...options.slice(0, shift)];
    return {
      id: `pq-${idx + 1}`,
      question: `${t.stem}${suffix}`,
      options: rotated,
      correctAnswer: t.correct,
      explanation: t.exp,
      topic,
    };
  });

  return {
    title: localized(
      lang,
      `${subject}: ${topic} Practice Quiz`,
      `${subject}: ${topic} പരിശീലന ക്വിസ്`,
      `${subject}: ${topic} अभ्यास क्विज़`,
    ),
    subject,
    topic,
    difficulty,
    questions,
  };
}

function builtinHomeworkReview(input: any) {
  const lang = pickLang(input?.language);
  const subject = String(input?.subject || 'Assignment').trim();
  const title = String(input?.assignmentTitle || 'Homework Draft').trim();
  const draft = String(input?.draftText || '').trim();
  const hasImage = Boolean(input?.hasImage);
  const words = draft ? draft.split(/\s+/).filter(Boolean).length : 0;
  const sentences = draft ? draft.split(/[.!?]+/).filter(s => s.trim().length > 4).length : 0;

  let readinessScore = 52;
  if (words >= 20) readinessScore += 15;
  if (words >= 60) readinessScore += 12;
  if (sentences >= 3) readinessScore += 10;
  if (hasImage) readinessScore += 8;
  readinessScore = Math.min(96, readinessScore);

  const strengths: string[] = [];
  if (words >= 25) {
    strengths.push(localized(lang, `Good effort with ${words} words structured across ${Math.max(1, sentences)} thoughts.`, `${words} വാക്കുകളിലായി വ്യക്തമായ ആശയങ്ങൾ എഴുതാൻ ശ്രമിച്ചിട്ടുണ്ട്.`, `${words} शब्दों में अपने विचार व्यवस्थित रूप से लिखने का अच्छा प्रयास है।`));
  } else if (hasImage) {
    strengths.push(localized(lang, 'Notebook photo attached for visual homework check.', 'നോട്ട്ബുക്ക് ഫോട്ടോ പരിശോധനയ്ക്കായി ഉൾപ്പെടുത്തിയിട്ടുണ്ട്.', 'जाँच के लिए नोटबुक की फोटो संलग्न की गई है।'));
  } else {
    strengths.push(localized(lang, `You have started drafting "${title}" in ${subject}.`, `${subject}-ലെ "${title}" എഴുതിത്തുടങ്ങിയത് നല്ല തുടക്കമാണ്.`, `${subject} में "${title}" का ड्राफ्ट शुरू करना एक अच्छा कदम है।`));
  }

  const missingOrUnclear: string[] = [];
  if (words < 30 && !hasImage) {
    missingOrUnclear.push(localized(lang, 'Your draft is brief—expand your reasoning with at least 2 supporting details or steps.', 'ഉത്തരം അല്പം ചുരുക്കമാണ്—കുറഞ്ഞത് 2 വിശദീകരണങ്ങളോ ഘട്ടങ്ങളോ കൂടി ചേർക്കുക.', 'आपका उत्तर संक्षिप्त है—कम से कम 2 सहायक कारण या चरण जोड़ें।'));
  }
  if (sentences < 2 && words > 0) {
    missingOrUnclear.push(localized(lang, 'Break long lines into clear complete sentences so teachers can award step marks.', 'അധ്യാപകർക്ക് എളുപ്പം വായിക്കാൻ വ്യക്തമായ ചെറു വാക്യങ്ങളായി തിരിക്കുക.', 'बेहतर स्पष्टता के लिए लंबे वाक्यों को छोटे, स्पष्ट वाक्यों में बाँटें।'));
  }
  if (!missingOrUnclear.length) {
    missingOrUnclear.push(localized(lang, 'Verify that all sub-parts of the assignment prompt and any required examples/units are explicitly included.', 'അസൈൻമെന്റിലെ എല്ലാ ഉപചോദ്യങ്ങളും ഉദാഹരണങ്ങളും ഉൾപ്പെടുത്തിയിട്ടുണ്ടോ എന്ന് ഉറപ്പുവരുത്തുക.', 'सुनिश्चित करें कि असाइनमेंट के सभी उप-प्रश्न और आवश्यक उदाहरण शामिल हैं।'));
  }

  return {
    readinessScore,
    strengths,
    missingOrUnclear,
    stepByStepSuggestions: [
      localized(lang, `Start with a clear 1-line topic statement referencing "${title}".`, `"${title}" വ്യക്തമാക്കുന്ന ഒരു ആമുഖ വാക്യത്തോടെ തുടങ്ങുക.`, `"${title}" को स्पष्ट करने वाले एक मुख्य वाक्य से शुरुआत करें।`),
      localized(lang, `Include one concrete example, formula, or textbook fact from ${subject}.`, `${subject}-ൽ നിന്നുള്ള ഒരു ഉദാഹരണമോ സൂത്രവാക്യമോ ചേർക്കുക.`, `${subject} से एक ठोस उदाहरण या मुख्य सूत्र शामिल करें।`),
      localized(lang, 'End with a concise conclusion checking spelling, punctuation, and units.', 'അക്ഷരത്തെറ്റുകളും യൂണിറ്റുകളും പരിശോധിച്ച് വ്യക്തമായ ഒരു ഉപസംഹാരത്തോടെ അവസാനിപ്പിക്കുക.', 'अंत में वर्तनी, विराम चिह्न और इकाइयों की जाँच कर संक्षिप्त निष्कर्ष लिखें।'),
    ],
    grammarAndClarityNotes: hasImage && !draft
      ? localized(lang, 'Photo attached. Make sure lighting is bright, handwriting is legible, and question numbers are clearly marked on the margin.', 'ഫോട്ടോ വ്യക്തമാണെന്നും ചോദ്യനമ്പറുകൾ മാർജിനിൽ കൃത്യമായി എഴുതിയിട്ടുണ്ടെന്നും ഉറപ്പാക്കുക.', 'फोटो स्पष्ट और रोशन हो तथा हाशिये में प्रश्न संख्या साफ़ लिखी हो, यह सुनिश्चित करें।')
      : localized(lang, `Draft has ${words} words across ${Math.max(1, sentences)} sentences. Use bullet points or numbered steps for multi-part answers.`, `ഡ്രാഫ്റ്റിൽ ${words} വാക്കുകളുണ്ട്. ഒന്നിലധികം ഭാഗങ്ങളുള്ള ഉത്തരങ്ങൾക്ക് നമ്പറിട്ട ഘട്ടങ്ങൾ ഉപയോഗിക്കുക.`, `ड्राफ्ट में ${words} शब्द हैं। बहु-चरणीय उत्तरों के लिए क्रमांकित बिंदुओं का उपयोग करें।`),
    checklist: [
      localized(lang, 'Answered every part of the teacher prompt', 'ചോദ്യത്തിലെ എല്ലാ ഭാഗങ്ങൾക്കും ഉത്തരം എഴുതി', 'शिक्षक के प्रश्न के हर भाग का उत्तर लिखा'),
      localized(lang, 'Included step-by-step reasoning / example', 'വിശദീകരണവും ഉദാഹരണവും ഉൾപ്പെടുത്തി', 'चरण-दर-चरण तर्क और उदाहरण शामिल किए'),
      localized(lang, 'Checked spelling, dates, and units', 'അക്ഷരശുദ്ധിയും യൂണിറ്റുകളും പരിശോധിച്ചു', 'वर्तनी और इकाइयों की जाँच की'),
    ],
  };
}

function builtinRevisionPlan(input: any) {
  const lang = pickLang(input?.language);
  const daysAhead = Math.min(14, Math.max(3, Number(input?.daysAhead) || 7));
  const dailyMinutes = Math.min(240, Math.max(20, Number(input?.dailyMinutes) || 60));
  const focusSubjects: string[] = Array.isArray(input?.focusSubjects) && input.focusSubjects.length
    ? input.focusSubjects.map(String)
    : ['Mathematics', 'Science', 'English'];
  const weakTopics: any[] = Array.isArray(input?.weakTopics) ? input.weakTopics : [];

  const summary = localized(
    lang,
    `Balanced ${daysAhead}-day revision plan (${dailyMinutes} mins/day) prioritizing your highest-need subjects first, followed by mixed timed practice and rest intervals.`,
    `നിങ്ങൾക്ക് കൂടുതൽ ശ്രദ്ധ ആവശ്യമുള്ള വിഷയങ്ങൾക്ക് മുൻഗണന നൽകുന്ന ${daysAhead} ദിവസത്തെ (ദിവസവും ${dailyMinutes} മിനിറ്റ്) പഠന ടൈംടേബിൾ തയ്യാറാണ്.`,
    `यह ${daysAhead}-दिन की (${dailyMinutes} मिनट/दिन) पुनरावृत्ति योजना आपके कमजोर विषयों को प्राथमिकता देते हुए संतुलित अभ्यास पर केंद्रित है।`,
  );

  const schedule = Array.from({ length: daysAhead }, (_, idx) => {
    const subj = focusSubjects[idx % focusSubjects.length];
    const weakMatch = weakTopics.find((w: any) => String(w.subject).toLowerCase() === subj.toLowerCase());
    const topicFocus = weakMatch?.weakestArea || `Core chapters & past questions (${subj})`;
    const isReviewDay = (idx + 1) % 3 === 0;
    return {
      day: `Day ${idx + 1}`,
      focusSubject: subj,
      durationMinutes: dailyMinutes,
      tasks: isReviewDay
        ? [
            localized(lang, `20 mins: Active recall quiz on ${subj} (${topicFocus})`, `20 മിനിറ്റ്: ${subj} (${topicFocus}) ക്വിസ് പ്രാക്ടീസ്`, `20 मिनट: ${subj} (${topicFocus}) पर अभ्यास क्विज़`),
            localized(lang, `25 mins: Re-solve 4 incorrect/tricky homework problems`, `25 മിനിറ്റ്: മുൻപ് തെറ്റിയ 4 ചോദ്യങ്ങൾ വീണ്ടും ചെയ്യുക`, `25 मिनट: पिछले कठिन/गलत प्रश्नों को फिर से हल करें`),
            localized(lang, `15 mins: Summarize formulas & keywords onto 1 revision card`, `15 മിനിറ്റ്: പ്രധാന പോയിന്റുകൾ ഒരു ചെറിയ കാർഡിൽ കുറിക്കുക`, `15 मिनट: मुख्य बिंदु एक रिवीजन कार्ड में लिखें`),
          ]
        : [
            localized(lang, `25 mins: Concept review of ${topicFocus}`, `25 മിനിറ്റ്: ${topicFocus} ആശയങ്ങൾ വായിച്ചു മനസ്സിലാക്കുക`, `25 मिनट: ${topicFocus} की मुख्य अवधारणाएँ दोहराएं`),
            localized(lang, `25 mins: Solve 5 practice questions without notes`, `25 മിനിറ്റ്: നോട്ട് നോക്കാതെ 5 ചോദ്യങ്ങൾ ചെയ്തു നോക്കുക`, `25 मिनट: बिना नोट्स देखे 5 अभ्यास प्रश्न हल करें`),
            localized(lang, `10 mins: Flashcard check & doubt note for teacher`, `10 മിനിറ്റ്: ഫ്ലാഷ്കാർഡ് പരിശോധനയും സംശയങ്ങൾ കുറിക്കലും`, `10 मिनट: फ्लैशकार्ड दोहराव और संदेह नोट करना`),
          ],
    };
  });

  const flashcards = focusSubjects.slice(0, 6).map((subj, idx) => ({
    id: `fc-${idx + 1}`,
    subject: subj,
    front: localized(
      lang,
      `What are the 3 core steps to score full marks in ${subj}?`,
      `${subj}-ൽ മുഴുവൻ മാർക്കും നേടാൻ ശ്രദ്ധിക്കേണ്ട 3 പ്രധാന കാര്യങ്ങൾ എന്തെല്ലാം?`,
      `${subj} में पूरे अंक पाने के 3 मुख्य कदम क्या हैं?`,
    ),
    back: localized(
      lang,
      `1) Define key terms accurately. 2) Show every working step clearly. 3) Add a real-world example or diagram with units.`,
      `1) കൃത്യമായ നിർവചനം എഴുതുക. 2) എല്ലാ ഘട്ടങ്ങളും വ്യക്തമാക്കുക. 3) ഉദാഹരണവും യൂണിറ്റും ചേർക്കുക.`,
      `1) सटीक परिभाषा लिखें। 2) सभी चरण स्पष्ट दिखाएं। 3) उदाहरण, चित्र और इकाइयाँ शामिल करें।`,
    ),
    tip: localized(
      lang,
      'Test yourself aloud before flipping this card.',
      'ഉത്തരം നോക്കുന്നതിന് മുമ്പ് മനസ്സിൽ ഒന്ന് പറഞ്ഞുനോക്കൂ.',
      'कार्ड पलटने से पहले उत्तर मन में दोहराएं।',
    ),
  }));

  return { summary, schedule, flashcards };
}

function builtinCareerGuide(input: any) {
  const lang = pickLang(input?.language);
  const topSubjects: string[] = Array.isArray(input?.topSubjects) && input.topSubjects.length ? input.topSubjects : ['Science', 'Mathematics'];
  const portfolioCategories: string[] = Array.isArray(input?.portfolioCategories) ? input.portfolioCategories : [];
  const interests = String(input?.interests || '').trim();

  const joined = `${topSubjects.join(' ')} ${portfolioCategories.join(' ')} ${interests}`.toLowerCase();
  const stemFit = /math|phys|chem|comp|tech|robot|code|sci/.test(joined);
  const bioFit = /bio|med|health|agri|env|chem/.test(joined);
  const commerceFit = /comm|econ|acc|bus|fin|math|lead/.test(joined);

  const overview = localized(
    lang,
    `Based on your strongest subjects (${topSubjects.join(', ') || 'core academics'})${portfolioCategories.length ? ` and portfolio achievements (${portfolioCategories.join(', ')})` : ''}, you show strong NEP 2020 multi-disciplinary potential.`,
    `നിങ്ങളുടെ മികച്ച വിഷയങ്ങളും (${topSubjects.join(', ')}) പോർട്ട്ഫോളിയോ നേട്ടങ്ങളും അനുസരിച്ച് NEP 2020 പ്രകാരം മികച്ച ഭാവി സാധ്യതകളുണ്ട്.`,
    `आपके मजबूत विषयों (${topSubjects.join(', ')}) और पोर्टफोलियो उपलब्धियों के आधार पर NEP 2020 के तहत आपके लिए बेहतरीन करियर विकल्प हैं।`,
  );

  const recommendedStreams = [
    {
      streamName: stemFit
        ? 'Science & Computing (PCM + AI/CS)'
        : bioFit
          ? 'Life Sciences & Healthcare (PCB + Biotech)'
          : commerceFit
            ? 'Commerce, Economics & FinTech'
            : 'Humanities, Design & Social Innovation',
      fitReason: localized(
        lang,
        `Aligns directly with your strength in ${topSubjects[0] || 'analytical reasoning'}${interests ? ` and your stated interest in ${interests}` : ''}.`,
        `നിങ്ങളുടെ ${topSubjects[0] || 'പഠനമികവ്'} മേഖലയുമായി ഇത് നേരിട്ട് യോജിക്കുന്നു.`,
        `यह आपकी ${topSubjects[0] || 'विश्लेषणात्मक'} क्षमता और रुचियों से सीधे मेल खाता है।`,
      ),
      suggestedSubjects: stemFit
        ? ['Physics', 'Chemistry', 'Mathematics', 'Computer Science / AI']
        : commerceFit
          ? ['Accountancy', 'Business Studies', 'Economics', 'Applied Mathematics']
          : ['History / Psychology', 'Economics', 'English Core', 'Design / Legal Studies'],
      careerPaths: stemFit
        ? ['Software / AI Engineer', 'Data Scientist', 'Robotics & Aerospace', 'Renewable Energy Engineer']
        : bioFit
          ? ['Medicine / Allied Health', 'Biotechnology Researcher', 'Environmental Scientist']
          : commerceFit
            ? ['Chartered Accountant / CFA', 'Product Management', 'FinTech & Data Analytics']
            : ['UX & Product Design', 'Public Policy & Civil Services', 'Law & Journalism'],
    },
    {
      streamName: 'NEP 2020 Interdisciplinary Vocational Track',
      fitReason: localized(
        lang,
        'Combines hands-on school portfolio projects with communication and problem-solving skills.',
        'പ്രായോഗിക പ്രോജക്ടുകളും ആശയവിനിമയ ശേഷിയും ഒരുമിപ്പിക്കുന്ന പഠനപാത.',
        'व्यावहारिक प्रोजेक्ट्स और संचार कौशल को जोड़ने वाला आधुनिक विकल्प।',
      ),
      suggestedSubjects: ['Communication Skills', 'Digital Literacy / Coding', 'Entrepreneurship'],
      careerPaths: ['Digital Product Builder', 'Educational Content Creator', 'Community & Sustainability Leader'],
    },
  ];

  const skillActionPlan = [
    localized(lang, 'Add 1 verified project or competition certificate to your Student Portfolio this term.', 'ഈ ടേമിൽ ഒരു പ്രോജക്റ്റോ മത്സര സർട്ടിഫിക്കറ്റോ Student Portfolio-യിൽ ചേർക്കുക.', 'इस सत्र में अपने Student Portfolio में कम से कम 1 प्रोजेक्ट या प्रमाणपत्र जोड़ें।'),
    localized(lang, 'Practice 20 minutes of structured problem-solving or writing outside regular textbooks each week.', 'ആഴ്ചയിൽ 20 മിനിറ്റ് പാഠപുസ്തകത്തിന് പുറത്തുള്ള പ്രായോഗിക പ്രശ്നപരിഹാരത്തിൽ ചെലവഴിക്കുക.', 'हर सप्ताह 20 मिनट पाठ्यपुस्तक से हटकर व्यावहारिक समस्या-समाधान का अभ्यास करें।'),
    localized(lang, 'Book a mentor or PTM review with your class teacher to align subject choices.', 'വിഷയ തിരഞ്ഞെടുപ്പിനായി ക്ലാസ് ടീച്ചറുമായി ഒരു മെന്റർ ചർച്ച ബുക്ക് ചെയ്യുക.', 'विषय चयन पर मार्गदर्शन के लिए अपने कक्षा शिक्षक के साथ परामर्श सत्र तय करें।'),
  ];

  return {
    overview,
    recommendedStreams,
    strengthsObserved: topSubjects.map(s => localized(lang, `Consistent engagement in ${s}`, `${s}-ൽ മികച്ച പ്രകടനം`, `${s} में अच्छा प्रदर्शन`)),
    skillActionPlan,
  };
}

function builtinProgressDigest(input: any) {
  const lang = pickLang(input?.language);
  const name = String(input?.studentName || 'Student');
  const avg = input?.overallAverage;
  const att = input?.attendanceRate;
  const pendingCount = Number(input?.pendingAssignmentsCount || 0);
  const weakAreas: string[] = Array.isArray(input?.weakSubjects) ? input.weakSubjects : [];

  const headline = localized(
    lang,
    `${name} Learning Snapshot: ${avg !== null && avg !== undefined ? `${avg}% average` : 'Progress building'} · ${att ?? 0}% attendance`,
    `${name} പഠന അവലോകനം: ${avg !== null && avg !== undefined ? `ശരാശരി ${avg}%` : 'പുരോഗതി തുടരുന്നു'} · ഹാജർ ${att ?? 0}%`,
    `${name} प्रगति सारांश: ${avg !== null && avg !== undefined ? `औसत ${avg}%` : 'प्रगति जारी'} · उपस्थिति ${att ?? 0}%`,
  );

  const digestBody = localized(
    lang,
    `Attendance stands at ${att ?? 0}% with ${pendingCount} pending homework task(s). ${weakAreas.length ? `Main focus areas for the next two weeks: ${weakAreas.join(', ')}.` : 'All tracked subjects are progressing steadily.'} Consistent daily 30-minute review will strengthen upcoming exam performance.`,
    `ഇതുവരെയുള്ള ഹാജർ ${att ?? 0}% ആണ്; ഇനി ${pendingCount} അസൈൻമെന്റുകൾ പൂർത്തിയാക്കാനുണ്ട്. ${weakAreas.length ? `അടുത്ത രണ്ടാഴ്ച കൂടുതൽ ശ്രദ്ധിക്കേണ്ട വിഷയങ്ങൾ: ${weakAreas.join(', ')}.` : 'എല്ലാ വിഷയങ്ങളിലും സ്ഥിരമായ പുരോഗതിയുണ്ട്.'} ദിവസവും 30 മിനിറ്റ് റിവിഷൻ പരീക്ഷാ വിജയം എളുപ്പമാക്കും.`,
    `उपस्थिति ${att ?? 0}% है और ${pendingCount} असाइनमेंट लंबित हैं। ${weakAreas.length ? `अगले दो सप्ताह के मुख्य फोकस विषय: ${weakAreas.join(', ')}।` : 'सभी विषयों में प्रगति संतोषजनक है।'} प्रतिदिन 30 मिनट का दोहराव आगामी परीक्षाओं में बड़ा सुधार लाएगा।`,
  );

  const nextThreeFocusActions = [
    pendingCount > 0
      ? localized(lang, `Complete ${pendingCount} pending assignment(s) before due date.`, `ബാക്കിയുള്ള ${pendingCount} അസൈൻമെന്റുകൾ സമയപരിധിക്ക് മുമ്പ് സമർപ്പിക്കുക.`, `नियत तिथि से पहले लंबित ${pendingCount} असाइनमेंट पूरे करें।`)
      : localized(lang, 'Stay ahead by reviewing tomorrow’s timetable topics tonight.', 'നാളത്തെ ക്ലാസ് വിഷയങ്ങൾ ഇന്ന് രാത്രി 15 മിനിറ്റ് മുൻകൂട്ടി വായിക്കുക.', 'कल की समय-सारिणी के विषय आज संक्षेप में दोहराएं।'),
    weakAreas.length
      ? localized(lang, `Take a 5-question AI practice quiz in ${weakAreas[0]}.`, `${weakAreas[0]}-ൽ 5 ചോദ്യങ്ങളുള്ള AI പ്രാക്ടീസ് ക്വിസ് ചെയ്തു നോക്കുക.`, `${weakAreas[0]} में 5 प्रश्नों की AI अभ्यास क्विज़ हल करें।`)
      : localized(lang, 'Attempt 1 timed revision quiz across your core subjects.', 'പ്രധാന വിഷയങ്ങളിൽ ഒരു സമയബന്ധിത പ്രാക്ടീസ് ക്വിസ് ചെയ്യുക.', 'मुख्य विषयों में एक समयबद्ध अभ्यास क्विज़ हल करें।'),
    localized(lang, 'Share wins & doubts during weekly check-in with teacher/parents.', 'സംശയങ്ങളും നേട്ടങ്ങളും അധ്യാപകരുമായും മാതാപിതാക്കളുമായും പങ്കുവെക്കുക.', 'अपने संदेह और उपलब्धियाँ शिक्षक तथा माता-पिता के साथ साझा करें।'),
  ];

  const whatsAppReadyText = `*${headline}*\n${digestBody}\n1. ${nextThreeFocusActions[0]}\n2. ${nextThreeFocusActions[1]}\n3. ${nextThreeFocusActions[2]}`;

  return { headline, digestBody, nextThreeFocusActions, whatsAppReadyText };
}

function builtinWellbeingCheckin(input: any) {
  const lang = pickLang(input?.language);
  const stressLevel = Number(input?.stressLevel || 3);
  const mood = String(input?.mood || 'OKAY').toUpperCase();
  const note = String(input?.note || '').toLowerCase();
  const needsCounselorPrompt = stressLevel >= 4 || mood === 'STRESSED' || mood === 'OVERWHELMED' || /anx|stress|panic|tire|sad|cry|fear|fail/.test(note);

  return {
    supportiveMessage: needsCounselorPrompt
      ? localized(
          lang,
          'Thank you for sharing honestly. Exam and homework pressure is completely normal—you do not have to carry it alone. Let us break your workload into tiny, calm steps and connect you with a trusted teacher or school counselor.',
          'സത്യസന്ധമായി പങ്കുവെച്ചതിന് നന്ദി. പരീക്ഷാ സമ്മർദ്ദമോ പഠനഭാരമോ തോന്നുന്നത് സ്വാഭാവികമാണ്—നിങ്ങൾ തനിച്ചല്ല. വലിയ ജോലികളെ ചെറിയ ഘട്ടങ്ങളായി തിരിക്കാനും അധ്യാപകന്റെയോ കൗൺസിലറുടെയോ സഹായം തേടാനും നമുക്ക് കഴിയും.',
          'ईमानदारी से साझा करने के लिए धन्यवाद। पढ़ाई या परीक्षा का तनाव महसूस होना स्वाभाविक है—आप अकेले नहीं हैं। आइए काम को छोटे, आसान कदमों में बाँटें और शिक्षक या काउंसलर से जुड़ें।',
        )
      : localized(
          lang,
          'Great job checking in with yourself today! Keep balancing focused 25-minute study blocks with short breaks, hydration, and proper sleep.',
          'ഇന്ന് സ്വയം വിലയിരുത്തിയത് വളരെ നല്ല ശീലമാണ്! 25 മിനിറ്റ് ശ്രദ്ധയോടെയുള്ള പഠനത്തിന് ശേഷം ചെറിയ ഇടവേളകളും നല്ല ഉറക്കവും ഉറപ്പാക്കുക.',
          'आज अपनी स्थिति साझा करना बहुत अच्छी आदत है! 25 मिनट की केंद्रित पढ़ाई के साथ छोटे विश्राम, पानी और अच्छी नींद का संतुलन बनाए रखें।',
        ),
    recommendedBreakPlan: [
      localized(lang, 'Use the 25-5 method: 25 mins single topic + 5 mins stretch/water break.', '25-5 രീതി: 25 മിനിറ്റ് പഠനം + 5 മിനിറ്റ് വിശ്രമം/വെള്ളം കുടിക്കൽ.', '25-5 नियम अपनाएं: 25 मिनट एक विषय + 5 मिनट आराम व पानी।'),
      localized(lang, 'Pick ONLY 1 priority task for today instead of worrying about the full week.', 'ആഴ്ച മുഴുവനുള്ള കാര്യങ്ങൾ ഓർത്ത് വിഷമിക്കാതെ ഇന്ന് ചെയ്യേണ്ട ഒറ്റ പ്രധാന കാര്യം തിരഞ്ഞെടുക്കുക.', 'पूरे सप्ताह की चिंता किए बिना आज के लिए केवल 1 प्राथमिकता वाला कार्य चुनें।'),
      localized(lang, 'Talk to a parent, class teacher, or friend if a topic feels stuck for more than 20 mins.', '20 മിനിറ്റിലധികം ഒരു സംശയത്തിൽ കുടുങ്ങിയാൽ അധ്യാപകനോടോ മാതാപിതാക്കളോടോ ചോദിക്കുക.', 'यदि किसी विषय में 20 मिनट से अधिक अटकें तो शिक्षक या माता-पिता से बात करें।'),
    ],
    counselorRecommended: needsCounselorPrompt,
  };
}

function builtinWritingCoach(input: any) {
  const lang = pickLang(input?.language);
  const taskType = String(input?.taskType || 'ESSAY').toUpperCase();
  const topic = String(input?.topic || 'Selected Topic').trim();
  const draft = String(input?.draft || '').trim();
  const words = draft ? draft.split(/\s+/).filter(Boolean).length : 0;

  return {
    coachingFeedback: words > 0
      ? localized(
          lang,
          `Your ${words}-word draft on "${topic}" is taking shape! As your writing coach, I will not rewrite it for you—instead, check how clearly your central claim/story arc stands out in the opening paragraph and connect each paragraph back to evidence.`,
          `"${topic}" എന്ന വിഷയത്തിലെ നിങ്ങളുടെ ${words} വാക്കുകളുള്ള ഡ്രാഫ്റ്റ് നന്നായിട്ടുണ്ട്. ഞാൻ നേരിട്ട് എഴുതിത്തരാൻ പകരമായി നിങ്ങളുടെ വാദങ്ങളും ആശയങ്ങളും കൂടുതൽ ശക്തമാക്കാനുള്ള മാർഗ്ഗനിർദ്ദേശങ്ങൾ തരാം.`,
          `"${topic}" पर आपका ${words} शब्दों का ड्राफ्ट अच्छा शुरू हुआ है। एक लेखन कोच के रूप में, मैं इसे आपके लिए नहीं लिखूंगा—आइए देखें कि आपका मुख्य तर्क और प्रमाण कितने स्पष्ट हैं।`,
        )
      : localized(
          lang,
          `Let us outline "${topic}" (${taskType.replace('_', ' ').toLowerCase()}) together before you write! Start with a strong opening hook, one clear central thesis or theme, and 2–3 concrete examples.`,
          `എഴുതുന്നതിന് മുമ്പ് "${topic}" എന്ന വിഷയത്തിന് വ്യക്തമായ ഒരു രൂപരേഖ (Outline) നമുക്ക് ഒരുമിച്ച് തയ്യാറാക്കാം.`,
          `लिखना शुरू करने से पहले "${topic}" के लिए एक स्पष्ट रूपरेखा (Outline) बनाते हैं!`,
        ),
    outline: [
      {
        section: localized(lang, '1. Opening Hook & Thesis / Direction', '1. ആമുഖവും പ്രധാന ആശയവും', '1. आकर्षक शुरुआत और मुख्य विचार'),
        purpose: localized(lang, 'Capture reader attention and state your central point clearly in 1–2 sentences.', 'വായനക്കാരുടെ ശ്രദ്ധ ആകർഷിച്ച് പ്രധാന ആശയം 2 വാക്യത്തിൽ വ്യക്തമാക്കുക.', 'पाठक का ध्यान खींचें और 1-2 वाक्यों में मुख्य विचार स्पष्ट करें।'),
        guidingQuestion: localized(lang, `What single question or vivid scene best introduces "${topic}"?`, `"${topic}" അവതരിപ്പിക്കാൻ ഏറ്റവും നല്ല ഉദാഹരണം ഏതാണ്?`, `"${topic}" को पेश करने के लिए सबसे प्रभावशाली प्रश्न या उदाहरण क्या है?`),
      },
      {
        section: localized(lang, '2. Evidence, Examples & Development', '2. തെളിവുകളും ഉദാഹരണങ്ങളും', '2. प्रमाण और उदाहरण'),
        purpose: localized(lang, 'Support your point with 2–3 concrete facts, personal reflections, or textual details.', '2-3 കൃത്യമായ ഉദാഹരണങ്ങളോ വസ്തുതകളോ ഉപയോഗിച്ച് വാദം ഉറപ്പിക്കുക.', '2-3 ठोस उदाहरणों या तथ्यों से अपने विचार को मजबूत करें।'),
        guidingQuestion: localized(lang, 'Which fact or experience proves why this matters?', 'ഇത് പ്രധാനമാണെന്ന് തെളിയിക്കുന്ന ഏത് ഉദാഹരണം ചേർക്കാം?', 'कौन-सा तथ्य या अनुभव आपके मुख्य बिंदु को सिद्ध करता है?'),
      },
      {
        section: localized(lang, '3. Counterpoint / Reflection & Conclusion', '3. മറുവശവും ഉപസംഹാരവും', '3. विपरीत दृष्टिकोण और निष्कर्ष'),
        purpose: localized(lang, 'Acknowledge another perspective (for essays/debates) and leave the reader with a memorable takeaway.', 'മറ്റൊരു കാഴ്ചപ്പാട് കൂടി പരിഗണിച്ച് ശക്തമായ ഉപസംഹാരത്തോടെ അവസാനിപ്പിക്കുക.', 'दूसरा दृष्टिकोण समझते हुए एक यादगार निष्कर्ष लिखें।'),
        guidingQuestion: localized(lang, 'What do you want the reader to remember most after the last line?', 'വായനക്കാരൻ അവസാന വരിക്ക് ശേഷം ഓർക്കേണ്ട പ്രധാന സന്ദേശം എന്താണ്?', 'अंतिम पंक्ति के बाद पाठक को कौन-सा मुख्य संदेश याद रहना चाहिए?'),
      },
    ],
    strengths: words >= 20
      ? [
          localized(lang, `Active drafting (${words} words) on "${topic}".`, `${words} വാക്കുകൾ സ്വന്തമായി എഴുതിയത് മികച്ച തുടക്കമാണ്.`, `"${topic}" पर ${words} शब्दों का मौलिक प्रयास।`),
          localized(lang, 'Good focus on expressing original voice rather than copy-pasting.', 'സ്വന്തം ശൈലിയിൽ എഴുതാൻ ശ്രമിച്ചത് അഭിനന്ദനാർഹമാണ്.', 'मौलिक सोच के साथ लिखने का अच्छा प्रयास।'),
        ]
      : [localized(lang, `Clear topic selected: "${topic}".`, `വ്യക്തമായ വിഷയം തിരഞ്ഞെടുത്തിട്ടുണ്ട്: "${topic}".`, `स्पष्ट विषय चुना गया है: "${topic}"।`)],
    revisionQuestions: [
      localized(lang, 'Can a reader identify your main point after reading only the first two sentences?', 'ആദ്യ രണ്ട് വാക്യങ്ങൾ വായിക്കുമ്പോൾ തന്നെ പ്രധാന ആശയം മനസ്സിലാകുന്നുണ്ടോ?', 'क्या पहली दो पंक्तियाँ पढ़ते ही मुख्य संदेश स्पष्ट हो जाता है?'),
      localized(lang, 'Where could you swap a vague adjective ("good", "nice") for a specific detail or verb?', 'സാധാരണ വാക്കുകൾക്ക് പകരം കൂടുതൽ കൃത്യമായ പദങ്ങൾ ഉപയോഗിക്കാൻ കഴിയുമോ?', 'सामान्य शब्दों की जगह अधिक सटीक और प्रभावशाली शब्द कहाँ जोड़े जा सकते हैं?'),
      ...(taskType === 'ADMISSIONS_ESSAY'
        ? [localized(lang, 'Does this paragraph show personal growth and initiative—not just list achievements?', 'നേട്ടങ്ങൾ എണ്ണുന്നതിന് പകരം നിങ്ങളുടെ വളർച്ചയും ചിന്തയും ഇതിൽ പ്രതിഫലിക്കുന്നുണ്ടോ?', 'क्या यह पैराग्राफ केवल उपलब्धियाँ गिनाने के बजाय आपके व्यक्तिगत विकास को दिखाता है?')]
        : []),
    ],
    styleAndToneTips: [
      localized(lang, 'Keep transition phrases ("For instance", "However", "Consequently") between paragraphs.', 'ഖണ്ഡികകൾ തമ്മിൽ ബന്ധിപ്പിക്കാൻ അനുയോജ്യമായ ലിങ്കിംഗ് പദങ്ങൾ ഉപയോഗിക്കുക.', 'अनुच्छेदों को जोड़ने के लिए उपयुक्त संयोजक शब्दों का प्रयोग करें।'),
      localized(lang, 'Read your draft aloud once—you will immediately hear run-on sentences.', 'എഴുതിയത് ഉറക്കെ വായിച്ചു നോക്കിയാൽ വലിയ വാക്യങ്ങളിലെ പിഴവുകൾ എളുപ്പം മനസ്സിലാകും.', 'अपना ड्राफ्ट जोर से पढ़कर देखें—अटपटे वाक्य तुरंत पकड़ में आएंगे।'),
    ],
  };
}

function builtinDebate(input: any) {
  const lang = pickLang(input?.language);
  const topic = String(input?.topic || 'School Smartphones Policy').trim();
  const stance = String(input?.stance || 'PRO').toUpperCase();
  const gradeBand = String(input?.gradeBand || 'MIDDLE').toUpperCase();
  const argument = String(input?.studentArgument || '').trim();
  const hasEvidence = /\d|percent|%|because|study|example|research|evidence|since|therefore/.test(argument.toLowerCase());
  const words = argument ? argument.split(/\s+/).filter(Boolean).length : 0;

  let score = 58;
  if (words >= 18) score += 14;
  if (words >= 40) score += 10;
  if (hasEvidence) score += 12;
  score = Math.min(96, score);

  const counterSide = stance === 'PRO' ? 'CON' : 'PRO';

  return {
    aiCounterArgument: localized(
      lang,
      `Interesting ${stance} opening on "${topic}"! Taking the ${counterSide} bench (${gradeBand.toLowerCase()} level): even when the main benefit holds true, critics argue we must weigh unintended consequences—such as unequal access, distraction, or implementation costs. How would your ${stance} case handle that real-world tradeoff?`,
      `"${topic}" എന്ന വിഷയത്തിൽ നിങ്ങളുടെ ${stance} വാദം നന്നായി അവതരിപ്പിച്ചു! എതിർപക്ഷത്ത് (${counterSide}) നിന്നാൽ, ഇതിലെ പ്രായോഗിക വെല്ലുവിളികളും തുല്യമായ അവസരങ്ങളുടെ കുറവും പരിഗണിക്കേണ്ടി വരും. ഈ മറുവാദത്തെ നിങ്ങൾ എങ്ങനെ നേരിടും?`,
      `"${topic}" पर आपका ${stance} तर्क अच्छा है! यदि मैं ${counterSide} पक्ष से देखूं, तो इसके अनपेक्षित प्रभाव, संसाधनों की लागत या असमान पहुँच जैसी चुनौतियाँ सामने आती हैं। आप इस प्रति-तर्क का जवाब कैसे देंगे?`,
    ),
    argumentScore: score,
    strengthsInYourPoint: [
      words >= 15
        ? localized(lang, 'Stated a clear position cleanly in complete sentences.', 'വ്യക്തമായ നിലപാട് നല്ല വാക്യങ്ങളിൽ അവതരിപ്പിച്ചു.', 'आपने अपना पक्ष स्पष्ट और पूरे वाक्यों में रखा।')
        : localized(lang, `Entered the debate on "${topic}" with a focused stance (${stance}).`, `വ്യക്തമായ പക്ഷം (${stance}) തിരഞ്ഞെടുത്ത് സംവാദം തുടങ്ങി.`, `${stance} पक्ष चुनकर सार्थक शुरुआत की।`),
      ...(hasEvidence ? [localized(lang, 'Included reasoning/cause-and-effect connectors to justify your claim.', 'വാദം തെളിയിക്കാൻ കാരണങ്ങളും ഉദാഹരണങ്ങളും ഉൾപ്പെടുത്തി.', 'तर्क को सिद्ध करने के लिए कारण या उदाहरण का उपयोग किया।')] : []),
    ],
    logicAndEvidenceFeedback: [
      hasEvidence
        ? localized(lang, 'Strengthen further by anticipating the strongest counter-example and addressing it directly.', 'ഏറ്റവും ശക്തമായ എതിർവാദത്തെ മുൻകൂട്ടി കണ്ടു മറുപടി നൽകുക.', 'सबसे मजबूत प्रति-उदाहरण का पहले से उत्तर देकर अपना तर्क और पुख्ता करें।')
        : localized(lang, 'Add concrete evidence (a real-world case, statistic, or school example) after "because..." to boost persuasiveness.', 'നിങ്ങളുടെ വാദത്തിന് ബലം നൽകാൻ ഒരു യഥാർത്ഥ ഉദാഹരണമോ കണക്കോ കൂടി ചേർക്കുക.', 'अपने तर्क को मजबूत बनाने के लिए एक ठोस तथ्य, आंकड़ा या वास्तविक उदाहरण जोड़ें।'),
      localized(lang, 'Watch out for over-generalizations ("everyone", "always", "never")—qualifying claims makes them harder to rebut.', '"എല്ലാവരും", "ഒരിക്കലും" തുടങ്ങിയ പൊതുവൽക്കരണങ്ങൾ ഒഴിവാക്കി കൃത്യമായ സാഹചര്യങ്ങൾ പറയുക.', '"हमेशा" या "सब लोग" जैसे व्यापक दावों से बचें और सटीक प्रमाण दें।'),
    ],
    nextChallengePrompt: localized(
      lang,
      `Rebuttal Challenge: Acknowledge one concern from the ${counterSide} side and defend your ${stance} position with a specific example.`,
      `അടുത്ത ഘട്ടം: ${counterSide} പക്ഷത്തെ ഒരു ആശങ്ക അംഗീകരിച്ചുകൊണ്ട് തന്നെ നിങ്ങളുടെ ${stance} വാദം ഒരു ഉദാഹരണത്തിലൂടെ സമർത്ഥിക്കുക.`,
      `अगली चुनौती: ${counterSide} पक्ष की एक चिंता को स्वीकार करते हुए किसी ठोस उदाहरण से अपने ${stance} तर्क का बचाव करें।`,
    ),
  };
}

function builtinRoleplay(input: any) {
  const lang = pickLang(input?.language);
  const name = String(input?.characterName || 'Dr. A.P.J. Abdul Kalam').trim();
  const message = String(input?.message || '').trim();
  const lower = name.toLowerCase();

  let eraOrWork = 'History & Science Heritage';
  let personaIntro = `Greetings, young learner! As ${name}, I am delighted to explore your question about "${message.slice(0, 90)}".`;

  if (/kalam|abdul/.test(lower)) {
    eraOrWork = 'Aerospace Scientist & 11th President of India (1931–2015)';
    personaIntro = localized(
      lang,
      `Greetings, dear student! From my days building rockets at ISRO and dreaming in Rameswaram, remember: dreaming big paired with persistent curiosity turns tough setbacks into launchpads. Regarding your question—let us examine the science, discipline, and purpose behind it together!`,
      `പ്രിയ വിദ്യാർത്ഥി, നമസ്കാരം! രാമേശ്വരത്തെ എന്റെ ബാല്യകാലവും ഐഎസ്ആർഒയിലെ റോക്കറ്റ് പരീക്ഷണങ്ങളും എന്നെ പഠിപ്പിച്ചത് സ്വപ്നങ്ങൾക്കൊപ്പം കഠിനാധ്വാനവും ജിജ്ഞാസയും ഉണ്ടെങ്കിൽ ഏത് പ്രതിസന്ധിയും വിജയമാക്കാം എന്നാണ്.`,
      `प्रिय विद्यार्थी, नमस्कार! रामेश्वरम से इसरो तक की मेरी यात्रा ने मुझे सिखाया कि बड़े सपनों और निरंतर जिज्ञासा से हर कठिनाई को सफलता की सीढ़ी बनाया जा सकता है। आइए आपके प्रश्न पर गहराई से विचार करें!`,
    );
  } else if (/curie|marie/.test(lower)) {
    eraOrWork = 'Pioneer of Radioactivity · Dual Nobel Laureate (1867–1934)';
    personaIntro = localized(
      lang,
      `Bonjour, fellow explorer! Nothing in life is to be feared—it is only to be understood. In my modest Paris laboratory, careful measurement and patience mattered more than expensive equipment. How would you test your question through an observation or experiment?`,
      `നമസ്കാരം! ജീവിതത്തിൽ ഒന്നിനെയും ഭയപ്പെടേണ്ടതില്ല, അവയെ ശാസ്ത്രീയമായി മനസ്സിലാക്കുകയാണ് വേണ്ടത്. സൂക്ഷ്മമായ നിരീക്ഷണവും ക്ഷമയുമാണ് പരീക്ഷണശാലയിലെ ഏറ്റവും വലിയ ശക്തി.`,
      `नमस्कार! जीवन में किसी भी चीज़ से डरने की नहीं, बल्कि उसे समझने की ज़रूरत है। मेरी प्रयोगशाला में सटीक अवलोकन और धैर्य ही सबसे बड़ी शक्ति थे।`,
    );
  } else if (/lovelace|ada/.test(lower)) {
    eraOrWork = 'First Computer Programmer & Mathematician (1815–1852)';
    personaIntro = localized(
      lang,
      `Good day! Working with Charles Babbage's Analytical Engine showed me that machines follow exact patterns and poetry of logic—whether computing numbers or composing music. Tell me, how would you break your question down into clear step-by-step instructions?`,
      `നമസ്കാരം! കമ്പ്യൂട്ടറുകൾ കേവലം അക്കങ്ങൾ മാത്രമല്ല, കൃത്യമായ യുക്തിയുടെ ഘട്ടങ്ങളിലൂടെ സർഗ്ഗാത്മകമായ ആശയങ്ങളും നിർമ്മിക്കാൻ കഴിവുള്ളവയാണ്.`,
      `नमस्कार! एनालिटिकल इंजन के साथ काम करते हुए मैंने सीखा कि तर्क और चरणबद्ध निर्देशों से मशीनें गणित ही नहीं, संगीत और विचार भी गढ़ सकती हैं।`,
    );
  } else if (/gandhi|mahatma/.test(lower)) {
    eraOrWork = 'Leader of Indian Independence & Nonviolent Satyagraha (1869–1948)';
    personaIntro = localized(
      lang,
      `Namaste. True education draws out the best in mind, body, and spirit—guided by truth (Satya) and courage without hatred. Reflecting on your question, what ethical principle or community responsibility do you see at the heart of it?`,
      `നമസ്കാരം. സത്യത്തിലും അഹിംസയിലും അധിഷ്ഠിതമായ വിദ്യാഭ്യാസമാണ് മനസ്സിനെയും ശരീരത്തെയും ആത്മാവിനെയും ഉണർത്തുന്നത്.`,
      `नमस्ते। सच्ची शिक्षा वही है जो सत्य और अहिंसा के मार्ग पर चलकर मन, बुद्धि और चरित्र का सर्वश्रेष्ठ विकास करे।`,
    );
  } else if (/lakshmibai|rani|jhansi/.test(lower)) {
    eraOrWork = 'Queen of Jhansi & Freedom Heroine (1828–1858)';
    personaIntro = localized(
      lang,
      `Courage is shaped by preparation and conviction long before a battle arrives. From Jhansi's fort to today's classrooms, self-reliance and fearlessness belong to every learner. What question about leadership or history would you like to ask me?`,
      `തയ്യാറെടുപ്പും ഉറച്ച ബോധ്യവുമാണ് ധൈര്യത്തിന്റെ അടിസ്ഥാനം. ചരിത്രത്തെയും നേതൃത്വത്തെയും കുറിച്ച് നിങ്ങൾക്ക് എന്താണ് അറിയേണ്ടത്?`,
      `साहस की नींव तैयारी और दृढ़ विश्वास से पड़ती है। इतिहास और नेतृत्व के बारे में आप क्या जानना चाहते हैं?`,
    );
  } else if (/newton/.test(lower)) {
    eraOrWork = 'Mathematician, Physicist & Astronomer (1643–1727)';
    personaIntro = localized(
      lang,
      `Welcome to my study! Whether an apple falls or a planet orbits the Sun, the same mathematical laws of motion and gravity bind them together. Which force or motion in your question are you trying to explain?`,
      `നമസ്കാരം! ഭൂമിയിൽ വീഴുന്ന ആപ്പിളിനെയും സൂര്യനെ ചുറ്റുന്ന ഗ്രഹങ്ങളെയും നിയന്ത്രിക്കുന്നത് ഒരേ ഭൗതികശാസ്ത്ര നിയമങ്ങളാണ്.`,
      `नमस्कार! सेब के गिरने से लेकर ग्रहों की कक्षा तक, गति और गुरुत्वाकर्षण के समान नियम प्रकृति को बांधते हैं।`,
    );
  } else if (/tagore|rabindranath/.test(lower)) {
    eraOrWork = 'Poet, Philosopher & Educator · Nobel Laureate (1861–1941)';
    personaIntro = localized(
      lang,
      `Greetings from Santiniketan! Learning blooms best outdoors under open skies where curiosity is free from fear. As we discuss your prompt, look for both the logic and the human story inside it.`,
      `ശാന്തിനികേതനിൽ നിന്ന് ആശംസകൾ! ഭയമില്ലാത്തതും പ്രകൃതിയോടിണങ്ങിയതുമായ അന്തരീക്ഷത്തിലാണ് യഥാർത്ഥ അറിവ് വിരിയുന്നത്.`,
      `शांतिनिकेतन से शुभकामनाएँ! भय-मुक्त और जिज्ञासा से भरे वातावरण में ही सच्चा ज्ञान खिलता है।`,
    );
  }

  return {
    eraOrWork,
    inCharacterReply: personaIntro,
    historicalContextNote: localized(
      lang,
      `Historical Simulation Note: ${name} (${eraOrWork}) responds in character to bring curriculum concepts to life. Cross-check dates and facts with your textbook.`,
      `ചരിത്ര സിമുലേഷൻ കുറിപ്പ്: പാഠഭാഗങ്ങൾ ജീവസ്സുറ്റതാക്കാൻ ${name} കഥാപാത്രമായി സംസാരിക്കുന്നു. തീയതികളും വസ്തുതകളും പാഠപുസ്തകവുമായി ഒത്തുനോക്കുക.`,
      `ऐतिहासिक भूमिका नोट: सीखने को रोचक बनाने के लिए ${name} पात्र के रूप में संवाद कर रहे हैं। तथ्यों और तिथियों का मिलान अपनी पाठ्यपुस्तक से करें।`,
    ),
    suggestedQuestions: [
      localized(lang, `What was the biggest failure or obstacle you overcame in your work?`, `നിങ്ങളുടെ ജീവിതത്തിൽ നേരിട്ട ഏറ്റവും വലിയ പ്രതിസന്ധി എന്തായിരുന്നു?`, `अपने जीवन की सबसे बड़ी चुनौती या असफलता से आपने क्या सीखा?`),
      localized(lang, `How would you apply your ideas to solve a problem in today's India?`, `ഇന്നത്തെ കാലത്തെ ഒരു പ്രശ്നം പരിഹരിക്കാൻ നിങ്ങളുടെ ആശയം എങ്ങനെ ഉപയോഗിക്കും?`, `आज के समय की किसी समस्या को हल करने के लिए आप अपने विचार कैसे लागू करेंगे?`),
      localized(lang, `What advice do you have for a school student starting out today?`, `ഇന്നത്തെ സ്കൂൾ വിദ്യാർത്ഥികൾക്ക് നൽകാനുള്ള ഉപദേശം എന്താണ്?`, `आज के स्कूली छात्रों के लिए आपकी सबसे महत्वपूर्ण सलाह क्या है?`),
    ],
  };
}

function builtinCodeTutor(input: any) {
  const lang = pickLang(input?.language);
  const codeLang = String(input?.codeLanguage || 'Python');
  const code = String(input?.codeSnippet || '').trim();
  const question = String(input?.question || '').trim();

  const lines = code ? code.split(/\r?\n/) : [];
  const offByOneHint = /<=\s*[a-zA-Z_]+\.length|range\s*\([^)]*\+1\)|\[.*length\]/.test(code);
  const assignmentInIf = /\bif\s*\([^=]*[^=!<>]=[^=][^)]*\)/.test(code);
  const missingReturn = /def |function /.test(code) && !/\breturn\b/.test(code);

  const hints: string[] = [];
  if (assignmentInIf) {
    hints.push(localized(lang, 'Check your `if (...)` condition: is there a single `=` (assignment) where `==` or `===` (comparison) was intended?', '`if` വ്യവസ്ഥയിൽ `==` ഉപയോഗിക്കേണ്ട സ്ഥലത്ത് ഒറ്റ `=` വന്നിട്ടുണ്ടോ എന്ന് പരിശോധിക്കുക.', 'अपनी `if` शर्त जांचें: क्या तुलना के लिए `==` या `===` के बजाय एक `=` लिखा गया है?'));
  }
  if (offByOneHint) {
    hints.push(localized(lang, 'Watch loop boundaries: arrays/lists start at index 0 and end at `length - 1` (`< length`, not `<= length`).', 'ലൂപ്പ് പരിധി ശ്രദ്ധിക്കുക: അറേ ഇൻഡക്സ് 0 മുതൽ `length - 1` വരെയാണ്.', 'लूप की सीमा देखें: ऐरे/लिस्ट इंडेक्स 0 से शुरू होकर `length - 1` तक जाती है।'));
  }
  if (missingReturn) {
    hints.push(localized(lang, 'Check whether your function computes a value inside but needs an explicit `return` statement to send it back.', 'ഫംഗ്ഷന്റെ ഉള്ളിൽ കണക്കുകൂട്ടിയ ഫലം പുറത്തേക്ക് അയക്കാൻ `return` സ്റ്റേറ്റ്മെന്റ് ഉണ്ടോ എന്ന് നോക്കൂ.', 'जांचें कि क्या आपके फ़ंक्शन को परिणाम वापस भेजने के लिए `return` लिखने की आवश्यकता है।'));
  }
  if (!hints.length) {
    hints.push(
      localized(lang, `Trace variables line-by-line across the first two iterations in your ${codeLang} code for "${question.slice(0, 60)}".`, `${codeLang} കോഡിലെ വേരിയബിളുകളുടെ വില ഓരോ വരിയിലും മാറുന്നത് എഴുതി നോക്കൂ.`, `अपने ${codeLang} कोड की पहली दो पुनरावृत्तियों में वेरिएबल्स के मान पंक्ति-दर-पंक्ति ट्रेस करें।`),
      localized(lang, 'Test edge inputs: empty input `0`, negative numbers, or single-element lists.', '0, നെഗറ്റീവ് സംഖ്യകൾ അല്ലെങ്കിൽ ഒറ്റ എലമെന്റ് ലിസ്റ്റ് പോലുള്ള പ്രത്യേക ഇൻപുട്ടുകൾ പരീക്ഷിക്കുക.', 'शून्य, ऋणात्मक संख्या या खाली इनपुट जैसे एज-केस परखें।'),
    );
  }

  return {
    diagnosisSummary: localized(
      lang,
      `Let us debug this ${codeLang} logic together${lines.length ? ` (${lines.length} lines analyzed)` : ''}! Instead of pasting a finished rewrite, walk through these targeted checkpoints to spot the root cause yourself.`,
      `ഈ ${codeLang} കോഡ് നമുക്ക് ഒരുമിച്ച് പരിശോധിക്കാം. പൂർണ്ണമായ ഉത്തരം കോപ്പി ചെയ്യുന്നതിന് പകരം ഈ സൂചനകൾ വെച്ച് തെറ്റ് സ്വയം കണ്ടെത്താൻ ശ്രമിക്കൂ.`,
      `आइए इस ${codeLang} लॉजिक को साथ में डीबग करें। सीधे पूरा कोड देने के बजाय नीचे दिए चरणों से स्वयं त्रुटि खोजें।`,
    ),
    socraticDebuggingHints: hints,
    traceWalkthrough: [
      localized(lang, '1. Write down initial variable values BEFORE the first loop/if-statement runs.', '1. ആദ്യ ലൂപ്പിന് മുമ്പുള്ള വേരിയബിളുകളുടെ വില എഴുതുക.', '1. पहले लूप या शर्त से पहले वेरिएबल के शुरुआती मान लिखें।'),
      localized(lang, '2. Dry-run step by step on a small 3-item input on paper.', '2. ചെറിയൊരു 3-സംഖ്യ ഇൻപുട്ട് ഉപയോഗിച്ച് പേപ്പറിൽ ചെയ്തു നോക്കുക.', '2. छोटे 3-तत्व वाले इनपुट पर कागज़ पर ड्राई-रन करें।'),
      localized(lang, '3. Print intermediate values right before the unexpected output appears.', '3. പ്രതീക്ഷിച്ച ഫലം കിട്ടാത്ത സ്ഥലത്തിന് തൊട്ടുമുമ്പ് `print`/`console.log` വെച്ച് പരിശോധിക്കുക.', '3. गलत आउटपुट आने से ठीक पहले वेरिएबल प्रिंट करके जांचें।'),
    ],
    conceptRefresher: localized(
      lang,
      `${codeLang} programs succeed when data types, loop stopping conditions, and function inputs/outputs match cleanly.`,
      `${codeLang}-ൽ ഡാറ്റാ ടൈപ്പുകളും ലൂപ്പ് അവസാനിക്കുന്ന വ്യവസ്ഥകളും കൃത്യമാകുമ്പോഴാണ് പ്രോഗ്രാം ശരിയായി പ്രവർത്തിക്കുന്നത്.`,
      `${codeLang} में डेटा टाइप, लूप की समाप्ति शर्त और फ़ंक्शन इनपुट/आउटपुट का सही मेल आवश्यक है।`,
    ),
    nextExperimentPrompt: localized(
      lang,
      'Try predicting the output for one boundary test case first, then run your edit and share what changed!',
      'ഒരു ചെറിയ ടെസ്റ്റ് കേസിന്റെ ഫലം ആദ്യം ഊഹിച്ച ശേഷം കോഡ് തിരുത്തി പ്രവർത്തിപ്പിച്ചു നോക്കൂ!',
      'पहले एक छोटे टेस्ट केस का आउटपुट अनुमान लगाएं, फिर बदलाव चलाकर देखें क्या बदलता है!',
    ),
  };
}

function builtinParentHomeActivity(input: any) {
  const lang = pickLang(input?.language);
  const studentName = String(input?.studentName || 'your child').trim();
  const subject = String(input?.subject || 'Everyday Science & Math').trim();
  const goalFocus = String(input?.goalFocus || 'curiosity and confidence').trim();

  return {
    title: localized(
      lang,
      `15-Minute Home Learning Activity: ${subject} with ${studentName}`,
      `${studentName}-നോടൊപ്പമുള്ള 15 മിനിറ്റ് വീട്ടിലെ പഠന പ്രവർത്തനം (${subject})`,
      `${studentName} के साथ 15-मिनट की घरेलू गतिविधि (${subject})`,
    ),
    subject,
    discussionPrompts: [
      localized(lang, `"What was one surprising idea you noticed in ${subject} class this week?"`, `"ഈ ആഴ്ച ${subject} ക്ലാസ്സിൽ ഏറ്റവും കൗതുകം തോന്നിയ കാര്യം എന്താണ്?"`, `"इस सप्ताह ${subject} की कक्षा में सबसे रोचक बात क्या लगी?"`),
      localized(lang, `"Can you teach me one concept from ${subject} as if I am hearing it for the first time?"`, `"ആദ്യമായി കേൾക്കുന്ന ഒരാളോട് പറയുന്നതുപോലെ ${subject}-ലെ ഒരു ആശയം എന്നെ പഠിപ്പിക്കാമോ?"`, `"मुझे ${subject} की कोई एक बात ऐसे समझाओ जैसे मैं पहली बार सुन रहा हूँ?"`),
      localized(lang, `"Where did you feel stuck today, and what helped you stay calm and keep trying?"`, `"ഇന്ന് എവിടെയാണ് സംശയം തോന്നിയത്? അത് എങ്ങനെ മറികടന്നു?"`, `"आज कहाँ कठिनाई लगी और आपने धैर्य कैसे बनाए रखा?"`),
    ],
    handsOnActivitySteps: [
      localized(lang, `Spend 5 minutes spotting ${subject} around home (kitchen measurements, electricity bill, news graph, or garden plants) focused on ${goalFocus}.`, `വീട്ടിലെ അടുക്കള, ബിൽ, അല്ലെങ്കിൽ പൂന്തോട്ടം എന്നിവയുമായി ബന്ധപ്പെടുത്തി ${subject}-ലെ ആശയങ്ങൾ 5 മിനിറ്റ് നിരീക്ഷിക്കുക.`, `घर की रसोई, बिजली बिल या बगीचे में ${subject} से जुड़े 5-मिनट के व्यावहारिक उदाहरण खोजें।`),
      localized(lang, `Let ${studentName} sketch or explain 2 discoveries aloud without correcting too early.`, `${studentName} കണ്ടെത്തിയ 2 കാര്യങ്ങൾ വിശദീകരിക്കാൻ അവസരം നൽകുക.`, `${studentName} को अपनी खोज बिना टोके समझाने का अवसर दें।`),
      localized(lang, 'Celebrate effort first, then ask one gentle follow-up "why" or "what if" question together.', 'ശ്രമത്തെ അഭിനന്ദിച്ച ശേഷം "എന്തുകൊണ്ട്?" എന്നൊരു ചെറിയ ചോദ്യം കൂടി ചോദിക്കുക.', 'प्रयास की सराहना करें और फिर मिलकर एक "क्यों" या "अगर ऐसा हो तो" वाला प्रश्न पूछें।'),
    ],
    householdMaterials: [
      localized(lang, '1 blank notebook / scrap paper & pencil', 'ഒരു നോട്ട്ബുക്കും പെൻസിലും', 'एक खाली कॉपी और पेंसिल'),
      localized(lang, 'Household items (measuring cup, ruler, newspaper/bill, or phone timer)', 'വീട്ടിലുള്ള സാധനങ്ങൾ (അളവ് പാത്രം, സ്കെയിൽ, ബിൽ, ടൈമർ)', 'घरेलू वस्तुएँ (मापने का कप, स्केल, अखबार/बिल, टाइमर)'),
    ],
    encouragementTip: localized(
      lang,
      'Praise specific effort ("I noticed how carefully you checked each step") rather than only final scores—this builds NEP 2020 growth mindset.',
      'മാർക്കുകളേക്കാൾ കുട്ടിയുടെ പരിശ്രമത്തെയും ചിന്താരീതിയെയും അഭിനന്ദിക്കുന്നത് ആത്മവിശ്വാസം വളർത്തും.',
      'केवल अंकों के बजाय बच्चे के प्रयास और सोच की प्रक्रिया की सराहना करें।',
    ),
    collegeOrStreamNote: localized(
      lang,
      `Parent Planning Note: Keep a term-by-term log of ${studentName}'s genuine curiosities alongside exam averages—strong interest in ${subject} helps guide Class 11 stream, scholarship, and project choices early.`,
      `ഭാവി ആസൂത്രണം: മാർക്കുകൾക്കൊപ്പം ${studentName}-ന്റെ സ്വാഭാവിക താല്പര്യങ്ങളും രേഖപ്പെടുത്തി വെക്കുന്നത് 11-ാം ക്ലാസ് സ്ട്രീം തിരഞ്ഞെടുപ്പിനും സ്കോളർഷിപ്പുകൾക്കും സഹായകമാകും.`,
      `भविष्य मार्गदर्शन: अंकों के साथ ${studentName} की वास्तविक रुचियों का रिकॉर्ड रखें—यह आगे स्ट्रीम चयन, छात्रवृत्ति और प्रोजेक्ट योजना में मदद करता है।`,
    ),
  };
}

/* ==========================================================================
   Mehila – Mushroom Farm | Main script
   Vanilla ES6+. Everything lives inside this IIFE, so nothing leaks globally.
   Modules:
   1. Shared utilities
   2. Content data
   3. App state & persistence
   4. Motion preferences (pause animations)
   5. Navigation
   6. Mushroom explorer
   7. Learning route (home / farm)
   8. Tour: progress + stations (home simulations, farm check-offs)
   9. Summary quiz
   10. Discovery wall (Padlet instruction)
   11. SCORM 1.2 connection (LMS)
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     1. Shared utilities
     ------------------------------------------------------------------------ */
  const qs = (selector, root = document) => root.querySelector(selector);
  const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  // True when the user asked for less motion (OS setting or the page toggle)
  const isMotionReduced = () =>
    reducedMotionQuery.matches || document.documentElement.classList.contains('motion-paused');

  // Build an element with attributes and children, never parsing HTML strings
  function createElement(tag, attributes = {}, children = []) {
    const element = document.createElement(tag);
    Object.entries(attributes).forEach(([name, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (name === 'className') element.className = value;
      else if (name === 'text') element.textContent = value;
      else if (name === 'dataset') Object.assign(element.dataset, value);
      else element.setAttribute(name, value === true ? '' : value);
    });
    children.forEach((child) => {
      if (child) element.append(child);
    });
    return element;
  }

  // Build an <svg><use></svg> icon reference
  function createIcon(symbolId, className = 'icon') {
    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = document.createElementNS(svgNs, 'use');
    use.setAttribute('href', `#${symbolId}`);
    svg.append(use);
    return svg;
  }

  // Re-set live region text so repeated identical messages are still announced
  function announce(region, message) {
    if (!region) return;
    region.textContent = '';
    window.setTimeout(() => {
      region.textContent = message;
    }, 60);
  }

  function smoothScrollAndFocus(element, block = 'start') {
    if (!element) return;
    element.scrollIntoView({ behavior: isMotionReduced() ? 'auto' : 'smooth', block });
    element.focus({ preventScroll: true });
  }

  // localStorage wrapper that never throws (private mode, quota, corrupt JSON)
  const storage = {
    get(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* Storage unavailable – nothing to remove */
      }
    },
  };

  // Positions that change at run time (drag ghost, flashlight handle) are
  // written as rules of a constructed stylesheet, never as inline styles.
  const dynamicStyles = (() => {
    const rules = new Map();
    let sheet = null;
    let styleElement = null;
    if ('adoptedStyleSheets' in document && typeof CSSStyleSheet === 'function') {
      try {
        sheet = new CSSStyleSheet();
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      } catch {
        sheet = null;
      }
    }
    if (!sheet) {
      styleElement = document.createElement('style');
      document.head.append(styleElement);
    }
    return {
      set(key, rule) {
        rules.set(key, rule);
        const text = Array.from(rules.values()).join('\n');
        if (sheet) sheet.replaceSync(text);
        else styleElement.textContent = text;
      },
    };
  })();

  /* ---------- Form error helpers ---------- */

  // Mark a field (or group) invalid and show its message
  function setFieldError({ container, controls = [container], errorElement, message }) {
    container.classList.add('is-invalid');
    controls.forEach((control) => control.setAttribute('aria-invalid', 'true'));
    errorElement.textContent = message;
    errorElement.hidden = false;
  }

  function clearFieldError({ container, controls = [container], errorElement }) {
    container.classList.remove('is-invalid');
    controls.forEach((control) => control.removeAttribute('aria-invalid'));
    errorElement.textContent = '';
    errorElement.hidden = true;
  }

  /* ------------------------------------------------------------------------
     2. Content data
     ------------------------------------------------------------------------ */
  const MODES = ['home', 'farm'];

  const MODE_LABELS = {
    home: 'לומדים מהבית – סיור וירטואלי',
    farm: 'מבקרים בחווה – מלווה לסיור',
  };

  const WALL_INSTRUCTIONS = {
    farm: 'פגשתם פִּטְרִיָּה מיוחדת בחממה או ציירתם בעמדת היצירה? לחצו על כפתור הפלוס (+) בלוח שלמטה, צלמו או העלו ציור ושתפו עם כולם!',
    home: 'ציירתם פִּטְרִיָּה משלכם בעקבות הסיור הווירטואלי או פגשתם פִּטְרִיָּה בטבע? לחצו על כפתור הפלוס (+) בלוח שלמטה והוסיפו את היצירה שלכם לקיר!',
  };

  const NOTICES = {
    outsideLms: 'האתר פתוח מחוץ למערכת הלמידה. אפשר ללמוד ולתרגל, אבל התשובות והציון לא יישמרו.',
    reviewMode: 'מצב צפייה – התשובות לא יישמרו',
    browseMode: 'מצב תצוגה מקדימה – התשובות לא יישמרו',
  };

  const MUSHROOM_PARTS = [
    {
      key: 'mycelium',
      layers: ['layer-mycelium'],
      name: 'התַּפְטִיר',
      title: 'התַּפְטִיר – רשת החיים הנסתרת',
      description: 'מה שרואים מעל האדמה הוא רק קצה הקרחון. מתחת לפני השטח, בתוך מצע הגידול (אדמה לחה, עלים או גזע עץ), מסתתרת רשת ענקית של חוטים דקיקים הנקראים קורים.',
      role: 'התַּפְטִיר הוא הגוף הקבוע של הפִּטְרִיָּה. הקורים מפרקים חומרים אורגניים שבמצע וסופגים דרכם מים ומזון – ממש כמו שורש ומערכת עיכול יחד.',
    },
    {
      key: 'stem',
      layers: ['layer-stem'],
      name: 'הרֶגֶל',
      title: 'הרֶגֶל – הדרך למעלה',
      description: 'כשיורד גשם ויש מספיק לחות, קורי התַּפְטִיר מתלכדים ודוחפים החוצה את גוף הפרי – החלק הגלוי שאנחנו מכירים. הרֶגֶל היא העמוד היציב שנושא את הפִּטְרִיָּה כלפי מעלה.',
      role: 'להגביה את החלק העליון של הפִּטְרִיָּה מעל האדמה והעלים שנשרו, כדי לחשוף אותה לזרמי האוויר הפתוחים.',
    },
    {
      key: 'cap',
      layers: ['layer-cap'],
      name: 'הכּוֹבַע',
      title: 'הכּוֹבַע – הגג של גוף הפרי',
      description: 'החלק הרחב שנפתח בראש הרֶגֶל כמו מטרייה, ומעניק לפִּטְרִיָּה את הצורה המוכרת שלה.',
      role: 'להגן על החלקים העדינים שמתחתיו מפני טיפות גשם ישירות (שהיו שוטפות את הנְבָגִים ישר לבוץ) ומפני התייבשות בשמש. שימו לב לחלק התחתון של הכּוֹבַע – שם מסתתר מנגנון ההפצה.',
    },
    {
      key: 'spores',
      layers: ['layer-gills', 'layer-spores'],
      name: 'הנְבָגִים',
      title: 'הנְבָגִים – זרעים קטנטנים של הפִּטְרִיָּה',
      description: 'מתחת לכּוֹבַע מסתתרות שורות צפופות של מחיצות דקות הנקראות דפים, ועליהן נוצרים מיליוני נְבָגִים זעירים שבלתי אפשרי לראות בעין.',
      role: 'כשהנְבָגִים בשלים, הם משתחררים מהדפים, נתפסים במשב רוח קל ונישאים למרחק. נבג שנוחת על מצע גידול לח ועשיר מתחיל להצמיח רשת תַּפְטִיר חדשה לגמרי.',
    },
  ];

  // Station 1 (home): the two bags on the shelf, in SVG user units
  const INCUBATION_BAGS = {
    young: {
      name: 'השקית הצעירה',
      box: { x1: 258, x2: 390, y1: 84, y2: 240 },
      center: { x: 324, y: 168 },
      temperature: 22,
      message: 'הקורים רק התחילו להתעורר! השקית עדיין חומה כי התַּפְטִיר עוד צעיר וקטן.',
      reveal: 'אלומת הפנס חושפת בתוך הקש החום חוטים לבנים בודדים ודקיקים שרק מתחילים להתפשט.',
    },
    mature: {
      name: 'השקית הבוגרת',
      box: { x1: 70, x2: 202, y1: 84, y2: 240 },
      center: { x: 136, y: 168 },
      temperature: 28,
      message: 'חמים למגע! התַּפְטִיר מפרק עכשיו את המצע במרץ ומייצר אנרגיה – ממש כמו תנור קטן.',
      reveal: 'אלומת הפנס חושפת רשת קורים לבנה, סבוכה וזוהרת שעוטפת כל פיסה של קש.',
    },
  };

  const STATION_TEXT = {
    s1Idle: 'הזיזו את הפנס אל אחת השקיות כדי לגלות מה מסתתר בתוכה.',
    s2Mirror: 'הצצתם מתחת לפִּטְרִיָּה! הדפים הצפופים האלו נראים כמו דפים של ספר פתוח – כך הפִּטְרִיָּה מייצרת מיליוני נְבָגִים בתוך מקום קטן.',
    s2Tap: 'וואו! תראו את הדפס הנְבָגִים שנשאר על הנייר. בטבע, משב רוח קל לוקח את הנְבָגִים האלו למרחק כדי שיצמיחו פטריות חדשות!',
    s3Pull: 'אופס! משיכה חזקה תולשת החוצה את התַּפְטִיר ופוגעת במפעל המזון של הפִּטְרִיָּה. נסו סיבוב עדין כדי לשמור עליו לדור הבא!',
    s3Twist: 'כל הכבוד! ניתקתם רק את גוף הפרי הזמני, ורשת התַּפְטִיר נשארה שלמה בפנים כדי להצמיח בקרוב עוד פטריות.',
  };

  const QUIZ = {
    q1CorrectValue: 'mycelium',
    q1Letters: { mycelium: 'a', cap: 'b', spores: 'c' },
    words: ['תַּפְטִיר', 'רֶגֶל וכּוֹבַע', 'נְבָגִים', 'עָלִים'],
    slotAnswers: ['תַּפְטִיר', 'רֶגֶל וכּוֹבַע', 'נְבָגִים'],
    // LMS report keys (SCORM_SPEC part 4): English, no spaces, no Hebrew
    wordKeys: { 'תַּפְטִיר': 'mycelium', 'רֶגֶל וכּוֹבַע': 'stem_cap', 'נְבָגִים': 'spores', 'עָלִים': 'leaves' },
    favoriteLetters: { 1: 'a', 2: 'b', 3: 'c' },
    modeLetters: { home: 'a', farm: 'b' },
    slotIds: ['Q2a_mycelium_network', 'Q2b_fruit_body', 'Q2c_spores_spread'],
    pointsPerAnswer: 25,
    maxScore: 100,
    passingScore: 60,   // passed from 60 and up (SCORM_SPEC part 5)
    messages: {
      missing: 'רגע, שכחתם למלא כאן לפני הבדיקה.',
      invalidName: 'נא להזין שם תקין (לפחות 2 אותיות) כדי שנוכל לברך אתכם בסיום.',
      q1Missing: 'בחרו אחת מהתשובות שלמעלה כדי לבדוק.',
      q1NoMode: 'כדי לענות על שאלה 1 בחרו קודם מסלול למידה בסיור.',
      q2Missing: 'נשאר משפט שעדיין לא השלמתם – בחרו מילה מהמאגר עבור כל חלל ריק.',
    },
    feedback: {
      correctBadge: 'כל הכבוד!',
      wrongBadge: 'לא נורא, בואו ננסה שוב',
      partialBadge: (count) => `כמעט מושלם! השלמתם ${count} מתוך 3 נכון`,
      q1Correct: {
        home: 'בול! בדיוק כמו שראינו באיור – התַּפְטִיר הוא הרשת הלבנה שפועלת מתחת לפני השטח ומזינה את הפִּטְרִיָּה כולה.',
        farm: 'בול! בדיוק כמו השקית החמימה שהארתם עליה בחדר הדגירה – התַּפְטִיר מפרק מזון ומזין את הפִּטְרִיָּה כולה.',
      },
      q1Wrong: {
        home: 'לא מדויק – הציצו שוב בחלק הלבן שמתחת לאדמה באיור למעלה ונסו לבחור מחדש.',
        farm: 'לא מדויק – נזכרים בשקית הלבנה שראינו בתחנה 1? נסו לבחור שוב מה התפקיד שלה.',
      },
      q2Correct: 'מעולה! חיברתם את כל מחזור החיים של הפִּטְרִיָּה – מהרשת שבאדמה ועד לנְבָגִים שעפים ברוח.',
      q2Partial: 'הסתכלו שוב על המשפטים המסומנים – נסו להחליף את המילה מהמאגר ולבדוק שוב!',
      q2Wrong: 'כמעט! שימו לב מה גדל מתחת לאדמה, מה עולה למעלה אחרי הגשם ומה עף ברוח.',
    },
    status: {
      initial: 'קודם בודקים את התשובות, ואז אפשר להגיש.',
      ready: 'בדקנו! אפשר להגיש עכשיו, או לתקן ולבדוק שוב.',
      changed: 'שיניתם תשובה – לחצו שוב על "בדיקת תשובות" לפני ההגשה.',
      unavailable: 'במצב הזה של מערכת הלמידה אי אפשר להגיש.',
      checkNotSaved: 'הבדיקה לא נשמרה במערכת הלמידה. אפשר לבדוק שוב.',
      submittedLms: 'התשובות הוגשו ונשמרו במערכת הלמידה!',
      submittedLocal: 'ההגשה לא נשמרה, כי האתר פתוח מחוץ למערכת הלמידה.',
      failed: 'השמירה במערכת נכשלה, נסו להגיש שוב.',
    },
  };

  /* ------------------------------------------------------------------------
     3. App state & persistence
     ------------------------------------------------------------------------ */
  const STORAGE_KEYS = {
    mode: 'mehila.mode.v2',
    stations: 'mehila.stations.v2',
    quiz: 'mehila.quiz.v2',
    motion: 'mehila.motionPaused',
    textSize: 'mehila.textSize',
  };

  const app = {
    mode: null,          // 'home' | 'farm' | null
    modeLocked: false,   // LMS only: locked after interactions.0 was written
    stations: { home: [false, false, false], farm: [false, false, false] },
    quiz: null,          // Saved quiz state (answers, score, completed)
  };

  const isValidMode = (mode) => MODES.includes(mode);

  function emit(name, detail = {}) {
    document.dispatchEvent(new CustomEvent(`mehila:${name}`, { detail }));
  }

  function sanitizeStations(value) {
    const clean = { home: [false, false, false], farm: [false, false, false] };
    if (!value || typeof value !== 'object') return clean;
    MODES.forEach((mode) => {
      if (Array.isArray(value[mode])) clean[mode] = [0, 1, 2].map((index) => Boolean(value[mode][index]));
    });
    return clean;
  }

  // Standalone: everything lives in localStorage. In the LMS, cmi.suspend_data
  // (read in initScorm) wins over localStorage.
  function loadLocalState() {
    const savedMode = storage.get(STORAGE_KEYS.mode, null);
    app.mode = isValidMode(savedMode) ? savedMode : null;
    app.stations = sanitizeStations(storage.get(STORAGE_KEYS.stations, null));
    const quiz = storage.get(STORAGE_KEYS.quiz, null);
    app.quiz = quiz && typeof quiz === 'object' ? quiz : null;
  }

  function saveMode() {
    storage.set(STORAGE_KEYS.mode, app.mode);
  }

  function saveStations() {
    storage.set(STORAGE_KEYS.stations, app.stations);
    saveLmsProgress(); // Keeps suspend_data in step when connected
  }

  /* ------------------------------------------------------------------------
     4. Motion preferences
     ------------------------------------------------------------------------ */
  function initMotionPreferences() {
    const toggle = qs('#motion-toggle');
    if (!toggle) return;

    const applyMotionState = (paused) => {
      document.documentElement.classList.toggle('motion-paused', paused);
      toggle.setAttribute('aria-pressed', String(paused));
    };

    applyMotionState(storage.get(STORAGE_KEYS.motion, reducedMotionQuery.matches) === true);

    toggle.addEventListener('click', () => {
      const paused = toggle.getAttribute('aria-pressed') !== 'true';
      applyMotionState(paused);
      storage.set(STORAGE_KEYS.motion, paused);
    });
  }

  /* ------------------------------------------------------------------------
     5. Navigation
     ------------------------------------------------------------------------ */
  function initNavigation() {
    const collapseElement = qs('#main-nav');
    const navLinks = qsa('[data-nav-link]');

    // In-page anchors: scroll, move focus to the target, close the mobile menu
    document.addEventListener('click', (event) => {
      const link = event.target.closest('a[href^="#"]');
      if (!link || link.getAttribute('href') === '#') return;
      const target = document.getElementById(link.getAttribute('href').slice(1));
      if (!target) return;

      event.preventDefault();
      if (collapseElement && collapseElement.classList.contains('show') && window.bootstrap) {
        window.bootstrap.Collapse.getOrCreateInstance(collapseElement).hide();
      }
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      smoothScrollAndFocus(target);
      history.pushState(null, '', `#${target.id}`);
    });

    // Highlight the nav item of the section currently in view
    const sections = ['hero-intro', 'interactive-section', 'tour-section', 'quiz-section', 'discovery-wall']
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    const markActiveLink = (sectionId) => {
      navLinks.forEach((link) => {
        if (link.getAttribute('href') === `#${sectionId}`) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    };

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) markActiveLink(entry.target.id);
          });
        },
        { rootMargin: '-40% 0px -55% 0px' }
      );
      sections.forEach((section) => observer.observe(section));
    }
  }

  /* ------------------------------------------------------------------------
     6. Mushroom explorer
     Parts open one by one: point N becomes available only after point N-1
     was read, so the hotspots and the card steps start disabled.
     ------------------------------------------------------------------------ */
  function initMushroomExplorer() {
    const stage = qs('#explorer-stage');
    if (!stage) return;

    const elements = {
      hotspots: qsa('.hotspot', stage),
      steps: qsa('.part-step'),
      svgTitle: qs('#explorer-svg-title'),
      eyebrow: qs('#part-card-eyebrow'),
      title: qs('#part-card-title'),
      body: qs('#part-card-body'),
      countNumber: qs('#reveal-count-number'),
      progress: qs('#reveal-progress'),
      summary: qs('#explorer-summary'),
      nextLink: qs('#go-to-tour'),
      status: qs('#explorer-status'),
    };

    const revealed = new Set();
    let currentIndex = -1;

    // Parts are read in order, so the next available index equals the count read so far
    const isUnlocked = (index) => index <= revealed.size;

    function renderPartCard(part, index) {
      elements.eyebrow.textContent = `נקודה ${index + 1}`;
      elements.title.textContent = part.title;
      const roleParagraph = createElement('p', { className: 'part-card__role' }, [
        createElement('strong', { text: 'התפקיד: ' }),
        document.createTextNode(part.role),
      ]);
      elements.body.replaceChildren(createElement('p', { text: part.description }), roleParagraph);
    }

    function updateRevealProgress() {
      const count = revealed.size;
      elements.countNumber.textContent = String(count);
      elements.progress.dataset.value = String(count);
      elements.progress.setAttribute('aria-valuenow', String(count));
    }

    // Accessible name for a hotspot or step, depending on its state
    function describeControl(index, { isHotspot }) {
      const number = index + 1;
      if (revealed.has(index)) {
        return isHotspot ? `${number}: ${MUSHROOM_PARTS[index].name} (מואר)` : `${number}: ${MUSHROOM_PARTS[index].name}`;
      }
      if (isUnlocked(index)) return isHotspot ? `${number}: לחצו כדי להאיר חלק נסתר` : `${number}: חלק נסתר`;
      return `${number}: ${isHotspot ? 'נעולה' : 'נעול'} – קודם קוראים את נקודה ${number - 1}`;
    }

    function updateControls() {
      const syncButton = (button, index, isHotspot) => {
        const isRevealed = revealed.has(index);
        button.disabled = !isUnlocked(index);
        button.classList.toggle('is-revealed', isRevealed);
        button.classList.toggle('is-next', isUnlocked(index) && !isRevealed);
        button.setAttribute(isHotspot ? 'aria-expanded' : 'aria-pressed', String(index === currentIndex));
        button.setAttribute('aria-label', describeControl(index, { isHotspot }));
      };
      elements.hotspots.forEach((hotspot, index) => syncButton(hotspot, index, true));
      elements.steps.forEach((step, index) => syncButton(step, index, false));
    }

    function updateFigureDescription() {
      const litNames = MUSHROOM_PARTS.filter((_, index) => revealed.has(index)).map((part) => part.name);
      elements.svgTitle.textContent = litNames.length
        ? `איור חתך של פִּטְרִיָּה בתוך מצע גידול. חלקים מוארים: ${litNames.join(', ')}.`
        : 'איור חתך של פִּטְרִיָּה בתוך מצע גידול. כל החלקים עדיין מוחשכים.';
    }

    function updateCompletion() {
      const isComplete = revealed.size === MUSHROOM_PARTS.length;
      elements.summary.hidden = !isComplete;
      elements.nextLink.hidden = !isComplete;
      stage.classList.toggle('is-complete', isComplete);
    }

    // Light up a part (cumulative) and show its card
    function highlightMushroomPart(index) {
      const part = MUSHROOM_PARTS[index];
      if (!part || !isUnlocked(index)) return;

      qsa('.mushroom-layer.is-current', stage).forEach((layer) => layer.classList.remove('is-current'));
      part.layers.forEach((layerId) => {
        const layer = document.getElementById(layerId);
        layer.classList.add('is-lit', 'is-current');
      });
      if (part.key === 'spores') stage.classList.add('spores-active');

      const isFirstVisit = !revealed.has(index);
      revealed.add(index);
      currentIndex = index;

      renderPartCard(part, index);
      updateRevealProgress();
      updateControls();
      updateFigureDescription();
      updateCompletion();

      let message = `נקודה ${index + 1} מוארת: ${part.title}. נחשפו ${revealed.size} מתוך 4 חלקים.`;
      if (isFirstVisit && revealed.size < MUSHROOM_PARTS.length) message += ` נקודה ${revealed.size + 1} נפתחה.`;
      if (isFirstVisit && revealed.size === MUSHROOM_PARTS.length) {
        message += ` ${elements.summary.textContent} הכפתור "יוצאים לסיור!" מחכה בסוף הכרטיסייה.`;
      }
      announce(elements.status, message);
    }

    [...elements.hotspots, ...elements.steps].forEach((button) => {
      button.addEventListener('click', () => highlightMushroomPart(Number(button.dataset.partIndex)));
    });

    updateControls();
  }

  /* ------------------------------------------------------------------------
     7. Learning route (home / farm)
     Two buttons. The chosen route opens its 3 stations, picks the version of
     quiz question 1 and the wall instruction. In the LMS the route locks after
     the first check (interactions.0 is written then).
     ------------------------------------------------------------------------ */
  function initLearningMode() {
    const buttons = qsa('.mode-button');
    if (!buttons.length) return;

    const elements = {
      content: qs('#tour-content'),
      panels: qsa('[data-mode-panel]'),
      prompt: qs('#mode-prompt'),
      lock: qs('#mode-lock'),
      status: qs('#tour-status'),
    };

    function render() {
      buttons.forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.mode === app.mode));
        button.disabled = app.modeLocked;
      });
      elements.content.hidden = !app.mode;
      elements.prompt.hidden = Boolean(app.mode);
      elements.lock.hidden = !app.modeLocked;
      elements.panels.forEach((panel) => {
        panel.hidden = panel.dataset.modePanel !== app.mode;
      });
    }

    function selectMode(mode) {
      if (!isValidMode(mode) || app.modeLocked || mode === app.mode) return;
      const previous = app.mode;
      app.mode = mode;
      saveMode();
      render();
      emit('modechange', { mode, previous });
      announce(
        elements.status,
        `נבחר המסלול: ${MODE_LABELS[mode]}. שלוש התחנות של המסלול נפתחו מתחת לכפתורים.`
      );
    }

    buttons.forEach((button) => button.addEventListener('click', () => selectMode(button.dataset.mode)));

    document.addEventListener('mehila:modelock', render);
    render();
  }

  /* ------------------------------------------------------------------------
     8. Tour: progress + stations
     ------------------------------------------------------------------------ */
  function initTour() {
    const elements = {
      progress: qs('#tour-progress'),
      count: qs('#tour-progress-count'),
      complete: qs('#tour-complete'),
      status: qs('#tour-status'),
      badges: qsa('[data-station-badge]'),
      farmToggles: qsa('[data-farm-station]'),
      list: qs('#tour-progress-list'),
    };
    const STATION_NAMES = ['חדר הדגירה', 'חממת הערפול', 'עמדת הקטיף'];
    if (!elements.progress) return;

    const doneCount = (mode) => app.stations[mode].filter(Boolean).length;

    function renderProgress() {
      const mode = app.mode;
      const count = mode ? doneCount(mode) : 0;
      elements.count.textContent = String(count);
      elements.progress.dataset.value = String(count);
      elements.progress.setAttribute('aria-valuenow', String(count));
      elements.complete.hidden = count < 3;

      elements.badges.forEach((badge) => {
        const [badgeMode, index] = badge.dataset.stationBadge.split('-');
        badge.dataset.done = String(app.stations[badgeMode][Number(index)]);
      });
      // Farm route: a finished station cannot be unmarked, so its button stays disabled
      elements.farmToggles.forEach((toggle) => {
        const index = Number(toggle.dataset.farmStation);
        const isDone = app.stations.farm[index];
        toggle.setAttribute('aria-pressed', String(isDone));
        toggle.disabled = isDone;
        toggle.textContent = isDone ? `סיימתם את תחנה ${index + 1} ✓` : `סמנו שסיימתם את תחנה ${index + 1} ✓`;
      });
      renderStationList(mode);
      MODES.forEach((routeMode) => {
        app.stations[routeMode].forEach((isDone, index) => {
          const alert = qs(`#${routeMode}-done-${index}`);
          if (alert) alert.hidden = !isDone;
        });
      });
    }

    // The sticky side panel: one link per station of the current route, with its state
    function renderStationList(mode) {
      if (!elements.list) return;
      elements.list.replaceChildren(...(mode ? STATION_NAMES.map((name, index) => {
        const isDone = app.stations[mode][index];
        const link = createElement('a', { href: `#${mode}-station-${index + 1}`, className: 'tour-progress__link' }, [
          createElement('span', { className: 'tour-progress__mark', 'aria-hidden': 'true', text: isDone ? '✓' : String(index + 1) }),
          createElement('span', { className: 'tour-progress__name', text: name }),
          createElement('span', { className: 'visually-hidden', text: isDone ? ' – הושלמה' : ' – עוד לא הושלמה' }),
        ]);
        return createElement('li', { className: 'tour-progress__item', 'data-done': String(isDone) }, [link]);
      }) : []));
    }

    // Called by each station when the learner finishes it
    function setStationDone(mode, index, isDone, message) {
      if (app.stations[mode][index] === isDone) return;
      app.stations[mode][index] = isDone;
      saveStations();
      renderProgress();

      const count = doneCount(mode);
      let text = message || '';
      if (isDone && count === 3) {
        text += ' השלמתם את כל 3 תחנות הסיור! הבנתם איך המחזור מתחיל בתַּפְטִיר, עובר דרך גוף הפרי וחוזר חלילה.';
      } else {
        text += ` השלמתם ${count} מתוך 3 תחנות.`;
      }
      announce(elements.status, text.trim());
    }

    // Farm route: one click marks the station as done and moves on to the next one
    elements.farmToggles.forEach((toggle) => {
      toggle.addEventListener('click', () => {
        const index = Number(toggle.dataset.farmStation);
        if (app.stations.farm[index]) return;
        setStationDone('farm', index, true, `סימנתם שסיימתם את תחנה ${index + 1}.`);
        const next = index < 2 ? qs(`#farm-station-${index + 2}`) : elements.complete;
        smoothScrollAndFocus(next, 'start');
      });
    });

    initIncubationStation((message) => setStationDone('home', 0, true, message));
    initMistStation((message) => setStationDone('home', 1, true, message));
    initHarvestStation((message) => setStationDone('home', 2, true, message));

    document.addEventListener('mehila:modechange', renderProgress);
    renderProgress();
  }

  /* ---------- Station 1 (home): dark incubation room, flashlight + lens ---------- */
  function initIncubationStation(onComplete) {
    const stage = qs('#s1-stage');
    if (!stage) return;

    const svg = qs('#s1-svg');
    const elements = {
      handle: qs('#s1-lens-handle'),
      lens: qs('#s1-lens'),
      maskHole: qs('#s1-mask-hole'),
      clipCircle: qs('#s1-clip-circle'),
      beam: qs('#s1-beam-circle'),
      zoom: qs('#s1-zoom'),
      svgTemp: qs('#s1-temp-svg'),
      svgTitle: qs('#s1-svg-title'),
      thermo: qs('#s1-thermo'),
      bubble: qs('#s1-bubble'),
      bubbleText: qs('#s1-bubble-text'),
      status: qs('#s1-status'),
      buttons: qsa('[data-light-bag]'),
    };

    const VIEW = { width: 480, height: 320, lensRadius: 54, zoom: 1.7 };
    const visited = new Set();
    let litBag = null;
    let position = { x: 240, y: 150 };
    let drag = null;

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    function bagAt(x, y) {
      return Object.keys(INCUBATION_BAGS).find((key) => {
        const { box } = INCUBATION_BAGS[key];
        return x >= box.x1 && x <= box.x2 && y >= box.y1 && y <= box.y2;
      }) || null;
    }

    function lightBag(key) {
      if (key === litBag) return;
      litBag = key;
      const bag = key ? INCUBATION_BAGS[key] : null;
      const temperatureText = bag ? `${bag.temperature}°C` : '--°C';
      elements.thermo.textContent = temperatureText;
      elements.svgTemp.textContent = temperatureText;
      elements.bubbleText.textContent = bag ? bag.message : STATION_TEXT.s1Idle;
      elements.bubble.classList.toggle('bubble--success', key === 'mature');
      elements.buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.lightBag === key)));
      elements.svgTitle.textContent = bag
        ? `איור: חדר דגירה חשוך. הפנס מאיר על ${bag.name}. ${bag.reveal} מד החום מראה ${bag.temperature} מעלות.`
        : 'איור: חדר דגירה חשוך. על מדף עץ עומדות שתי שקיות מצע שקופות – שקית א\' צעירה ושקית ב\' בוגרת – ולידן מד חום.';

      if (!bag) return;
      visited.add(key);
      const isFirstFinish = visited.size === 2 && !app.stations.home[0];
      const message = `הפנס מאיר על ${bag.name}. ${bag.reveal} מד החום: ${bag.temperature} מעלות. ${bag.message}`;
      if (isFirstFinish) {
        onComplete('האַרתם את שתי השקיות וגיליתם איך התַּפְטִיר גדל! סיימתם את תחנה 1.');
      }
      announce(elements.status, message);
    }

    // Move the flashlight: every piece of the SVG follows through attributes
    function setLensPosition(x, y) {
      const r = VIEW.lensRadius;
      position = { x: clamp(x, r, VIEW.width - r), y: clamp(y, r, VIEW.height - r) };
      const { x: cx, y: cy } = position;
      [elements.maskHole, elements.clipCircle, elements.beam].forEach((circle) => {
        circle.setAttribute('cx', String(cx));
        circle.setAttribute('cy', String(cy));
      });
      elements.zoom.setAttribute('transform', `translate(${cx} ${cy}) scale(${VIEW.zoom}) translate(${-cx} ${-cy})`);
      elements.lens.setAttribute('transform', `translate(${cx} ${cy})`);
      dynamicStyles.set(
        'lens-handle',
        `#s1-lens-handle { left: ${((cx / VIEW.width) * 100).toFixed(2)}%; top: ${((cy / VIEW.height) * 100).toFixed(2)}%; }`
      );
      lightBag(bagAt(cx, cy));
    }

    function toSvgPoint(clientX, clientY) {
      const matrix = svg.getScreenCTM();
      if (!matrix) return null;
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      return point.matrixTransform(matrix.inverse());
    }

    // Drag the lens (mouse, touch, pen). A tap anywhere on the stage also moves it.
    stage.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const point = toSvgPoint(event.clientX, event.clientY);
      if (!point) return;
      if (event.target === elements.handle) {
        drag = { pointerId: event.pointerId };
        elements.handle.setPointerCapture(event.pointerId);
        elements.handle.classList.add('is-dragging');
        event.preventDefault();
      } else {
        setLensPosition(point.x, point.y);
      }
    });

    elements.handle.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const point = toSvgPoint(event.clientX, event.clientY);
      if (point) setLensPosition(point.x, point.y);
    });

    const endDrag = () => {
      drag = null;
      elements.handle.classList.remove('is-dragging');
    };
    elements.handle.addEventListener('pointerup', endDrag);
    elements.handle.addEventListener('pointercancel', endDrag);

    // Button alternative (keyboard, screen readers, quick tap)
    elements.buttons.forEach((button) => {
      button.addEventListener('click', () => {
        const bag = INCUBATION_BAGS[button.dataset.lightBag];
        litBag = null; // Re-announce even if this bag was already lit
        setLensPosition(bag.center.x, bag.center.y);
      });
    });

    setLensPosition(position.x, position.y);
  }

  /* ---------- Station 2 (home): mist greenhouse – mirror, then tap ---------- */
  function initMistStation(onComplete) {
    const stage = qs('#s2-stage');
    if (!stage) return;

    const elements = {
      mirrorButton: qs('#s2-mirror-button'),
      tapButton: qs('#s2-tap-button'),
      bubble: qs('#s2-bubble'),
      bubbleText: qs('#s2-bubble-text'),
      svgTitle: qs('#s2-svg-title'),
      status: qs('#s2-status'),
    };

    function showMirror() {
      stage.classList.add('is-mirror');
      elements.tapButton.hidden = false;
      elements.bubbleText.textContent = STATION_TEXT.s2Mirror;
      elements.bubble.classList.add('bubble--success');
      elements.svgTitle.textContent = 'איור: חממת ערפול. מתחת לכּוֹבַע הגדול הונחה מראה עגולה, ובתקריב המואר שלה רואים את שורות הדפים הצפופות.';
    }

    function showPrint() {
      stage.classList.remove('is-tapping');
      stage.classList.add('is-tapped');
      elements.bubbleText.textContent = STATION_TEXT.s2Tap;
      elements.svgTitle.textContent = 'איור: חממת ערפול. אחרי הטפיחה על הכּוֹבַע נשאר על הנייר הכהה הדפס נְבָגִים לבנבן בצורת מניפה.';
    }

    elements.mirrorButton.addEventListener('click', () => {
      const isFirst = !stage.classList.contains('is-mirror');
      showMirror();
      announce(elements.status, `${STATION_TEXT.s2Mirror}${isFirst ? ' שלב 2 נפתח: הכפתור "טפחו בעדינות על הכּוֹבַע".' : ''}`);
    });

    elements.tapButton.addEventListener('click', () => {
      if (!stage.classList.contains('is-mirror')) return;
      const finish = () => {
        showPrint();
        const wasDone = app.stations.home[1];
        if (!wasDone) onComplete('גיליתם איך הפִּטְרִיָּה מפיצה נְבָגִים מתחת לכּוֹבַע! סיימתם את תחנה 2.');
        announce(elements.status, STATION_TEXT.s2Tap);
      };
      if (isMotionReduced()) {
        finish();
        return;
      }
      stage.classList.remove('is-tapped');
      stage.classList.add('is-tapping');
      window.setTimeout(finish, 1500);
    });

    // A finished station opens in its final state
    if (app.stations.home[1]) {
      showMirror();
      showPrint();
    }
  }

  /* ---------- Station 3 (home): harvest – strong pull vs gentle twist ---------- */
  function initHarvestStation(onComplete) {
    const stage = qs('#s3-stage');
    if (!stage) return;

    const elements = {
      buttons: qsa('[data-harvest]'),
      bubble: qs('#s3-bubble'),
      bubbleText: qs('#s3-bubble-text'),
      svgTitle: qs('#s3-svg-title'),
      status: qs('#s3-status'),
    };

    function setHarvest(kind) {
      const isPull = kind === 'pull';
      stage.classList.toggle('is-pulled', isPull);
      stage.classList.toggle('is-twisted', !isPull);
      elements.buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.harvest === kind)));
      elements.bubble.classList.toggle('bubble--warm', isPull);
      elements.bubble.classList.toggle('bubble--success', !isPull);
      elements.bubbleText.textContent = isPull ? STATION_TEXT.s3Pull : STATION_TEXT.s3Twist;
      elements.svgTitle.textContent = isPull
        ? 'איור: האשכול נמשך חזק למעלה, וחלק מרשת הקורים הלבנה נתלש החוצה מתוך השקית והשאיר בה חור.'
        : 'איור: האשכול התנתק נקי ועבר אל הסלסילה, ורשת התַּפְטִיר נשארה שלמה וזוהרת בתוך השקית.';
    }

    elements.buttons.forEach((button) => {
      button.addEventListener('click', () => {
        const kind = button.dataset.harvest;
        stage.classList.remove('is-instant'); // A real click plays the picking animation
        setHarvest(kind);
        if (kind === 'twist' && !app.stations.home[2]) {
          onComplete('קטפתם בעדינות ושמרתם על התַּפְטִיר! סיימתם את תחנה 3.');
        }
        announce(elements.status, kind === 'pull' ? STATION_TEXT.s3Pull : STATION_TEXT.s3Twist);
      });
    });

    if (app.stations.home[2]) {
      stage.classList.add('is-instant');
      setHarvest('twist');
    }
  }

  /* ------------------------------------------------------------------------
     9. Summary quiz
     "בדיקת תשובות" grades and (in the LMS) records an attempt.
     "הגשה" finishes: completion status, suspend data, summary card.
     ------------------------------------------------------------------------ */
  /* ---------- Text size: regular / medium (150%) / large (200%) ---------- */
  function initFontSize() {
    const toggle = qs('#text-size-toggle');
    if (!toggle) return;
    const SIZES = ['רגיל', 'בינוני', 'גדול'];
    const label = qs('#text-size-label');
    const status = qs('#text-size-status');
    const navbar = qs('.site-navbar');
    const navTools = qs('.site-navbar .container > .d-flex');

    const apply = (level) => {
      if (level > 0) document.documentElement.dataset.textSize = String(level);
      else delete document.documentElement.dataset.textSize;
      // Bigger text: a row of big menu links does not fit across the screen,
      // so the menu opens from the menu button at every width
      navbar?.classList.toggle('navbar-expand-lg', level === 0);
      navTools?.classList.toggle('order-lg-last', level === 0);
      const next = (level + 1) % SIZES.length;
      label.textContent = `גודל טקסט: ${SIZES[level]}. לחצו כדי לעבור לגודל ${SIZES[next]}`;
    };

    let level = Number(storage.get(STORAGE_KEYS.textSize, 0)) || 0;
    if (level < 0 || level > 2) level = 0;
    apply(level);

    toggle.addEventListener('click', () => {
      level = (level + 1) % SIZES.length;
      apply(level);
      storage.set(STORAGE_KEYS.textSize, level);
      announce(status, `גודל הטקסט: ${SIZES[level]}`);
    });
  }

  /* ------------------------------------------------------------------------
     Short clips (GIF) in the farm stations loop forever, so each one has its
     own pause / play button (WCAG 2.2.2). While paused, a still frame is shown.
     They start paused when the learner asked for less motion (OS setting or
     "עצירת אנימציות"), and that button pauses / plays all of them too.
     ------------------------------------------------------------------------ */
  function initGifs() {
    const figures = qsa('[data-gif]');
    if (!figures.length) return;
    const clips = figures.map((figure) => ({
      image: qs('img', figure),
      button: qs('.gif-toggle', figure),
      label: qs('.gif-toggle__label', figure),
    }));

    const setPlaying = (clip, playing) => {
      const source = playing ? clip.image.dataset.gifSrc : clip.image.dataset.still;
      if (clip.image.getAttribute('src') !== source) clip.image.setAttribute('src', source);
      clip.button.setAttribute('aria-pressed', String(!playing));
      clip.label.textContent = playing ? 'עצירת הסרטון' : 'הפעלת הסרטון';
    };

    clips.forEach((clip) => {
      setPlaying(clip, !isMotionReduced());
      clip.button.addEventListener('click', () => {
        setPlaying(clip, clip.button.getAttribute('aria-pressed') === 'true');
      });
    });

    // The page-wide pause button and the OS setting control all clips
    let reduced = isMotionReduced();
    const followMotion = () => {
      if (isMotionReduced() === reduced) return; // Another class changed: keep each clip as it is
      reduced = isMotionReduced();
      clips.forEach((clip) => setPlaying(clip, !reduced));
    };
    new MutationObserver(followMotion).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    reducedMotionQuery.addEventListener?.('change', followMotion);
  }

  /* ------------------------------------------------------------------------
     Fixed bars: their real height (it changes with the text size, the screen
     and an open menu) is kept in --navbar-space / --bottom-bar-space, so the
     page content and the sticky elements never slide under them.
     ------------------------------------------------------------------------ */
  function initBarSpace() {
    const navbar = qs('.site-navbar');
    const bottomBar = qs('.bottom-bar');
    if (!navbar || typeof ResizeObserver !== 'function') return;
    const menu = qs('#main-nav');
    const update = () => {
      // An open drop-down menu is not part of the bar: the page must not jump
      const menuIsRow = navbar.classList.contains('navbar-expand-lg') && window.matchMedia('(min-width: 992px)').matches;
      const menuHeight = menu && !menuIsRow ? menu.getBoundingClientRect().height : 0;
      const top = Math.ceil(navbar.getBoundingClientRect().height - menuHeight);
      const bottom = bottomBar ? Math.ceil(bottomBar.getBoundingClientRect().height) : 0;
      dynamicStyles.set('bar-space', `:root { --navbar-space: ${top}px; --bottom-bar-space: ${bottom}px; }`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(navbar);
    if (bottomBar) observer.observe(bottomBar);
    update();
  }

  /* ------------------------------------------------------------------------
     Key terms: every תַּפְטִיר, נְבָגִים, דפים, רֶגֶל, כּוֹבַע and "רֶגֶל וכּוֹבַע" in the content
     gets the same highlight and a short explanation (tooltip).
     - Hover, keyboard focus or a tap opens it; Esc or moving away closes it
       (WCAG 1.4.13: dismissible, hoverable, persistent).
     - Screen readers hear the explanation through aria-describedby.
     - Not inside the quiz (it would give the answers away), headings, links,
       buttons, SVG or hidden live regions.
     ------------------------------------------------------------------------ */
  const KEY_TERMS = [
    { id: 'pair', label: 'רֶגֶל וכּוֹבַע', text: 'החלק של הפִּטְרִיָּה שמעל האדמה: הרגל מרימה אותה, והכובע מגן על הדפים כמו מטרייה.' },
    { id: 'mycelium', label: 'תַּפְטִיר', text: 'רשת של חוטים לבנים ודקים מתחת לאדמה, שאוספת מים ומזון – הגוף האמיתי של הפִּטְרִיָּה.' },
    { id: 'spores', label: 'נְבָגִים', text: 'גרגירים זעירים שהפִּטְרִיָּה מפיצה ברוח, ומכל אחד מהם יכולה לצמוח פִּטְרִיָּה חדשה.' },
    { id: 'gills', label: 'דפים', text: 'מחיצות דקות וצפופות מתחת לכובע, ובהן נוצרים הנְבָגִים.' },
    { id: 'stem', label: 'רֶגֶל', text: 'החלק שמחזיק את הפִּטְרִיָּה ומרים אותה מעל האדמה.' },
    { id: 'cap', label: 'כּוֹבַע', text: 'החלק העליון שמגן על הדפים כמו מטרייה.' },
  ];
  // Letters with optional niqqud, so "תַּפְטִיר" and "תפטיר" both match
  const NIQQUD = '[\\u0591-\\u05C7]*';
  const spell = (word) => [...word].map((letter) => letter + NIQQUD).join('');
  const PREFIX = `(?:[והבלמשכ]${NIQQUD}){0,2}`; // e.g. ה-, ו-, ב-, וה-
  const TERM_PATTERN = new RegExp(
    `(?<![\\u0590-\\u05FF])(${PREFIX}${spell('רגל')} ${spell('ו')}(?:${spell('ה')})?${spell('כובע')}|${PREFIX}(?:${spell('תפטיר')}|${spell('נבגים')}|${spell('דפים')}|${spell('כובעים')}|${spell('כובע')}|${spell('רגל')}))(?![\\u0590-\\u05FF])`,
    'g',
  );
  const TERM_SKIP = '#quiz-section, nav, .modal, .term-defs, svg, button, a, h1, h2, h3, h4, h5, h6, label, select, .term, .visually-hidden, [aria-hidden="true"], [role="tooltip"], script, style, noscript';
  const stripNiqqud = (text) => text.replace(/[֑-ׇ]/g, '');

  function findTerm(match) {
    const plain = stripNiqqud(match);
    if (plain.includes(' ')) return KEY_TERMS[0];
    if (plain.endsWith('תפטיר')) return KEY_TERMS[1];
    if (plain.endsWith('נבגים')) return KEY_TERMS[2];
    if (plain.endsWith('דפים')) return KEY_TERMS[3];
    if (plain.endsWith('רגל')) return KEY_TERMS[4];
    if (plain.endsWith('כובע') || plain.endsWith('כובעים')) return KEY_TERMS[5];
    return null;
  }

  function initKeyTerms() {
    const root = document.body; // Header, main content and footer

    // One description per term, read by screen readers through aria-describedby
    const definitions = createElement('div', { className: 'term-defs', hidden: '' }, KEY_TERMS.map((term) => (
      createElement('p', { id: `term-def-${term.id}`, text: `${term.label}: ${term.text}` })
    )));
    const tooltip = createElement('div', { className: 'term-tooltip', role: 'tooltip', id: 'term-tooltip', hidden: '' });
    document.body.append(definitions, tooltip);

    let activeTerm = null;
    let hideTimer = 0;

    function placeTooltip(button) {
      const rect = button.getBoundingClientRect();
      const tip = tooltip.getBoundingClientRect();
      const left = Math.min(Math.max(8, rect.left + rect.width / 2 - tip.width / 2), window.innerWidth - tip.width - 8);
      const above = rect.top - tip.height - 8;
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${above > 8 ? above : rect.bottom + 8}px`;
    }

    function showTooltip(button) {
      window.clearTimeout(hideTimer);
      const term = KEY_TERMS.find((item) => item.id === button.dataset.term);
      if (!term) return;
      if (activeTerm && activeTerm !== button) activeTerm.setAttribute('aria-expanded', 'false');
      activeTerm = button;
      button.setAttribute('aria-expanded', 'true');
      tooltip.replaceChildren(createElement('strong', { text: term.label }), document.createTextNode(term.text));
      tooltip.hidden = false;
      placeTooltip(button);
    }

    function hideTooltip() {
      window.clearTimeout(hideTimer);
      tooltip.hidden = true;
      if (activeTerm) activeTerm.setAttribute('aria-expanded', 'false');
      activeTerm = null;
    }

    // A short delay lets the pointer move from the term onto the tooltip
    const hideSoon = () => { hideTimer = window.setTimeout(hideTooltip, 200); };

    function wrapTerms(container) {
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (!node.parentElement || node.parentElement.closest(TERM_SKIP)) return NodeFilter.FILTER_REJECT;
          TERM_PATTERN.lastIndex = 0;
          return TERM_PATTERN.test(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        },
      });
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach((node) => {
        const text = node.nodeValue;
        const parts = [];
        let last = 0;
        TERM_PATTERN.lastIndex = 0;
        let match;
        while ((match = TERM_PATTERN.exec(text))) {
          const term = findTerm(match[0]);
          // Not gills: "המדפים" are shelves, "דפים של ספר" are pages of a book
          const isNotGills = term && term.id === 'gills'
            && (stripNiqqud(match[0]).endsWith('מדפים') || text.slice(match.index + match[0].length).startsWith(' של ספר'));
          if (!term || isNotGills) continue;
          parts.push(document.createTextNode(text.slice(last, match.index)));
          parts.push(createElement('button', {
            type: 'button',
            className: 'term',
            'data-term': term.id,
            'aria-expanded': 'false',
            'aria-describedby': `term-def-${term.id}`,
            text: match[0],
          }));
          last = match.index + match[0].length;
        }
        if (!parts.length) return;
        parts.push(document.createTextNode(text.slice(last)));
        node.replaceWith(...parts);
      });
    }

    root.addEventListener('mouseover', (event) => {
      const button = event.target.closest('.term');
      if (button) showTooltip(button);
    });
    root.addEventListener('mouseout', (event) => {
      if (event.target.closest('.term')) hideSoon();
    });
    root.addEventListener('focusin', (event) => {
      const button = event.target.closest('.term');
      if (button) showTooltip(button);
    });
    root.addEventListener('focusout', (event) => {
      if (event.target.closest('.term')) hideTooltip();
    });
    // On a phone one tap fires mouseover/focus (which open the tooltip) and then
    // click: remember whether it was open when the finger came down, so the first
    // tap opens it and a second tap on the same word closes it
    let openOnPress = null;
    root.addEventListener('pointerdown', (event) => {
      const button = event.target.closest('.term');
      // With a mouse, hovering already controls the tooltip: a click keeps it open
      openOnPress = button ? (event.pointerType !== 'mouse' && activeTerm === button && !tooltip.hidden) : null;
    });
    root.addEventListener('click', (event) => {
      const button = event.target.closest('.term');
      if (!button) return;
      const wasOpen = openOnPress ?? (activeTerm === button && !tooltip.hidden);
      openOnPress = null;
      if (wasOpen) hideTooltip();
      else showTooltip(button);
    });
    tooltip.addEventListener('mouseenter', () => window.clearTimeout(hideTimer));
    tooltip.addEventListener('mouseleave', hideSoon);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !tooltip.hidden) hideTooltip();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!tooltip.hidden && !event.target.closest('.term, .term-tooltip')) hideTooltip();
    });
    // Keep the tooltip next to its term while the page scrolls (or the text size changes)
    const follow = () => { if (!tooltip.hidden && activeTerm) placeTooltip(activeTerm); };
    window.addEventListener('scroll', follow, { passive: true });
    window.addEventListener('resize', follow);

    wrapTerms(root);
    // Texts that change later (station bubbles, the explorer card) get the same treatment
    new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        const target = mutation.target.nodeType === Node.TEXT_NODE ? mutation.target.parentElement : mutation.target;
        if (target && !target.closest(TERM_SKIP)) wrapTerms(target);
      });
    }).observe(root, { childList: true, characterData: true, subtree: true });
  }

  // A new random order of the word bank on every load, never the order of the
  // sentences, so the answers are not easy to guess from the bank itself
  function shuffleWordBank() {
    const row = qs('#word-bank .row');
    if (!row) return;
    const cells = [...row.children];
    const original = cells.map((cell) => cell.textContent.trim()).join('|');
    let order = cells;
    for (let tries = 0; tries < 10; tries += 1) {
      order = [...cells];
      for (let i = order.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      if (order.map((cell) => cell.textContent.trim()).join('|') !== original) break;
    }
    row.replaceChildren(...order);
  }

  function initQuizForm() {
    const form = qs('#quiz-form');
    if (!form) return;

    const details = {
      nameField: qs('#name-field'),
      name: qs('#visitor-name'),
      nameError: qs('#visitor-name-error'),
      favorite: qs('#favorite-station'),
      favoriteError: qs('#favorite-station-error'),
    };
    const q1 = {
      group: qs('#q1-group'),
      texts: { home: qs('#q1-text-home'), farm: qs('#q1-text-farm'), none: qs('#q1-text-none') },
      prompt: qs('#q1-mode-prompt'),
      modeLink: qs('#q1-mode-link'),
      body: qs('#q1-body'),
      art: qs('#q1-art'),
      radios: qsa('input[name="q1"]', form),
      error: qs('#q1-error'),
      feedback: qs('#q1-feedback'),
    };
    shuffleWordBank();
    const q2 = {
      group: qs('#q2-group'),
      bank: qs('#word-bank'),
      error: qs('#q2-error'),
      feedback: qs('#q2-feedback'),
      status: qs('#word-bank-status'),
      chips: qsa('.word-chip', form),
      slots: qsa('.word-slot', form).map((element) => ({
        element,
        text: qs('.word-slot__text', element),
        chip: null,
        isLocked: false,
      })),
    };
    const controls = {
      check: qs('#quiz-check'),
      submit: qs('#quiz-submit'),
      status: qs('#submit-status'),
      result: qs('#quiz-result'),
    };

    // The last full check; null whenever an answer changed since
    let lastCheck = null;
    let isSubmitted = false;
    let activeSlotIndex = 0;

    const chipByWord = (word) => q2.chips.find((chip) => chip.dataset.word === word) || null;
    const hasLmsName = () => Boolean(scormState.learnerName);
    const learnerName = () => (hasLmsName() ? scormState.learnerName : details.name.value.trim());

    /* ---------- Status line & submit button ---------- */
    function setStatus(message, tone = '') {
      controls.status.textContent = message;
      controls.status.classList.toggle('is-success', tone === 'success');
      controls.status.classList.toggle('is-error', tone === 'error');
    }

    function markChanged() {
      if (isSubmitted) return;
      const hadCheck = Boolean(lastCheck);
      lastCheck = null;
      controls.submit.disabled = true;
      setStatus(hadCheck ? QUIZ.status.changed : QUIZ.status.initial);
      // Outside the LMS the form stays open after submit: an old summary would be stale
      if (!scormState.isConnected) controls.result.replaceChildren();
    }

    /* ---------- Visitor details ---------- */
    function applyNameVisibility() {
      details.nameField.hidden = hasLmsName();
    }

    function validateName() {
      if (details.nameField.hidden) return '';
      const value = details.name.value.trim();
      if (!value) return QUIZ.messages.missing;
      const letters = value.match(/\p{L}/gu) || [];
      return letters.length < 2 ? QUIZ.messages.invalidName : '';
    }

    function checkNameField() {
      const message = validateName();
      if (message) setFieldError({ container: details.name, errorElement: details.nameError, message });
      else clearFieldError({ container: details.name, errorElement: details.nameError });
      return !message;
    }

    function checkFavoriteField() {
      const isValid = Boolean(details.favorite.value);
      if (!isValid) setFieldError({ container: details.favorite, errorElement: details.favoriteError, message: QUIZ.messages.missing });
      else clearFieldError({ container: details.favorite, errorElement: details.favoriteError });
      return isValid;
    }

    details.name.addEventListener('input', () => {
      if (details.name.getAttribute('aria-invalid') === 'true') checkNameField();
      storage.set(`${STORAGE_KEYS.quiz}.name`, details.name.value.trim());
    });
    details.favorite.addEventListener('change', () => {
      if (details.favorite.getAttribute('aria-invalid') === 'true') checkFavoriteField();
      markChanged();
    });

    /* ---------- Question 1: version by route ---------- */
    function applyQuestionOneVersion() {
      const mode = app.mode;
      q1.texts.home.hidden = mode !== 'home';
      q1.texts.farm.hidden = mode !== 'farm';
      q1.texts.none.hidden = Boolean(mode);
      q1.prompt.hidden = Boolean(mode);
      q1.body.hidden = !mode;
      q1.art.hidden = mode !== 'home';
      q1.group.dataset.mode = mode || '';
    }

    function clearOptionEvaluation() {
      q1.radios.forEach((radio) => radio.closest('.option-card').classList.remove('is-correct', 'is-wrong'));
    }

    q1.radios.forEach((radio) =>
      radio.addEventListener('change', () => {
        clearFieldError({ container: q1.group, controls: q1.radios, errorElement: q1.error });
        clearOptionEvaluation();
        q1.feedback.hidden = true;
        markChanged();
      })
    );

    /* ---------- Question 2: word bank ---------- */
    const slotIndexOf = (chip) => q2.slots.findIndex((slot) => slot.chip === chip);
    const firstOpenSlot = () => q2.slots.findIndex((slot) => !slot.chip && !slot.isLocked);

    function renderSlot(slot, slotIndex) {
      const word = slot.chip ? slot.chip.dataset.word : '';
      slot.text.textContent = word;
      slot.element.classList.toggle('is-filled', Boolean(word));
      slot.element.setAttribute('aria-pressed', String(slotIndex === activeSlotIndex));
      let label = `משפט ${slotIndex + 1}: ${word || 'חלל ריק'}`;
      if (slot.isLocked) label += ' – נכון וננעל';
      else if (slot.element.classList.contains('is-wrong')) label += ' – כדאי להחליף';
      slot.element.setAttribute('aria-label', label);
      slot.element.setAttribute('aria-disabled', String(slot.isLocked));
    }

    function renderAllSlots() {
      q2.slots.forEach(renderSlot);
    }

    function setActiveSlot(index) {
      activeSlotIndex = index;
      renderAllSlots();
    }

    function clearSlotEvaluation(slot) {
      slot.element.classList.remove('is-wrong', 'is-invalid');
    }

    function setChipPlaced(chip, isPlaced) {
      chip.setAttribute('aria-disabled', String(isPlaced));
    }

    function afterSlotsChanged() {
      clearFieldError({ container: q2.group, controls: [], errorElement: q2.error });
      q2.feedback.hidden = true;
      markChanged();
    }

    // Move a word into a slot. A word already in the target goes back to the bank
    // (or swaps into the slot the dragged word came from).
    function placeWordInSlot(chip, targetIndex) {
      const target = q2.slots[targetIndex];
      if (!target || target.isLocked) return;
      const sourceIndex = slotIndexOf(chip);
      if (sourceIndex === targetIndex) return;
      if (sourceIndex !== -1 && q2.slots[sourceIndex].isLocked) return;

      const displacedChip = target.chip;
      if (sourceIndex !== -1) {
        q2.slots[sourceIndex].chip = displacedChip;
        clearSlotEvaluation(q2.slots[sourceIndex]);
      } else if (displacedChip) {
        setChipPlaced(displacedChip, false);
      }

      target.chip = chip;
      setChipPlaced(chip, true);
      clearSlotEvaluation(target);
      const nextOpen = firstOpenSlot();
      setActiveSlot(nextOpen === -1 ? null : nextOpen);
      afterSlotsChanged();

      let message = `"${chip.dataset.word}" שובצה במשפט ${targetIndex + 1}.`;
      if (displacedChip && sourceIndex === -1) message += ` "${displacedChip.dataset.word}" חזרה למאגר.`;
      if (displacedChip && sourceIndex !== -1) message += ` "${displacedChip.dataset.word}" עברה למשפט ${sourceIndex + 1}.`;
      message += nextOpen === -1 ? ' כל המשפטים מלאים.' : ` החלל הפעיל עכשיו: משפט ${nextOpen + 1}.`;
      announce(q2.status, message);
    }

    function returnWordToBank(slotIndex) {
      const slot = q2.slots[slotIndex];
      if (!slot.chip || slot.isLocked) return;
      const word = slot.chip.dataset.word;
      setChipPlaced(slot.chip, false);
      slot.chip = null;
      clearSlotEvaluation(slot);
      setActiveSlot(slotIndex);
      afterSlotsChanged();
      announce(q2.status, `"${word}" חזרה למאגר. משפט ${slotIndex + 1} פעיל ומחכה למילה.`);
    }

    // Click / Enter on a word in the bank: place it in the active blank
    q2.chips.forEach((chip) =>
      chip.addEventListener('click', () => {
        if (suppressClick || isSubmitted) return;
        if (chip.getAttribute('aria-disabled') === 'true') {
          announce(q2.status, `המילה "${chip.dataset.word}" כבר נמצאת באחד המשפטים. לחצו על החלל שלה כדי להחזיר אותה למאגר.`);
          return;
        }
        let target = activeSlotIndex;
        if (target === null || !q2.slots[target] || q2.slots[target].isLocked) target = firstOpenSlot();
        if (target === -1 || target === null) {
          announce(q2.status, 'כל החללים מלאים. כדי להחליף מילה, לחצו קודם על החלל שלה.');
          return;
        }
        placeWordInSlot(chip, target);
      })
    );

    // Click / Enter on a blank: mark it active, or send its word back to the bank
    q2.slots.forEach((slot, slotIndex) => {
      slot.element.addEventListener('click', () => {
        if (suppressClick || isSubmitted) return;
        if (slot.isLocked) {
          announce(q2.status, `המילה במשפט ${slotIndex + 1} נכונה וננעלה.`);
          return;
        }
        if (slot.chip) {
          returnWordToBank(slotIndex);
          return;
        }
        setActiveSlot(slotIndex);
        announce(q2.status, `החלל במשפט ${slotIndex + 1} פעיל. עכשיו בחרו מילה מהמאגר.`);
      });
    });

    /* ---------- Pointer drag & drop (mouse, touch and pen) ---------- */
    const DRAG_THRESHOLD = 6;
    let drag = null;
    let suppressClick = false;

    function chipFromSource(source) {
      if (source.classList.contains('word-chip')) {
        return source.getAttribute('aria-disabled') === 'true' ? null : source;
      }
      const slot = q2.slots.find((item) => item.element === source);
      return slot && !slot.isLocked ? slot.chip : null;
    }

    function findDropTarget(x, y) {
      const element = document.elementFromPoint(x, y);
      if (!element) return null;
      const slot = element.closest('.word-slot');
      if (slot) return slot.getAttribute('aria-disabled') === 'true' ? null : slot;
      return element.closest('#word-bank') ? q2.bank : null;
    }

    function setDropTarget(target) {
      if (drag.target === target) return;
      if (drag.target) drag.target.classList.remove('is-drop-target');
      drag.target = target;
      if (target) target.classList.add('is-drop-target');
    }

    function moveGhost(x, y) {
      dynamicStyles.set('drag-ghost', `.drag-ghost { transform: translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%); }`);
    }

    function dropChipOn(chip, dropTarget) {
      if (!chip || !dropTarget) return;
      if (dropTarget.classList.contains('word-slot')) {
        placeWordInSlot(chip, Number(dropTarget.dataset.slotIndex));
      } else if (dropTarget === q2.bank) {
        const sourceIndex = slotIndexOf(chip);
        if (sourceIndex !== -1) returnWordToBank(sourceIndex);
      }
    }

    function endDrag() {
      if (!drag) return;
      if (drag.target) drag.target.classList.remove('is-drop-target');
      if (drag.ghost) drag.ghost.remove();
      drag.chip.classList.remove('is-dragging');
      q2.group.classList.remove('is-drag-active');
      drag = null;
    }

    form.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || drag || isSubmitted) return;
      const source = event.target.closest('.word-chip, .word-slot.is-filled');
      if (!source) return;
      const chip = chipFromSource(source);
      if (!chip) return;
      drag = { source, chip, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, isDragging: false, target: null, ghost: null };
    });

    form.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.isDragging) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) return;
        drag.isDragging = true;
        drag.chip.classList.add('is-dragging');
        q2.group.classList.add('is-drag-active');
        drag.ghost = createElement('span', { className: 'drag-ghost', 'aria-hidden': 'true', text: drag.chip.dataset.word });
        document.body.append(drag.ghost);
        drag.source.setPointerCapture(drag.pointerId);
      }
      event.preventDefault();
      moveGhost(event.clientX, event.clientY);
      setDropTarget(findDropTarget(event.clientX, event.clientY));
    });

    form.addEventListener('pointerup', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (drag.isDragging) {
        dropChipOn(drag.chip, findDropTarget(event.clientX, event.clientY));
        // The click that follows a drag must not place the word a second time
        suppressClick = true;
        window.setTimeout(() => { suppressClick = false; }, 0);
      }
      endDrag();
    });

    form.addEventListener('pointercancel', endDrag);
    form.addEventListener('dragstart', (event) => {
      if (event.target.closest && event.target.closest('.word-bank, .word-sentences')) event.preventDefault();
    });

    /* ---------- Validation ---------- */
    // Returns the first control to fix, or null when the quiz is ready to grade
    function validateQuizForm() {
      const invalid = [];

      if (!checkNameField()) invalid.push(details.name);
      if (!checkFavoriteField()) invalid.push(details.favorite);

      if (!app.mode) {
        setFieldError({ container: q1.group, controls: [], errorElement: q1.error, message: QUIZ.messages.q1NoMode });
        invalid.push(q1.modeLink);
      } else if (!q1.radios.some((radio) => radio.checked)) {
        setFieldError({ container: q1.group, controls: q1.radios, errorElement: q1.error, message: QUIZ.messages.q1Missing });
        invalid.push(q1.radios[0]);
      } else {
        clearFieldError({ container: q1.group, controls: q1.radios, errorElement: q1.error });
      }

      const emptySlots = q2.slots.filter((slot) => !slot.chip);
      q2.slots.forEach((slot) => slot.element.classList.toggle('is-invalid', !slot.chip));
      if (emptySlots.length) {
        setFieldError({ container: q2.group, controls: [], errorElement: q2.error, message: QUIZ.messages.q2Missing });
        invalid.push(emptySlots[0].element);
      } else {
        clearFieldError({ container: q2.group, controls: [], errorElement: q2.error });
      }

      return invalid[0] || null;
    }

    /* ---------- Feedback & grading ---------- */
    const FEEDBACK_STYLES = {
      success: { symbol: '✓', className: 'feedback-badge--success' },
      partial: { symbol: '★', className: 'feedback-badge--partial' },
      error: { symbol: '✕', className: 'feedback-badge--error' },
    };

    function renderFeedback(container, status, badgeText, message) {
      const style = FEEDBACK_STYLES[status];
      const badge = createElement('span', { className: `feedback-badge ${style.className}` }, [
        createElement('span', { 'aria-hidden': 'true', text: style.symbol }),
        createElement('span', { text: badgeText }),
      ]);
      container.replaceChildren(badge, createElement('p', { text: message }));
      container.hidden = false;
    }

    // Current answers in a compact form (also what is saved and restored)
    function readAnswers() {
      const checked = q1.radios.find((radio) => radio.checked);
      return {
        mode: app.mode,
        favorite: details.favorite.value,
        q1: checked ? checked.value : '',
        slots: q2.slots.map((slot) => (slot.chip ? slot.chip.dataset.word : '')),
      };
    }

    function gradeAnswers(answers) {
      const q1Correct = answers.q1 === QUIZ.q1CorrectValue;
      const slotResults = answers.slots.map((word, index) => word === QUIZ.slotAnswers[index]);
      const q2CorrectCount = slotResults.filter(Boolean).length;
      const score = (q1Correct ? QUIZ.pointsPerAnswer : 0) + q2CorrectCount * QUIZ.pointsPerAnswer;
      return { q1Correct, slotResults, q2CorrectCount, score };
    }

    function showGrades(answers, grades) {
      const mode = answers.mode;

      // Question 1
      clearOptionEvaluation();
      const checked = q1.radios.find((radio) => radio.checked);
      if (checked) checked.closest('.option-card').classList.add(grades.q1Correct ? 'is-correct' : 'is-wrong');
      if (grades.q1Correct) renderFeedback(q1.feedback, 'success', QUIZ.feedback.correctBadge, QUIZ.feedback.q1Correct[mode]);
      else renderFeedback(q1.feedback, 'error', QUIZ.feedback.wrongBadge, QUIZ.feedback.q1Wrong[mode]);

      // Question 2: correct blanks turn green and lock, wrong ones are marked gently
      q2.slots.forEach((slot, index) => {
        const isCorrect = grades.slotResults[index];
        slot.isLocked = isCorrect;
        slot.element.classList.toggle('is-correct', isCorrect);
        slot.element.classList.toggle('is-wrong', !isCorrect);
      });
      const nextOpen = q2.slots.findIndex((slot) => !slot.isLocked);
      activeSlotIndex = nextOpen === -1 ? null : nextOpen;
      renderAllSlots();

      const total = q2.slots.length;
      if (grades.q2CorrectCount === total) {
        renderFeedback(q2.feedback, 'success', QUIZ.feedback.correctBadge, QUIZ.feedback.q2Correct);
      } else if (grades.q2CorrectCount > 0) {
        renderFeedback(q2.feedback, 'partial', QUIZ.feedback.partialBadge(grades.q2CorrectCount), QUIZ.feedback.q2Partial);
      } else {
        renderFeedback(q2.feedback, 'error', QUIZ.feedback.wrongBadge, QUIZ.feedback.q2Wrong);
      }
    }

    function saveQuizState(extra = {}) {
      const state = { ...readAnswers(), ...extra };
      app.quiz = state;
      storage.set(STORAGE_KEYS.quiz, state);
      return state;
    }

    /* ---------- Check ---------- */
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (isSubmitted) return;
      if (drag) endDrag();

      const firstInvalid = validateQuizForm();
      if (firstInvalid) {
        q1.feedback.hidden = true;
        q2.feedback.hidden = true;
        lastCheck = null;
        controls.submit.disabled = true;
        setStatus(QUIZ.status.initial);
        smoothScrollAndFocus(firstInvalid, 'center');
        return;
      }

      const answers = readAnswers();
      const grades = gradeAnswers(answers);
      showGrades(answers, grades);
      lastCheck = { answers, grades };
      saveQuizState({ score: grades.score, completed: false });

      // LMS: every valid check is reported as interactions (SCORM_SPEC part 5)
      const isCheckSaved = recordLmsCheck(answers, grades);

      if (!isCheckSaved) {
        // Feedback stays on screen; submit stays locked until a check is saved (part 7)
        lastCheck = null;
        controls.submit.disabled = true;
        setStatus(QUIZ.status.checkNotSaved, 'error');
      } else if (canSubmitInMode()) {
        controls.submit.disabled = false;
        setStatus(QUIZ.status.ready);
      } else {
        setStatus(QUIZ.status.unavailable);
      }
      q1.feedback.scrollIntoView({ behavior: isMotionReduced() ? 'auto' : 'smooth', block: 'nearest' });
    });

    /* ---------- Submit ---------- */
    function setFormLocked(isLocked) {
      [details.name, details.favorite, ...q1.radios].forEach((control) => { control.disabled = isLocked; });
      [...q2.chips, ...q2.slots.map((slot) => slot.element)].forEach((button) => { button.disabled = isLocked; });
      controls.check.disabled = isLocked;
    }

    // isSubmittedToLms: the card after a submit in the LMS (part 7) adds pass / fail,
    // the saved message and a button that continues to the discovery wall
    function renderSummary(answers, grades, { moveFocus = true, isSubmittedToLms = false } = {}) {
      const name = learnerName();
      const greeting = name ? `כל הכבוד ${name}!` : 'כל הכבוד!';
      const title = createElement('h3', { className: 'quiz-summary__title', id: 'quiz-summary-title' }, [
        document.createTextNode(`${greeting} איזה כיף שחקרת איתנו את עולם הפטריות`),
      ]);
      const list = createElement('ul', { className: 'quiz-summary__list' }, [
        createElement('li', {
          text: grades.q1Correct
            ? 'שאלה 1: ✓ זיהית נכון את התַּפְטִיר ואת התפקיד שלו.'
            : 'שאלה 1: ✕ התשובה עוד לא מדויקת – התַּפְטִיר הוא הרשת הלבנה שמזינה את הפִּטְרִיָּה.',
        }),
        createElement('li', { text: `שאלה 2: השלמת ${grades.q2CorrectCount} מתוך 3 משפטים נכון.` }),
      ]);
      const score = createElement('p', { className: 'quiz-summary__score', text: `הציון שלך: ${grades.score} מתוך ${QUIZ.maxScore}` });
      const body = [title, list, score];

      if (isSubmittedToLms) {
        const isPassed = grades.score >= QUIZ.passingScore;
        body.push(
          createElement('p', {
            className: 'quiz-summary__pass',
            'data-passed': String(isPassed),
            text: isPassed
              ? `עברת! ציון המעבר הוא ${QUIZ.passingScore}.`
              : `הפעם לא עברת. ציון המעבר הוא ${QUIZ.passingScore}.`,
          }),
          createElement('p', { className: 'quiz-summary__saved', text: 'התשובות והציון הועברו למערכת הלמידה.' }),
        );
        // Same-page link: no reload, so the LMS session is not closed by navigation
        const wallLink = createElement('a', { className: 'btn btn-candy btn-candy--sm', href: '#discovery-wall' }, [
          createElement('span', { text: 'ממשיכים לקיר התגליות' }),
        ]);
        wallLink.addEventListener('click', (event) => {
          event.preventDefault();
          smoothScrollAndFocus(qs('#discovery-wall'), 'start');
        });
        body.push(wallLink);
      }

      const panel = createElement('div', { className: 'quiz-summary', tabindex: '-1', role: 'region', 'aria-labelledby': 'quiz-summary-title' }, [
        createIcon('icon-prize', 'icon icon-64'),
        createElement('div', { className: 'quiz-summary__body' }, body),
      ]);
      controls.result.replaceChildren(panel);
      if (moveFocus) smoothScrollAndFocus(panel, 'center');
    }

    // After a submit in the LMS (part 7): only the quiz locks (fields, check, submit);
    // the rest of the page stays open, and the summary card shows the result
    function finishSubmit(answers, grades, { moveFocus = true } = {}) {
      isSubmitted = true;
      setFormLocked(true);
      controls.submit.disabled = true;
      renderSummary(answers, grades, { moveFocus, isSubmittedToLms: true });
    }


    controls.submit.addEventListener('click', () => {
      if (isSubmitted || !lastCheck || !canSubmitInMode()) return;
      const { answers, grades } = lastCheck;

      if (scormState.isConnected) {
        // Double click: the flag and the disabled button stop any second submit (part 7)
        isSubmitted = true;
        controls.submit.disabled = true;
        const isSaved = submitToLms(answers, grades);
        if (!isSaved) {
          // No window and no quit: the learner can submit again
          isSubmitted = false;
          controls.submit.disabled = false;
          setStatus(QUIZ.status.failed, 'error');
          return;
        }
        setStatus(QUIZ.status.submittedLms, 'success');
      } else {
        // Outside the LMS (spec part 6): nothing is saved and the form is not locked.
        // The summary is shown; changing an answer and checking again allows another submit.
        controls.submit.disabled = true;
        setStatus(QUIZ.status.submittedLocal);
        renderSummary(answers, grades);
        return;
      }

      // quizCompleted flag: a refresh keeps the progress and the personal summary
      saveQuizState({ score: grades.score, completed: true });
      finishSubmit(answers, grades);
    });

    /* ---------- Reset ---------- */
    function clearAnswers() {
      if (drag) endDrag();
      details.favorite.value = '';
      clearFieldError({ container: details.favorite, errorElement: details.favoriteError });
      clearFieldError({ container: details.name, errorElement: details.nameError });
      q1.radios.forEach((radio) => { radio.checked = false; });
      clearOptionEvaluation();
      clearFieldError({ container: q1.group, controls: q1.radios, errorElement: q1.error });
      clearFieldError({ container: q2.group, controls: [], errorElement: q2.error });
      [q1.feedback, q2.feedback].forEach((box) => {
        box.hidden = true;
        box.replaceChildren();
      });
      q2.slots.forEach((slot) => {
        if (slot.chip) setChipPlaced(slot.chip, false);
        slot.chip = null;
        slot.isLocked = false;
        slot.element.classList.remove('is-correct', 'is-wrong', 'is-invalid');
      });
      activeSlotIndex = 0;
      renderAllSlots();
    }

    // No reset button on the site. Used only when the route changes outside the LMS.
    function resetQuiz() {
      clearAnswers();
      isSubmitted = false;
      lastCheck = null;
      setFormLocked(false);
      controls.submit.disabled = true;
      controls.result.replaceChildren();
      app.quiz = null;
      storage.remove(STORAGE_KEYS.quiz);
    }

    /* ---------- Route changes ---------- */
    document.addEventListener('mehila:modechange', (event) => {
      applyQuestionOneVersion();
      const { previous } = event.detail;
      if (!previous) return; // First choice: nothing to undo

      if (scormState.isConnected) {
        // LMS, before the first check: update the wording only
        clearOptionEvaluation();
        q1.feedback.hidden = true;
        clearFieldError({ container: q1.group, controls: q1.radios, errorElement: q1.error });
        markChanged();
      } else {
        // Standalone: switching the route resets the form right away
        resetQuiz();
        setStatus('החלפתם מסלול – החידון התאפס ושאלה 1 הותאמה למסלול החדש.');
      }
    });

    /* ---------- Restore after refresh ---------- */
    function restoreAnswers(saved) {
      clearAnswers();
      if (QUIZ_FAVORITES.includes(saved.favorite)) details.favorite.value = saved.favorite;
      const radio = q1.radios.find((item) => item.value === saved.q1);
      if (radio) radio.checked = true;
      (saved.slots || []).forEach((word, index) => {
        const chip = chipByWord(word);
        if (!chip || !q2.slots[index]) return;
        q2.slots[index].chip = chip;
        setChipPlaced(chip, true);
      });
      renderAllSlots();
    }

    const QUIZ_FAVORITES = ['1', '2', '3'];

    applyNameVisibility();
    if (!hasLmsName()) details.name.value = storage.get(`${STORAGE_KEYS.quiz}.name`, '') || '';
    applyQuestionOneVersion();
    renderAllSlots();

    // Re-entry to the same attempt (part 7): the quiz comes from cmi.suspend_data only.
    // Not in review / browse: there the quiz stays open for practice.
    const saved = app.quiz;
    if (canWriteToLms() && saved && saved.mode === app.mode && isValidMode(saved.mode)) {
      restoreAnswers(saved);
      const answers = readAnswers();
      const grades = gradeAnswers(answers);
      showGrades(answers, grades);
      if (saved.completed) {
        // Already submitted: locked quiz and the summary card again
        setStatus(QUIZ.status.submittedLms, 'success');
        finishSubmit(answers, grades, { moveFocus: false });
      } else {
        // Answers of the last check with their feedback; submit is open
        lastCheck = { answers, grades };
        controls.submit.disabled = false;
        setStatus(QUIZ.status.ready);
      }
    }

    initQuizSubmitGuard();
  }

  /* ------------------------------------------------------------------------
     10. Discovery wall (Padlet): instruction above the board by route
     ------------------------------------------------------------------------ */
  function initDiscoveryWall() {
    const instruction = qs('#wall-instruction');
    if (!instruction) return;
    const render = () => {
      instruction.textContent = app.mode ? WALL_INSTRUCTIONS[app.mode] : '';
      instruction.hidden = !app.mode;
    };
    document.addEventListener('mehila:modechange', render);
    render();
  }

  /* ------------------------------------------------------------------------
     11. SCORM 1.2 connection
     - Connected: learner name from cmi.core.student_name, interactions on every
       check (learning_place on the first check only), and on submit: score,
       passed/failed, exit = logout, suspend_data, save, quit.
     - Standalone: no API call at all; everything stays in localStorage.
     ------------------------------------------------------------------------ */
  const scormState = {
    isConnected: false,
    lessonMode: 'normal',
    hasQuit: false,
    learnerName: '',
    modeWritten: false,  // interactions.0 already written (from suspend_data)
  };

  // Guarded read: never touches the API when there is no LMS connection
  function scormGet(field) {
    if (!scormState.isConnected) return '';
    const value = window.pipwerks.SCORM.get(field);
    return typeof value === 'string' ? value.trim() : '';
  }

  // Set one field; log the rejected field name so it is easy to find in the console.
  // Guarded like scormGet: without an LMS connection the API is never called.
  function scormSet(field, value) {
    if (!scormState.isConnected) return false;
    const isOk = window.pipwerks.SCORM.set(field, value);
    if (!isOk) console.warn(`SCORM: the LMS rejected ${field} = "${value}"`);
    return isOk;
  }

  // LMS format "Last, First" -> first name only (the site is for children).
  // Takes what follows the first comma; with no comma, the whole string.
  function getFirstName(rawName) {
    const name = (rawName || '').trim();
    const commaIndex = name.indexOf(',');
    return commaIndex === -1 ? name : name.slice(commaIndex + 1).trim();
  }

  // Writes only in normal mode; review / browse just show the content
  // and never after quit (the session is closed once the quiz is submitted)
  const canWriteToLms = () => scormState.isConnected && !scormState.hasQuit && scormState.lessonMode === 'normal';
  // Submitting is possible outside the LMS (nothing is saved) and in normal mode
  const canSubmitInMode = () => !scormState.isConnected || scormState.lessonMode === 'normal';

  function showNotice(message) {
    const notice = qs('#site-notice');
    if (!notice) return;
    qs('#notice-text').textContent = message;
    notice.hidden = false;
  }

  function formatScormTime(date) {
    return [date.getHours(), date.getMinutes(), date.getSeconds()]
      .map((part) => String(part).padStart(2, '0'))
      .join(':');
  }

  /* ---------- suspend_data: short JSON, well under 4,096 characters ---------- */
  function buildSuspendData() {
    const quiz = app.quiz;
    const data = {
      v: 2,
      m: app.mode || '',
      l: scormState.modeWritten ? 1 : 0,
      s: { h: app.stations.home.map(Number), f: app.stations.farm.map(Number) },
    };
    if (quiz) {
      data.q = {
        f: quiz.favorite || '',
        a: quiz.q1 || '',
        w: (quiz.slots || []).map((word) => QUIZ.words.indexOf(word)),
        sc: Number(quiz.score) || 0,
        c: quiz.completed ? 1 : 0,
      };
    }
    return JSON.stringify(data).slice(0, 4000);
  }

  function readSuspendData() {
    const raw = scormGet('cmi.suspend_data');
    if (!raw) return;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    if (!data || data.v !== 2) return;
    if (isValidMode(data.m)) app.mode = data.m;
    scormState.modeWritten = data.l === 1 && isValidMode(data.m);
    app.modeLocked = scormState.modeWritten;
    if (data.s) {
      app.stations = sanitizeStations({ home: data.s.h, farm: data.s.f });
    }
    if (data.q) {
      app.quiz = {
        mode: app.mode,
        favorite: String(data.q.f || ''),
        q1: String(data.q.a || ''),
        slots: Array.isArray(data.q.w) ? data.q.w.map((index) => QUIZ.words[index] || '') : [],
        score: Number(data.q.sc) || 0,
        completed: data.q.c === 1,
      };
    }
  }

  // Station progress also goes to the LMS, so it follows the learner
  function saveLmsProgress() {
    if (!canWriteToLms()) return;
    scormSet('cmi.suspend_data', buildSuspendData());
    window.pipwerks.SCORM.save();
  }

  /* ---------- Check = one more report in cmi.interactions (same attempt) ---------- */
  function writeInteraction(index, item, time) {
    const prefix = `cmi.interactions.${index}`;
    const fields = [
      [`${prefix}.id`, item.id],
      [`${prefix}.type`, item.type],
      [`${prefix}.student_response`, item.response],
    ];
    // pattern and weighting only for questions that count toward the score (part 4)
    if (item.pattern) fields.push([`${prefix}.correct_responses.0.pattern`, item.pattern]);
    fields.push([`${prefix}.result`, item.result]);
    if (item.weighting) fields.push([`${prefix}.weighting`, item.weighting]);
    fields.push([`${prefix}.time`, time]);
    // Try every field (no short-circuit) so each rejected one is logged
    return fields.map(([field, value]) => scormSet(field, value)).every(Boolean);
  }

  function writeScore(score) {
    return [
      scormSet('cmi.core.score.min', '0'),
      scormSet('cmi.core.score.max', String(QUIZ.maxScore)),
      scormSet('cmi.core.score.raw', String(score)),
    ].every(Boolean);
  }

  function recordLmsCheck(answers, grades) {
    if (!canWriteToLms()) return true;
    const time = formatScormTime(new Date());
    // SCORM 1.2 cannot overwrite interactions: every attempt goes to the next indexes
    let index = parseInt(scormGet('cmi.interactions._count'), 10) || 0;
    let isOk = true;

    // Interactions in the order of the mapping table (SCORM_SPEC part 4)
    const items = [];

    // Row 0: the learning route, on the first check only; then the route locks
    if (!scormState.modeWritten) {
      items.push({ id: 'learning_place', type: 'choice', response: QUIZ.modeLetters[answers.mode], result: 'neutral' });
    }

    // Row 1: favorite station (survey, not scored)
    items.push({ id: 'Q0_favorite_place', type: 'choice', response: QUIZ.favoriteLetters[answers.favorite], result: 'neutral' });

    // Row 2: question 1
    items.push({
      id: 'Q1_underground_part',
      type: 'choice',
      response: QUIZ.q1Letters[answers.q1],
      pattern: QUIZ.q1Letters[QUIZ.q1CorrectValue],
      result: grades.q1Correct ? 'correct' : 'wrong',
      weighting: '1',
    });

    // Rows 3–5: one interaction per blank in question 2
    answers.slots.forEach((word, slotIndex) => {
      items.push({
        id: QUIZ.slotIds[slotIndex],
        type: 'fill-in',
        response: QUIZ.wordKeys[word],
        pattern: QUIZ.wordKeys[QUIZ.slotAnswers[slotIndex]],
        result: grades.slotResults[slotIndex] ? 'correct' : 'wrong',
        weighting: '1',
      });
    });

    items.forEach((item) => {
      isOk = writeInteraction(index, item, time) && isOk;
      index += 1;
    });

    if (!scormState.modeWritten) {
      scormState.modeWritten = true;
      app.modeLocked = true; // From here on the route stays fixed in the LMS
      emit('modelock');
    }

    // The score is sent only on submit (part 5); here only the progress is kept
    isOk = scormSet('cmi.suspend_data', buildSuspendData()) && isOk;
    const isSaved = window.pipwerks.SCORM.save();
    if (!isSaved) console.warn('SCORM: commit (save) failed');
    return isOk && isSaved;
  }

  /* ---------- Submit = score + passed/failed + exit + suspend data, save, quit (part 5) ---------- */
  function submitToLms(answers, grades) {
    if (!canWriteToLms()) return false;
    let isOk = writeScore(grades.score);
    // completed is not used: the quiz has a passing score
    const status = grades.score >= QUIZ.passingScore ? 'passed' : 'failed';
    isOk = scormSet('cmi.core.lesson_status', status) && isOk;
    isOk = scormSet('cmi.core.exit', 'logout') && isOk;
    // Mark the quiz as submitted inside suspend_data, so re-entry shows it locked
    app.quiz = { ...answers, score: grades.score, completed: true };
    isOk = scormSet('cmi.suspend_data', buildSuspendData()) && isOk;
    const isSaved = window.pipwerks.SCORM.save();
    if (!isSaved) console.warn('SCORM: commit (save) failed');
    if (!isOk || !isSaved) {
      app.quiz = { ...answers, score: grades.score, completed: false };
      return false;
    }
    // pipwerks remembers cmi.core.exit only when it is read, not when it is set, so on
    // quit it would write "suspend" over our "logout" when the status is failed.
    // After a submit we set exit ourselves: turn off its automatic exit handling.
    window.pipwerks.SCORM.handleExitMode = false;
    quitScorm(); // Right after the save; pagehide will not call it again
    return true;
  }

  // Disabled buttons may still get pointer events: block word dragging once submitted
  function initQuizSubmitGuard() {
    const wordGroup = qs('#q2-group');
    if (!wordGroup) return;
    wordGroup.addEventListener('pointerdown', (event) => {
      if (qs('#quiz-check').disabled) event.stopPropagation();
    }, true);
  }

  // Close the session exactly once
  function quitScorm() {
    if (!scormState.isConnected || scormState.hasQuit) return;
    scormState.hasQuit = true;
    window.pipwerks.SCORM.quit();
  }

  function initScorm() {
    const scorm = window.pipwerks && window.pipwerks.SCORM;
    // Only try to connect when an LMS API window may exist (avoids console errors
    // such as "API not found" when the page runs on its own).
    scormState.isConnected = Boolean(scorm && hasScormApi() && scorm.init());

    if (!scormState.isConnected) {
      showNotice(NOTICES.outsideLms);
      return;
    }

    scormState.lessonMode = scormGet('cmi.core.lesson_mode') || 'normal';
    if (scormState.lessonMode === 'review') showNotice(NOTICES.reviewMode);
    if (scormState.lessonMode === 'browse') showNotice(NOTICES.browseMode);

    scormState.learnerName = getFirstName(scormGet('cmi.core.student_name'));
    if (scormState.learnerName) {
      const title = qs('#hero-title');
      if (title) title.textContent = `ברוכים הבאים למחילה, ${scormState.learnerName}!`;
    }

    // Inside the LMS the state comes only from cmi.suspend_data, never from this
    // browser's localStorage (a new attempt starts clean, even after practice outside)
    app.mode = null;
    app.modeLocked = false;
    app.stations = sanitizeStations(null);
    app.quiz = null;
    readSuspendData();

    window.addEventListener('pagehide', quitScorm);
  }

  // Look for the SCORM 1.2 "API" object in this window's parents / opener
  function hasScormApi() {
    const findIn = (start) => {
      let win = start;
      for (let depth = 0; win && depth < 10; depth += 1) {
        try {
          if (win.API) return true;
          if (win.parent === win) break;
          win = win.parent;
        } catch {
          return false; // Cross-origin frame: no API reachable here
        }
      }
      return false;
    };
    try {
      return findIn(window) || Boolean(window.opener && findIn(window.opener));
    } catch {
      return false;
    }
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  document.addEventListener('DOMContentLoaded', () => {
    loadLocalState();
    initScorm();          // In the LMS, suspend_data replaces the local state
    initMotionPreferences();
    initNavigation();
    initMushroomExplorer();
    initLearningMode();
    initTour();
    initQuizForm();
    initDiscoveryWall();
    initKeyTerms();       // After all texts are in place
    initFontSize();
    initBarSpace();
    initGifs();
  });
})();

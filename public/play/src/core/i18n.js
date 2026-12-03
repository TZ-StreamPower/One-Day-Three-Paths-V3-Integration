/**
 * Bilingual i18n loader (en-GB & zh-CN).
 * Loads WP1's content/<lang>/ui.json and content/<lang>/facts.json when present,
 * and seamlessly merges with built-in fallback strings so the UI never breaks.
 */

const BUILTIN_UI = {
  'en-GB': {
    appTitle: 'UCL East — A First-Person Day',
    disclaimer: 'Every autistic person is different. Use this as a guide.',
    welcome: {
      heading: 'Welcome to UCL East',
      lead: 'Try out moments from a first day at campus — routes, the café, lectures, seminars, and sudden changes. There are no wrong answers and no scores. Take it at your own pace.',
      noticeTitle: 'Content & sensory notice',
      noticeBody: 'This experience can include loud sounds, bright light changes, camera sway, visual distortion, and physical-feeling visuals (such as eye redness or temple pressure cues, representing one possible physical feeling) that may cause dizziness or discomfort. You can click "I\'m uncomfortable", turn on Calm mode, mute sound, or pause at any time.',
      audiencePrompt: 'How are you playing today?',
      audienceSelf: 'My own settings',
      audienceSelfSub: 'For autistic students (defaults to Standard, adjust to suit you)',
      audienceExp: 'Experience mode',
      audienceExpSub: 'For classmates & staff (defaults to Dramatic after sound calibration)',
      startSound: 'Start with sound',
      startMuted: 'Start muted',
    },
    setup: {
      title: 'Quick setup',
      fullTitle: 'Sensory preferences',
      prefPrompt: 'Which of these feels closest to you?',
      prefSound: 'Sounds distract or tire me',
      prefLight: 'Bright lights and glare tire me',
      prefChange: 'Sudden changes are hardest',
      presetLabel: 'Sensory level',
      presets: {
        calm: 'Calm',
        light: 'Light',
        standard: 'Standard',
        dramatic: 'Dramatic',
        strong: 'Dramatic',
        custom: 'Custom',
      },
      bagLabel: 'Pack your bag (up to 4, optional)',
      bagHint: 'You can also bring nothing.',
      skinLabel: 'Hand skin tone',
      goBtn: 'Begin',
      goBedroom: 'Go to your room',
      backBtn: 'Back',
    },
    calibration: {
      title: 'Sound calibration',
      subtitle: 'Before entering, listen to the reference sounds and adjust your device volume to a comfortable level.',
      step1: 'Step 1: Listen to reference sound',
      step1Desc: 'Plays a medium-level reference pink noise as an everyday baseline.',
      playPink: 'Play reference sound',
      step2: 'Step 2: Preview loudest dramatic cue',
      step2Desc: 'Plays a short preview of the loudest cue in Dramatic mode (capped within safe limits).',
      playPeak: 'Preview loudest cue',
      stopAudio: 'Stop preview',
      volumeLabel: 'Master volume',
      tooLoud: 'Too loud — lower level',
      tooLoudFeedback: 'Volume and intensity lowered for you.',
      tryIt: 'Try visual preview',
      confirmBtn: 'Confirm and continue',
      skipMuted: 'Continue muted',
    },
    uncomfortable: {
      button: "I'm uncomfortable",
      title: 'Take a breather',
      body: 'All sound and visual effects have faded out and paused. Take your time — there is no rush.',
      switchCalm: 'Switch to Calm mode',
      resume: 'Resume',
      openSettings: 'Adjust settings',
    },
    breather: {
      button: "I'm uncomfortable",
      title: 'Take a breather',
      body: 'All sound and visual effects have faded out and paused. Take your time — there is no rush.',
      switchCalm: 'Switch to Calm mode',
      resume: 'Resume',
      openSettings: 'Adjust settings',
    },
    bodyCaptions: {
      eyeSting: 'The light stings your eyes — you want to squint.',
      eyeRedDry: 'Your eyes feel red and dry.',
      headThrob: 'Your temples throb with a steady ache.',
      headFog: 'Your head feels foggy, making it hard to think.',
      earRing: 'A high hum lingers in your ears.',
      earNoFilter: 'Every sound feels equally loud — it is hard to pick one out.',
      bodyHeart: 'Your heart is beating fast.',
      bodyTremor: 'Your hands are trembling slightly.',
      bodyTense: 'Your shoulders feel tight.',
      fatigueHeavy: 'You feel very tired, and your eyelids feel heavy.',
      recoverEyes: 'Your eyes are starting to feel more comfortable.',
      recoverEars: 'The ringing in your ears is fading.',
      recoverHeart: 'Your heartbeat is slowing down.',
    },
    somatic: {
      title: 'Body coping actions',
      coverEars: 'Cover ears',
      closeEyes: 'Close eyes',
      openEyesHint: 'Tap anywhere to open eyes',
      stepAside: 'Step aside',
      drinkWater: 'Water / snack',
      focusListen: 'Focus listen',
      focusListening: 'Focusing…',
      rubEyes: 'Rubbed eyes',
    },
    demo: {
      title: 'Demo mode',
      scene: 'Scene',
      load: 'Load',
      calm: 'Calm',
      standard: 'Standard',
      dramatic: 'Dramatic',
      startle: 'Startle',
      glare: 'Glare',
      overload: 'Overload',
      brush: 'Brush',
      reset: 'Reset',
    },
    items: {
      headphones: { name: 'Headphones / earplugs', desc: 'Softens sound and muffles loud spaces' },
      sunglasses: { name: 'Sunglasses', desc: 'Reduces bright light and floor glare' },
      snack: { name: 'Water & snack', desc: 'Helps you recharge when you pause to rest' },
      note: { name: 'Note / phone screen', desc: 'Unlocks "show a note or screen" choices' },
    },
    topbar: {
      pause: 'Pause',
      soundOn: 'Sound on',
      soundOff: 'Muted',
      calm: 'Calm mode',
      clearText: 'Clear text',
      settings: 'Settings',
      resources: 'Resources',
      uncomfortable: "I'm uncomfortable",
      langSwitch: '中文',
      loadAria: 'Current sensory state: {band}',
      bands: {
        calm: 'Calm',
        busy: 'Busy',
        overload: 'Overload moment',
      },
    },
    panel: {
      tapAdvance: 'Tap to read next',
      nextLine: 'Read more',
      innerBtn: 'What you notice',
      innerToggle: 'You might notice…',
      innerHide: 'Hide thoughts',
      goToChoices: 'Make a choice ›',
      choosePrompt: 'What would you like to do?',
      openChoices: 'Make a choice ›',
      viewChoice: 'View choice ›',
      choicesTitle: 'Your choice',
      resultTitle: 'How that went',
      hidePanel: 'Look around',
      showPanel: 'Show story',
      resultAsk: 'Does this feel right for you?',
      tryAnother: 'Try another way',
      continue: 'Continue',
      finish: 'Finish',
      helpBtn: 'What people around you can do ›',
      whatIfOn: 'What-if: Supportive environment',
      whatIfOff: 'Try a different environment ›',
      whatIfTitle: 'Try a different environment',
      whatIfActiveNote: 'Replaying this moment with a supportive change from people around you.',
      learnMore: 'Learn more ›',
      back: '← Back',
      gearOn: 'On',
      gearOff: 'Off',
      exampleDisclaimer: 'Example dialogue, not real directions.',
      stillChecking: 'Still being checked',
      confirmedFact: 'From the UCL East Guide',
      gotIt: 'Got it',
      close: 'Close',
      tapWhereToLook: 'Tap where you want to look',
      leaveHomeNow: 'Head to Stratford Station ›',
      readyToGo: 'Ready to go?',
      readyLeave: 'Head out now',
      readyStay: 'Look around more',
      phoneMap: 'UCL Go · Map',
      phoneTimetable: 'UCL Go · Timetable',
      closePhone: 'Put phone away',
      rhythmTitle: 'Discussion rhythm',
      rhythmRuleShow: 'Show unwritten rule',
      rhythmRuleHide: 'Hide rule',
      rhythmRuleText: 'People often join in when someone finishes and there is a short pause.',
      rhythmSpeaking: ['"...I agree with that point"', '"...and in the reading it said"', 'Pause — gap to speak', '"...maybe we could also check"', '"...yes, on page twelve"', 'Pause — gap to speak'],
      interstitialContinue: 'Keep walking ›',
    },
    tags: {
      prepare: 'Prepare ahead',
      phrase: 'Prepared phrase',
      point: 'Pointing',
      note: 'Note / screen',
      friend: 'With a friend',
      wait: 'Waiting',
      quiet: 'Quiet space',
      help: 'Asking for help',
      headphones: 'Headphones',
      sunglasses: 'Sunglasses',
      rest: 'Taking a rest',
      landmark: 'Landmark',
      map: 'Campus map',
      coverEars: 'Covered ears',
      closeEyes: 'Closed eyes briefly',
      stepAside: 'Stepped aside',
      drinkWater: 'Had water / snack',
      focusListen: 'Focused listening',
    },
    overload: {
      title: 'Overload moment',
      body: 'There is a lot of sensory information right now. You have not done anything wrong. Pick one way to slow things down.',
      optHeadphones: 'Put on headphones',
      optQuiet: 'Step to a quieter spot',
      optPause: 'Pause for a moment',
      recovered: 'You are back in a state where you can think clearly.',
    },
    pause: {
      title: 'Paused',
      resume: 'Resume',
      myDay: 'My Day (replay any scene)',
      settings: 'Sensory & sound settings',
      modes: 'Switch mini-game / mode',
      restart: 'Start again',
      exitGuide: 'Return to guide',
      noLogYet: 'Strategies you try will appear here — no scores, just a record for you.',
    },
    resources: {
      title: 'Support & Resources',
      tabContacts: 'Contacts',
      tabPlaces: 'Places',
      tabTips: '10 Tips',
      tabGlossary: 'Words',
      crisisTitle: 'If you are in crisis',
      crisisBody: 'Newham Mental Health Crisis Line (24 hours): 0800 073 0066 · Emergency: 999',
      contacts: [
        { name: 'Marshgate Reception & Security (24 hours)', detail: '020 8016 7900 · 7 Sidings Street, E20 2AE' },
        { name: 'One Pool Street Reception & Security (24 hours)', detail: '020 8016 8500 · 1 Pool Street, E20 2AF' },
        { name: 'Student Support and Wellbeing', detail: 'Marshgate Floor 2 · askUCL · +44 (0)20 3108 8836', toVerify: 'Opening hours: Still being checked' },
        { name: 'Disability and Neurodiversity Team', detail: 'Book via askUCL · In person at Marshgate, phone, or Microsoft Teams' },
        { name: 'One Desk IT', detail: 'Marshgate Floor 2 · Mon–Fri 9:00–17:00 in person & live online chat (text option available)' },
        { name: 'Digital Accessibility Hub', detail: 'Marshgate Floor 2 & One Pool Street Floor 1 (for students with approved adjustments)' },
      ],
      places: [
        { name: 'Building access', detail: 'Students & staff: 7:00–22:00 daily. Public: 9:00–18:00 daily.' },
        { name: 'Contemplation Room (Quiet space)', detail: 'Marshgate Core A, Floor 1. One Pool Street floor: Still being checked.', toVerify: true },
        { name: 'Library', detail: 'Marshgate Floor 2. Which floor is quietest: Still being checked.', toVerify: true },
        { name: 'Marshgate Café', detail: 'Ground floor. Open to the public; 12:00–14:00 is usually busiest. Term-time hours: Still being checked.', toVerify: true },
        { name: 'Pool Street Café', detail: 'One Pool Street Ground floor (also accessible from outside). Mon–Fri 8:00–16:30.' },
        { name: 'Neuroconnect@UCL', detail: 'Student-run community for neurodivergent students at UCL. How to join: Still being checked.', toVerify: true },
      ],
      tips: [
        'Walk your route at a quieter time first, such as before 9:00 on a weekday.',
        'The fastest route is not always the best route for you. A slightly longer, quieter walk is a good choice.',
        'Remember visual landmarks (like the churros van, Aquatics Centre, or red Orbit tower) as well as maps.',
        'Pack items that help you feel grounded: headphones, sunglasses, water and a snack, or a short note.',
        'Find quiet spots early — before you need them.',
        'Try eating before 12:00 or after 14:00 to avoid the busiest café rush.',
        'Pointing, showing a written note, or showing your phone screen are all completely valid ways to communicate.',
        'It is fine to step out of a lecture quietly or say "No thanks" to social invitations.',
        'Check the London Stadium calendar and keep a backup plan for matchdays.',
        'You do not have to manage everything alone — asking reception, IT, friends, or Student Support is a good option.',
      ],
      glossary: [
        { term: 'Sensory overload', def: 'When there is too much sound, light, smell, or touch for your brain to process at once.' },
        { term: 'Masking', def: 'Hiding autistic traits to fit in with the environment around you. This can be very exhausting.' },
        { term: 'Unwritten rules', def: 'Things people expect you to know even though nobody has clearly explained them.' },
        { term: 'Autistic person', def: 'Someone who experiences and understands the world in a different way. Autism is not an illness.' },
      ],
    },
    ending: {
      miniTitle: 'Mini-game complete',
      fullTitle: 'Home for the evening',
      closingLine: 'There is no right or wrong way to feel. If something felt hard, that is okay. Asking for help is a good choice.',
      strategiesTitle: 'Strategies you tried',
      helpTitle: 'What people around you can do',
      tryAgain: 'Try again',
      playFull: 'Play the full day',
      backGuide: 'Return to guide',
      feedbackBtn: 'Tell us what you think (2 min)',
      privacyNote: 'Your sensory settings and choices stay only on this device.',
    },
    modes: {
      full: { name: 'Full Day at UCL East', desc: 'Home → Stratford Station → Campus → Matchday return (20–25 min)' },
      route: { name: 'Ch 1 · Route to Campus', desc: 'Stratford Station to UCL East (01–08 · ≤5 min)' },
      cafe: { name: 'Ch 2 · Ordering at the Café', desc: 'Marshgate Café counter (12–13 · ≤4 min)' },
      matchday: { name: 'Ch 3 · Matchday Crowds', desc: 'Plan changes & Westfield return (22–24 · ≤5 min)' },
      lecture: { name: 'Ch 4 · Leaving a Lecture', desc: 'Stepping out mid-lecture (20 · ≤3 min)' },
      seminar: { name: 'Ch 4 · Group Discussion', desc: 'Joining a seminar conversation (21 · ≤3 min)' },
      app: { name: 'Ch 4 · App Not Working', desc: 'UCL Go & eduroam troubleshooting (18 · ≤3 min)' },
    },
    chapters: {
      0: 'Before you arrive',
      1: 'Ch 1 · Finding your way',
      2: 'Ch 2 · Entering the building',
      3: 'Ch 3 · Busy & noisy spaces',
      4: 'Ch 4 · Unwritten rules & help',
      5: 'Ch 5 · When plans change',
    },
    captions: {
      footsteps: 'Footsteps ahead',
      gateBeep: 'Gate: soft beep',
      trayClatter: 'Nearby: trays clattering',
      dogBark: 'Ahead: a dog barks briefly',
      siren: 'Distant: ambulance siren',
      crowdHum: 'Around you: crowd hum',
      lockerShut: 'Nearby: locker door shuts',
      tinnitus: 'In your ears: a faint high ringing',
      heartbeat: 'Body: steady heartbeat thump',
      clockTick: 'Room: clock ticking sounds louder',
      keyboardClick: 'Nearby: keyboard clicks and pen taps',
      fluorescentHum: 'Overhead: fluorescent light hum',
      ventilation: 'Room: ventilation airflow hum',
      whistle: 'Ahead: steward guidance whistle',
      whisperCall: 'Nearby: a quiet phone call stands out',
      chairScrape: 'Nearby: chair scraping the floor',
      cough: 'Nearby: someone coughing',
      babbleWall: 'Around you: overlapping wall of voices',
      glareAfterimage: 'Vision: soft afterimage from bright glare',
    },
  },
  'zh-CN': {
    appTitle: 'UCL East — 第一人称校园一天',
    disclaimer: '每位自闭症人士都不相同。请把这当作参考。',
    welcome: {
      heading: '欢迎来到 UCL East',
      lead: '提前体验入学第一天里的常见片段——找路线、咖啡馆点餐、讲座、研讨课和计划变化。没有错误答案，也不计分，你可以按自己的节奏反复尝试。',
      noticeTitle: '内容与感官提示',
      noticeBody: '本体验包含较大的声音、灯光变化、镜头摇晃、视觉变形，以及“一种可能的身体感受”画面（如眼睛发红、太阳穴压迫感等画面表现），可能引起头晕或不适。你可以随时点击顶部的「我不舒服」、开启「平静」模式、静音或暂停。',
      audiencePrompt: '你今天以哪种方式体验？',
      audienceSelf: '我自己的设置',
      audienceSelfSub: '面向自闭症学生（默认标准档，按需调整）',
      audienceExp: '体验模式',
      audienceExpSub: '面向同学与教职员工（默认夸张档，进入前可校准声音）',
      startSound: '开声音开始',
      startMuted: '静音开始',
    },
    setup: {
      title: '快速设置',
      fullTitle: '感官偏好设置',
      prefPrompt: '下面哪一项最接近你的感受？',
      prefSound: '声音会让我分心或疲惫',
      prefLight: '强光和反光会让我累',
      prefChange: '突然的变化最难应对',
      presetLabel: '感官强度预设',
      presets: {
        calm: '平静',
        light: '轻',
        standard: '标准',
        dramatic: '夸张',
        strong: '夸张',
        custom: '自定义',
      },
      bagLabel: '收拾随身包（最多 4 件，可不带）',
      bagHint: '什么都不带也没关系。',
      skinLabel: '手部肤色',
      goBtn: '开始体验',
      goBedroom: '进入卧室准备',
      backBtn: '返回',
    },
    calibration: {
      title: '声音校准',
      subtitle: '在进入体验前，请先试听参考声音并调整设备音量，确保听感舒适。',
      step1: '步骤 1：试听中等背景声',
      step1Desc: '播放一段中等响度的粉噪声，作为日常环境基准。',
      playPink: '播放参考声',
      step2: '步骤 2：试听夸张档最响片段',
      step2Desc: '播放一次夸张档里最响的事件预览（仍受安全上限保护）。',
      playPeak: '试听最响片段',
      stopAudio: '停止试听',
      volumeLabel: '总音量',
      tooLoud: '太响了，自动调低',
      tooLoudFeedback: '已为你调低音量并柔化强度。',
      tryIt: '试一下画面效果',
      confirmBtn: '确认并继续',
      skipMuted: '静音跳过',
    },
    uncomfortable: {
      button: '我不舒服',
      title: '歇一会儿',
      body: '所有声音和画面效果已暂停并淡出。你可以慢慢休息，不需要赶时间。',
      switchCalm: '切换到平静模式',
      resume: '继续体验',
      openSettings: '调整感官设置',
    },
    breather: {
      button: '我不舒服',
      title: '歇一会儿',
      body: '所有声音和画面效果已暂停并淡出。你可以慢慢休息，不需要赶时间。',
      switchCalm: '切换到平静模式',
      resume: '继续体验',
      openSettings: '调整感官设置',
    },
    bodyCaptions: {
      eyeSting: '眼睛很刺，想眯起来。',
      eyeRedDry: '眼睛发红、发涩。',
      headThrob: '太阳穴一跳一跳地疼。',
      headFog: '头里嗡嗡的，很难想事情。',
      earRing: '耳朵里一直有嗡嗡声。',
      earNoFilter: '所有声音一样大，分不出哪个是重要的。',
      bodyHeart: '心跳得很快。',
      bodyTremor: '手有点发抖。',
      bodyTense: '肩膀很紧。',
      fatigueHeavy: '你觉得很累，眼皮很重。',
      recoverEyes: '眼睛慢慢舒服了。',
      recoverEars: '耳朵里的嗡嗡声渐渐小了。',
      recoverHeart: '心跳慢下来了。',
    },
    somatic: {
      title: '身体应对动作',
      coverEars: '捂住耳朵',
      closeEyes: '闭上眼睛',
      openEyesHint: '轻点任意处睁开眼睛',
      stepAside: '退到一边',
      drinkWater: '喝水/吃零食',
      focusListen: '聚焦听',
      focusListening: '正在聚焦听…',
      rubEyes: '揉了揉眼睛',
    },
    demo: {
      title: '演示模式',
      scene: '场景',
      load: '负荷',
      calm: '平静',
      standard: '标准',
      dramatic: '夸张',
      startle: '受惊',
      glare: '强光',
      overload: '过载',
      brush: '擦肩',
      reset: '重置',
    },
    items: {
      headphones: { name: '耳机 / 耳塞', desc: '减弱嘈杂声音，降低环境刺激' },
      sunglasses: { name: '太阳镜', desc: '减轻强光与地面反光' },
      snack: { name: '水和零食', desc: '休息时补充精力、缓解疲惫' },
      note: { name: '纸条 / 手机屏幕', desc: '解锁「出示纸条或屏幕」沟通选项' },
    },
    topbar: {
      pause: '暂停',
      soundOn: '声音已开',
      soundOff: '已静音',
      calm: '平静模式',
      clearText: '清晰文本',
      settings: '设置',
      resources: '资源',
      uncomfortable: '我不舒服',
      langSwitch: 'EN',
      loadAria: '当前感官状态：{band}',
      bands: {
        calm: '平静',
        busy: '较吵',
        overload: '过载时刻',
      },
    },
    panel: {
      tapAdvance: '点按继续阅读',
      nextLine: '继续阅读',
      innerBtn: '内心感受',
      innerToggle: '你可能会注意到……',
      innerHide: '收起内心想法',
      goToChoices: '去做选择 ›',
      choosePrompt: '你想怎么做？',
      openChoices: '做出选择 ›',
      viewChoice: '查看选择 ›',
      choicesTitle: '做出选择',
      resultTitle: '这样做之后',
      hidePanel: '看看周围',
      showPanel: '展开文字',
      resultAsk: '这样做适合你吗？',
      tryAnother: '换一种方式再试',
      continue: '继续',
      finish: '完成',
      helpBtn: '身边的人可以怎么做 ›',
      whatIfOn: '已开启：换个环境',
      whatIfOff: '换个环境试试 ›',
      whatIfTitle: '换个环境试试',
      whatIfActiveNote: '正在重播同一情境：周围的人做出了支持性的改变。',
      learnMore: '了解更多 ›',
      back: '← 返回',
      gearOn: '戴上',
      gearOff: '摘下',
      exampleDisclaimer: '示例对话，不代表真实指路。',
      stillChecking: '还在确认中',
      confirmedFact: '来自《UCL East 指南》',
      gotIt: '知道了',
      close: '关闭',
      tapWhereToLook: '点按你想看的地方',
      leaveHomeNow: '直接出发去车站 ›',
      readyToGo: '准备出发了吗？',
      readyLeave: '出发',
      readyStay: '再看一遍',
      phoneMap: 'UCL Go · 校园地图',
      phoneTimetable: 'UCL Go · 课表',
      closePhone: '收起手机',
      rhythmTitle: '讨论节奏条',
      rhythmRuleShow: '显示不成文规则',
      rhythmRuleHide: '隐藏规则',
      rhythmRuleText: '人们常在别人说完、出现停顿时接话。',
      rhythmSpeaking: ['「……我同意这个观点」', '「……文献里也提到」', '停顿 — 可以接话的空隙', '「……我们也可以看看」', '「……对，在第十二页」', '停顿 — 可以接话的空隙'],
      interstitialContinue: '继续往前走 ›',
    },
    tags: {
      prepare: '提前准备',
      phrase: '准备好的短句',
      point: '用手指',
      note: '纸条 / 屏幕',
      friend: '朋友同行',
      wait: '等一等',
      quiet: '去安静处',
      help: '寻求帮助',
      headphones: '戴耳机',
      sunglasses: '戴太阳镜',
      rest: '休息一下',
      landmark: '记住地标',
      map: '看地图',
      coverEars: '捂住耳朵',
      closeEyes: '闭上眼睛',
      stepAside: '退到一边',
      drinkWater: '喝水/吃零食',
      focusListen: '聚焦听',
    },
    overload: {
      title: '过载时刻',
      body: '此刻的感官信息有点多。这并不是你的错。选一种方式让自己慢下来。',
      optHeadphones: '戴上耳机',
      optQuiet: '去安静的地方',
      optPause: '暂停一下',
      recovered: '你回到了能思考的状态。',
    },
    pause: {
      title: '已暂停',
      resume: '继续体验',
      myDay: '我的一天（重玩任意场景）',
      settings: '感官与声音设置',
      modes: '切换小游戏 / 模式',
      restart: '重新开始',
      exitGuide: '返回指南',
      noLogYet: '你尝试过的策略会记录在这里——不计分，只供你回顾。',
    },
    resources: {
      title: '支持与资源',
      tabContacts: '联系人',
      tabPlaces: '地点',
      tabTips: '10 条建议',
      tabGlossary: '词语释义',
      crisisTitle: '如果你正处于危机中',
      crisisBody: '纽汉心理健康危机热线（24 小时）：0800 073 0066 · 紧急情况：999',
      contacts: [
        { name: 'Marshgate 前台与安保（24 小时）', detail: '020 8016 7900 · 7 Sidings Street, E20 2AE' },
        { name: 'One Pool Street 前台与安保（24 小时）', detail: '020 8016 8500 · 1 Pool Street, E20 2AF' },
        { name: '学生支持与咨询处', detail: 'Marshgate 二层 · askUCL · +44 (0)20 3108 8836', toVerify: '开放时间：还在确认中' },
        { name: '残障与神经多样性团队', detail: '通过 askUCL 预约 · 可在 Marshgate 当面、电话或 Microsoft Teams' },
        { name: 'One Desk IT', detail: 'Marshgate 二层 · 周一至周五 9:00–17:00 当面咨询与在线文字聊天（不必打电话）' },
        { name: '数字无障碍中心', detail: 'Marshgate 二层、One Pool Street 一层（面向已获批准学业调整的学生）' },
      ],
      places: [
        { name: '大楼开放时间', detail: '学生与教职员工每天 7:00–22:00 可进入；公众每天 9:00–18:00。' },
        { name: '静思室（安静空间）', detail: 'Marshgate A 核心区一层。One Pool Street 楼层：还在确认中。', toVerify: true },
        { name: '图书馆', detail: 'Marshgate 二层。哪一层最安静：还在确认中。', toVerify: true },
        { name: 'Marshgate 咖啡馆', detail: '底层，对公众开放；12:00–14:00 通常最忙。学期开放时间：还在确认中。', toVerify: true },
        { name: 'Pool Street 咖啡馆', detail: 'One Pool Street 底层（也可从室外进入），周一至周五 8:00–16:30。' },
        { name: 'Neuroconnect@UCL', detail: '由学生组织、面向 UCL 神经多样性学生的社群。如何加入：还在确认中。', toVerify: true },
      ],
      tips: [
        '找一个较安静的时间先走一遍路线，例如工作日 9:00 之前。',
        '最快的路线未必最适合你。多走几分钟、但更安静的路线，也是很好的选择。',
        '除了看地图，也可以记住显眼的地标（如吉事果餐车、水上运动中心、红色螺旋塔）。',
        '带上能帮助你保持安定的随身物品：耳机、太阳镜、水和零食，或写好短句的纸条。',
        '尽早找到安静的地方，在需要之前先去看看。',
        '试试在 12:00 之前或 14:00 之后去吃饭，避开咖啡馆最繁忙的时段。',
        '用手指、出示纸条或手机屏幕，与开口说话一样，都是很好的沟通方式。',
        '讲座中途安静离开去洗手间，或对社交邀请说「不用了，谢谢」，都是可以的。',
        '留意伦敦体育场活动日历，为比赛日提前准备一条备用回家方案。',
        '你不必独自承担一切——向前台、IT、朋友或学生支持团队求助都是好选择。',
      ],
      glossary: [
        { term: '感官超载', def: '声音、光线、气味或触感过多，超出大脑能够处理的程度。' },
        { term: '伪装（Masking）', def: '隐藏自闭症特征以适应周围环境，这可能让人非常疲惫。' },
        { term: '不成文规则', def: '人们认为你应该知道、但没有人明确说明的事情。' },
        { term: '自闭症人士', def: '以不同方式体验和理解世界，自闭症不是一种疾病。' },
      ],
    },
    ending: {
      miniTitle: '小游戏完成',
      fullTitle: '回到家中',
      closingLine: '你的感受没有对错。如果某件事很难应对，这没关系。寻求帮助是很好的选择。',
      strategiesTitle: '你尝试过的策略',
      helpTitle: '身边的人可以怎么做',
      tryAgain: '再试一次',
      playFull: '玩完整的一天',
      backGuide: '返回指南',
      feedbackBtn: '告诉我们你的想法（2 分钟）',
      privacyNote: '你的感官设置和选择只保存在这台设备上。',
    },
    modes: {
      full: { name: '完整的一天', desc: '卧室准备 → 车站 → 校园 → 赛后回程（20–25 分钟）' },
      route: { name: '第1章 · 去校园的路', desc: 'Stratford 车站到校园（01–08 · ≤5 分钟）' },
      cafe: { name: '第2章 · 咖啡馆点餐', desc: 'Marshgate 咖啡厅柜台（12–13 · ≤4 分钟）' },
      matchday: { name: '第3章 · 赛后人潮', desc: '计划有变与回程（22–24 · ≤5 分钟）' },
      lecture: { name: '第4章 · 讲座中途离开', desc: '阶梯教室（20 · ≤3 分钟）' },
      seminar: { name: '第4章 · 加入小组讨论', desc: '研讨课教室（21 · ≤3 分钟）' },
      app: { name: '第4章 · 应用无法运行', desc: 'UCL Go 与 eduroam 排查（18 · ≤3 分钟）' },
    },
    chapters: {
      0: '到校之前',
      1: '第1章 · 找到方向',
      2: '第2章 · 走进大楼',
      3: '第3章 · 繁忙嘈杂的场所',
      4: '第4章 · 不成文规则与求助',
      5: '第5章 · 计划有变',
    },
    captions: {
      footsteps: '脚步声向前走去',
      gateBeep: '闸机：轻声「滴」',
      trayClatter: '附近：餐盘碰撞声',
      dogBark: '前方：短暂的狗叫声',
      siren: '远处：警笛声',
      crowdHum: '周围：人群嗡嗡声',
      lockerShut: '附近：储物柜门关上',
      tinnitus: '耳边：细微的嗡鸣声',
      heartbeat: '身体：清晰的心跳声',
      clockTick: '室内：时钟滴答声被放大',
      keyboardClick: '周围：键盘敲击与笔尖声',
      fluorescentHum: '头顶：灯管低频嗡嗡声',
      ventilation: '室内：通风管道持续气流声',
      whistle: '前方：引导员疏导哨音',
      whisperCall: '附近：清晰的低声通话声',
      chairScrape: '附近：椅子摩擦地面声',
      cough: '附近：一声咳嗽',
      babbleWall: '周围：层层叠叠的人声声墙',
      glareAfterimage: '视线：强光留下的柔和余像',
    },
  },
};

const BUILTIN_FACTS = {
  'en-GB': {
    'station-route': { id: 'station-route', text: 'From Stratford Station, follow signs for Olympic Park. This exit has step-free access and lifts. The UCL recommended walk takes about 20 minutes.', source: 'Guide · Chapter 1', status: 'confirmed' },
    'routes-verify': { id: 'routes-verify', text: 'Whether all alternative routes are step-free throughout, and typical noise/crowd levels at different times.', source: 'Guide · Chapter 1', status: 'to_verify' },
    'cafe-public': { id: 'cafe-public', text: 'Marshgate Café on the ground floor is also open to the public. 12:00–14:00 is usually the busiest time. Try visiting before 12:00 or after 14:00.', source: 'Guide · Chapter 2', status: 'confirmed' },
    'cafe-hours': { id: 'cafe-hours', text: 'Term-time opening hours for Marshgate Café, whether you can order ahead in an app, and which times are quietest (you can ask the baristas).', source: 'Guide · Chapter 2', status: 'to_verify' },
    'reception-24h': { id: 'reception-24h', text: 'Reception and security are available 24 hours a day. Marshgate: 020 8016 7900 · One Pool Street: 020 8016 8500.', source: 'Guide · Support', status: 'confirmed' },
    'onedesk-it': { id: 'onedesk-it', text: 'One Desk IT is on Marshgate Floor 2, Mon–Fri 9:00–17:00 in person, with live online chat during the same hours. You can use text instead of calling.', source: 'Guide · Chapter 4', status: 'confirmed' },
    'lecture-leave': { id: 'lecture-leave', text: 'In most UK university lectures, you can leave quietly for the toilet without asking first. Expectations can vary by lecturer, so checking ahead is also an option.', source: 'Guide · Chapter 4', status: 'confirmed' },
    'matchday-stopgo': { id: 'matchday-stopgo', text: 'On matchdays, Montfichet Road closes for about an hour before and after the match. Stewards may hold the crowd with Stop and Go signs to let people through safely in waves.', source: 'Guide · Chapter 3', status: 'confirmed' },
    'quiet-station': { id: 'quiet-station', text: 'Which alternative station (Stratford International or Pudding Mill Lane DLR) is quieter on matchdays, and whether UCL sends matchday alerts.', source: 'Guide · Chapter 3', status: 'to_verify' },
  },
  'zh-CN': {
    'station-route': { id: 'station-route', text: '从 Stratford Station 出发，按标有「奥林匹克公园（Olympic Park）」的出口指示牌走。路上没有台阶，也有电梯。UCL 推荐步行路线约 20 分钟。', source: '指南 · 第1章', status: 'confirmed' },
    'routes-verify': { id: 'routes-verify', text: '各条备用路线是否全程无台阶，以及不同时段的实际噪声与人流情况。', source: '指南 · 第1章', status: 'to_verify' },
    'cafe-public': { id: 'cafe-public', text: 'Marshgate 底层咖啡馆也对公众开放。中午 12:00 到 14:00 通常最忙，可以试试在 12:00 之前或 14:00 之后去。', source: '指南 · 第2章', status: 'confirmed' },
    'cafe-hours': { id: 'cafe-hours', text: 'Marshgate 咖啡馆学期开放时间、能否在应用里提前点餐，以及哪些时段最安静（可以向咖啡师咨询）。', source: '指南 · 第2章', status: 'to_verify' },
    'reception-24h': { id: 'reception-24h', text: '前台与安保每天 24 小时都在。Marshgate：020 8016 7900 · One Pool Street：020 8016 8500。', source: '指南 · 支持服务', status: 'confirmed' },
    'onedesk-it': { id: 'onedesk-it', text: 'One Desk IT 位于 Marshgate 二层，周一至周五 9:00–17:00 提供当面咨询，同一时段有在线文字聊天，不必打电话。', source: '指南 · 第4章', status: 'confirmed' },
    'lecture-leave': { id: 'lecture-leave', text: '在英国的大多数大学讲座中，你可以安静地离开去洗手间，无须先征求许可。不同老师的要求可能不同，也可以提前询问。', source: '指南 · 第4章', status: 'confirmed' },
    'matchday-stopgo': { id: 'matchday-stopgo', text: '比赛日前后各约一小时 Montfichet Road 会封闭；工作人员可能先让人群停下再分批放行，使用写有 Stop 和 Go 的牌子，这是保障人群安全的正常安排。', source: '指南 · 第3章', status: 'confirmed' },
    'quiet-station': { id: 'quiet-station', text: '比赛日改用 Stratford International 或 Pudding Mill Lane（DLR）哪一个更安静，以及 UCL 是否发送比赛日提醒。', source: '指南 · 第3章', status: 'to_verify' },
  },
};

let currentLang = 'en-GB';
const loadedUiCache = new Map();
const loadedFactsCache = new Map();

function deepMerge(base, extra) {
  if (!extra || typeof extra !== 'object') return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(extra)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

async function fetchJsonSafe(url) {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function loadLang(lang) {
  const safeLang = lang === 'zh-CN' ? 'zh-CN' : 'en-GB';
  currentLang = safeLang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = safeLang;
  }

  if (!loadedUiCache.has(safeLang)) {
    const remoteUi = await fetchJsonSafe(`./content/${safeLang}/ui.json`);
    const mergedUi = deepMerge(BUILTIN_UI[safeLang], remoteUi);
    loadedUiCache.set(safeLang, mergedUi);
  }

  if (!loadedFactsCache.has(safeLang)) {
    const remoteFacts = await fetchJsonSafe(`./content/${safeLang}/facts.json`);
    const map = { ...BUILTIN_FACTS[safeLang] };
    if (Array.isArray(remoteFacts)) {
      for (const f of remoteFacts) {
        if (f && f.id) map[f.id] = f;
      }
    } else if (remoteFacts && typeof remoteFacts === 'object') {
      const list = Array.isArray(remoteFacts.facts) ? remoteFacts.facts : Object.values(remoteFacts);
      for (const f of list) {
        if (f && f.id) map[f.id] = f;
      }
    }
    loadedFactsCache.set(safeLang, map);
  }

  return {
    lang: safeLang,
    ui: loadedUiCache.get(safeLang),
    facts: loadedFactsCache.get(safeLang),
  };
}

export function getLang() {
  return currentLang;
}

export function getUi() {
  return loadedUiCache.get(currentLang) || BUILTIN_UI[currentLang] || BUILTIN_UI['en-GB'];
}

export function getFacts() {
  return loadedFactsCache.get(currentLang) || BUILTIN_FACTS[currentLang] || BUILTIN_FACTS['en-GB'];
}

export function getFact(id) {
  if (!id) return null;
  const facts = getFacts();
  return facts[id] || null;
}

function lookupPath(obj, path) {
  const parts = path.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[p];
  }
  return cur;
}

export function t(key, vars = null) {
  const ui = getUi();
  let val = lookupPath(ui, key);
  if (val === undefined) {
    val = lookupPath(BUILTIN_UI[currentLang] || BUILTIN_UI['en-GB'], key);
  }
  if (val === undefined) {
    val = lookupPath(BUILTIN_UI['en-GB'], key);
  }
  if (typeof val !== 'string') return key;
  if (!vars) return val;
  return val.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

export default { loadLang, getLang, getUi, getFacts, getFact, t };

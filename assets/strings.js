// Words for the check-in screens (welcome, join code, my check-ins, everyone) in English and
// Korean. A season uses Korean unless challenges.json says "lang": "en". The hub, the signup
// forms and the results screen are always Korean.
const s = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const STRINGS = {
  en: {
    loading: 'Loading', notFound: "This challenge doesn't exist.", home: 'Back to 오늘도 했다',
    loadFail: "Couldn't load the challenge.", loadFailNet: "Couldn't load the challenge. Check your connection.", retry: 'Try again',
    codeLabel: 'Enter the join code', codeNote: "It's in the group chat notice.", codePh: 'Join code',
    codeChecking: 'Checking…', codeEnter: 'Enter', noCode: 'No code yet?',
    noCodeText: 'Join the open chat to get the link.', openChat: 'Join the open chat', others: 'See other challenges',
    codeWrong: "That code doesn't match. Check the group chat again.", codeFail: "Couldn't check the code. Check your connection and try again.",
    linkWrong: "The code in that link doesn't match. Check the group chat again.",
    who: "Who's checking in?", newHere: 'New here? Add your name', namePh: 'Name', joining: 'Joining…', join: 'Join',
    pickFirst: 'Pick your name to start', continueAs: (name) => `Continue as ${name}`, footnote: "Check-ins are optional. It's just for fun.",
    badName: "That name can't be used. Try another.", joinFail: "Couldn't add your name. Check your connection and try again.",
    saveFail: "Couldn't save. Check your connection and try again.",
    ringAria: (goal, count) => `${count} of ${goal}`, of: (goal) => `of ${goal}`, goalReached: 'Goal reached',
    thisWeek: (n, target) => `This week ${n}/${target}`, bonusNote: 'Bonus day · catch up on a day you missed',
    notYou: 'Not you?', everyoneTitle: 'Everyone', me: 'Me',
    togetherLabel: "Together we've done", total: (n) => [String(n), n === 1 ? 'check-in' : 'check-ins'],
    sub: (people, done) => `${s(people, 'person', 'people')} · ${done} reached the goal`, empty: 'No one has joined yet.',
    navAria: 'Views', navMine: 'My check-ins', navAll: 'Everyone',
    chatLater: (date) => `The group chat opens on ${date}. The link will be in its notice.`,
    preReady: (n) => `${n} ready`, preTitle: 'Add your nickname to the sheet',
    preNote: "It doesn't have to be your real name. Use the one from the group chat.",
    preDone: (name) => `You're in, ${name}.`, preFrom: (date) => `Check in here from ${date}.`,
  },
  ko: {
    loading: '불러오는 중', notFound: '없는 챌린지예요.', home: '오늘도 했다 홈으로',
    loadFail: '챌린지를 불러오지 못했어요.', loadFailNet: '챌린지를 불러오지 못했어요. 연결을 확인해 주세요.', retry: '다시 시도하기',
    codeLabel: '참여 코드를 입력하세요', codeNote: '카톡방 공지에 있는 코드를 넣어 주세요.', codePh: '참여 코드',
    codeChecking: '확인하는 중…', codeEnter: '들어가기', noCode: '아직 코드가 없나요?',
    noCodeText: '카톡방에 들어오면 공지에서 링크를 받을 수 있어요.', openChat: '카톡방 들어가기', others: '다른 챌린지 보기',
    codeWrong: '코드가 맞지 않아요. 카톡방에서 다시 확인해 주세요.', codeFail: '확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
    linkWrong: '링크의 코드가 맞지 않아요. 카톡방에서 다시 확인해 주세요.',
    who: '내 닉네임을 눌러 주세요', newHere: '처음이라면 닉네임을 등록해 주세요', namePh: '카톡방에서 쓰는 닉네임', joining: '등록하는 중…', join: '등록하기',
    pickFirst: '계속하기', continueAs: (name) => `${name} 님으로 계속하기`, footnote: '부담 없이, 한 날만 체크해요.',
    badName: '쓸 수 없는 닉네임이에요. 다른 닉네임으로 해 주세요.', joinFail: '닉네임을 등록하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
    saveFail: '저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
    ringAria: (goal, count) => `목표 ${goal}번 중 ${count}번`, of: (goal) => `목표 ${goal}`, goalReached: '목표 달성',
    thisWeek: (n, target) => `이번 주 ${n}/${target}`, bonusNote: '보너스 데이 · 못 채운 날을 채우고 새해를 시작해요',
    notYou: '다른 닉네임으로', everyoneTitle: '모두의 기록', me: '나',
    togetherLabel: '다 같이 하고 있어요', total: (n) => [`${n}번`, '함께 한 체크인'],
    sub: (people, done) => `${people}명 참여 · ${done}명 목표 달성`, empty: '아직 참여한 사람이 없어요.',
    navAria: '화면', navMine: '내 체크인', navAll: '모두',
    chatLater: (date) => `카톡방은 ${date}에 열려요. 그때 공지에서 링크를 받을 수 있어요.`,
    preReady: (n) => `${n}명이 준비됐어요`, preTitle: '출석부에 닉네임을 올려 주세요',
    preNote: '실명이 아니어도 돼요. 카톡방\u00a0닉네임과\u00a0같게\u00a0해\u00a0주세요.', // breaks after the first sentence, never mid-phrase
    preDone: (name) => `등록됐어요, ${name} 님.`, preFrom: (date) => `${date}부터 여기서 체크인해요.`,
  },
};
